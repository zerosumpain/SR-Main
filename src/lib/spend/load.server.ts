// src/lib/spend/load.server.ts
//
// Reads the owner's accounts and cards from TrueLayer for /projects/spend.
//
// ONE credential path. Every call goes through the API catalogue
// (`callCatalogApi('truelayer', …)`), which mints the access token from the
// `truelayer-oauth` vault row server-side. Nothing here sees, stores or copies
// the refresh token — TrueLayer rotates it on every exchange, so a second
// holder is how the bank link broke nightly in August
// (reference_oauth_two_row_credentials).
//
// Two limits shape the calling:
//
//  * The catalogue caps a response at 100 KB (MAX_RESPONSE_BYTES in
//    tools/apis.ts) — about 150 transactions. Transactions are asked for in
//    month slices, and a slice that still comes back cut is halved until it
//    fits, so a busy month never silently loses its tail.
//  * UK banks allow only a handful of UNATTENDED Data API calls a day per
//    endpoint. The owner is at the screen, so every call carries
//    `X-PSU-IP` (TrueLayer's "the user is present" signal); without it a few
//    page loads would spend the allowance the 20:00 spend canvas runs on.
//    Results are also held for ten minutes in-process, so moving between
//    windows and filters does not go back to the bank.

import { callCatalogApi } from '$lib/tools/tools/apis';
import {
  fromDirectDebit,
  fromStandingOrder,
  fromTrueLayerAccount,
  fromTrueLayerCard,
  fromTrueLayerTx,
  halveRange,
  sliceRange,
  windowFor,
  type Commitment,
  type SpendSource,
  type SpendTx,
} from './truelayer';

export interface SpendLoad {
  from: string;
  to: string;
  sources: SpendSource[];
  txs: SpendTx[];
  commitments: Commitment[];
  /** Partial failures: one card unreadable, direct debits unsupported, a slice cut. */
  warnings: string[];
  /** Nothing could be read at all. */
  error: string | null;
  /** The bank rejected the token: re-linking is the only fix. */
  authDead: boolean;
  fetchedAt: string;
}

const API = 'truelayer';
const SLICE_DAYS = 31;
const CACHE_MS = 10 * 60_000;
const cache = new Map<number, { at: number; value: SpendLoad }>();

/** Forget held reads, so the next load goes back to the bank. */
export function clearSpendCache(): void {
  cache.clear();
}

class BankError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}

interface CallOpts {
  path: string;
  query?: Record<string, unknown>;
  psuIp: string | null;
}

async function get(opts: CallOpts): Promise<{ results: Array<Record<string, unknown>>; truncated: boolean }> {
  const res = await callCatalogApi({
    api: API,
    path: opts.path,
    method: 'GET',
    query: opts.query,
    headers: opts.psuIp ? { 'X-PSU-IP': opts.psuIp } : undefined,
  });
  const data = (res.data ?? {}) as { status?: number; json?: unknown; truncated?: boolean };
  if (!res.success) throw new BankError(res.error ?? `HTTP ${data.status ?? '?'}`, data.status ?? null);
  if (data.truncated) return { results: [], truncated: true };
  const results = (data.json as { results?: unknown } | undefined)?.results;
  return { results: Array.isArray(results) ? (results as Array<Record<string, unknown>>) : [], truncated: false };
}

const isAuthDead = (e: unknown) =>
  e instanceof BankError && (e.status === 401 || e.status === 403 || /invalid_grant|unauthori[sz]ed|expired/i.test(e.message));

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** All transactions for one source over the window, slicing to stay under the cap. */
async function transactionsFor(
  source: SpendSource,
  window: { from: string; to: string },
  psuIp: string | null,
  warnings: string[],
): Promise<SpendTx[]> {
  const base = source.kind === 'card' ? `/data/v1/cards/${encodeURIComponent(source.id)}` : `/data/v1/accounts/${encodeURIComponent(source.id)}`;
  const queue = sliceRange(window.from, window.to, SLICE_DAYS);
  const byId = new Map<string, SpendTx>();
  // Sequential on purpose: one source's slices one after another keeps the
  // bank's per-connection rate limit out of the picture.
  while (queue.length) {
    const r = queue.shift()!;
    const { results, truncated } = await get({ path: `${base}/transactions`, query: { from: r.from, to: r.to }, psuIp });
    if (truncated) {
      const halves = halveRange(r);
      if (halves) queue.unshift(...halves);
      else warnings.push(`${source.name}: ${r.from} had more transactions than one response holds; some are missing.`);
      continue;
    }
    for (const raw of results) {
      const tx = fromTrueLayerTx(raw, source.id);
      if (tx) byId.set(tx.id, tx);
    }
  }
  return [...byId.values()];
}

async function commitmentsFor(source: SpendSource, psuIp: string | null): Promise<{ list: Commitment[]; failed: string[] }> {
  const base = `/data/v1/accounts/${encodeURIComponent(source.id)}`;
  const list: Commitment[] = [];
  const failed: string[] = [];
  const [dd, so] = await Promise.allSettled([
    get({ path: `${base}/direct_debits`, psuIp }),
    get({ path: `${base}/standing_orders`, psuIp }),
  ]);
  if (dd.status === 'fulfilled') for (const r of dd.value.results) { const c = fromDirectDebit(r, source.id); if (c) list.push(c); }
  else failed.push('direct debits');
  if (so.status === 'fulfilled') for (const r of so.value.results) { const c = fromStandingOrder(r, source.id); if (c) list.push(c); }
  else failed.push('standing orders');
  return { list, failed };
}

export async function loadSpend(opts: { days: number; fresh?: boolean; psuIp: string | null; now?: Date }): Promise<SpendLoad> {
  const hit = cache.get(opts.days);
  if (!opts.fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.value;

  const window = windowFor(opts.now ?? new Date(), opts.days);
  const warnings: string[] = [];
  const empty = (error: string, authDead = false): SpendLoad => ({
    ...window,
    sources: [],
    txs: [],
    commitments: [],
    warnings,
    error,
    authDead,
    fetchedAt: new Date().toISOString(),
  });

  // ── Sources. Accounts and cards are separate endpoints; either may be empty.
  const [acc, cards] = await Promise.allSettled([
    get({ path: '/data/v1/accounts', psuIp: opts.psuIp }),
    get({ path: '/data/v1/cards', psuIp: opts.psuIp }),
  ]);
  if (acc.status === 'rejected' && cards.status === 'rejected') {
    const dead = isAuthDead(acc.reason) || isAuthDead(cards.reason);
    return empty(
      dead
        ? 'The bank turned the TrueLayer token down. Re-link it at /admin/connections; it will not recover on its own.'
        : `TrueLayer could not be read: ${msg(acc.reason)}`,
      dead,
    );
  }
  const sources: SpendSource[] = [];
  if (acc.status === 'fulfilled') for (const a of acc.value.results) { const s = fromTrueLayerAccount(a); if (s) sources.push(s); }
  else warnings.push(`Accounts could not be read (${msg(acc.reason)}).`);
  if (cards.status === 'fulfilled') for (const c of cards.value.results) { const s = fromTrueLayerCard(c); if (s) sources.push(s); }
  else warnings.push(`Cards could not be read (${msg(cards.reason)}).`);

  // ── Transactions and scheduled payments, sources side by side.
  const txs: SpendTx[] = [];
  const commitments: Commitment[] = [];
  let authDead = false;
  await Promise.all(
    sources.map(async (s) => {
      try {
        txs.push(...(await transactionsFor(s, window, opts.psuIp, warnings)));
      } catch (e) {
        if (isAuthDead(e)) authDead = true;
        warnings.push(
          opts.days > 90 && e instanceof BankError && e.status === 403
            ? `${s.name}: the bank refused history older than 90 days. Try 90 days, or re-link to reset the window.`
            : `${s.name}: transactions could not be read (${msg(e)}).`,
        );
      }
      if (s.kind === 'account') {
        const { list, failed } = await commitmentsFor(s, opts.psuIp);
        commitments.push(...list);
        if (failed.length) warnings.push(`${s.name}: the bank did not return ${failed.join(' or ')}.`);
      }
    }),
  );

  if (!txs.length && authDead) return empty('The bank turned the TrueLayer token down. Re-link it at /admin/connections.', true);

  const value: SpendLoad = {
    ...window,
    sources,
    txs: txs.sort((a, b) => b.ts.localeCompare(a.ts)),
    commitments,
    warnings,
    error: null,
    authDead,
    fetchedAt: new Date().toISOString(),
  };
  // Hold anything that read some transactions, warnings and all: a bank that
  // never offers standing orders would otherwise defeat the cache on every
  // load. A dead token or an empty read is retried next time. Refresh skips it.
  if (txs.length && !authDead) cache.set(opts.days, { at: Date.now(), value });
  return value;
}
