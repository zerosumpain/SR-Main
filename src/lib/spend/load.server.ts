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
//
// And one limit shapes the windows: UK banks give the last 90 days only,
// except in the few minutes after the account is linked. Older history comes
// back 403, which is NOT a dead token. So the newest 90 days are read first,
// older slices newest-first after them, and a refusal there stops the reading
// and moves the window's start up, instead of losing the account and telling
// the owner to re-link (which it did until December 2026).

import { callCatalogApi } from '$lib/tools/tools/apis';
import {
  fromDirectDebit,
  fromStandingOrder,
  fromTrueLayerAccount,
  fromTrueLayerBalance,
  fromTrueLayerCard,
  fromTrueLayerTx,
  halveRange,
  sliceRange,
  windowFor,
  type Balance,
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
  /** What each source holds, or for a card owes. A source the bank gives none for is left out. */
  balances: Balance[];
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
    /** TrueLayer's own error code, such as `sca_exceeded`, when it sent one. */
    readonly code: string | null = null,
  ) {
    super(code ? `${message} (${code})` : message);
  }
}

/** Days the bank gives without a fresh sign-in, counting today. */
export const OPEN_HISTORY_DAYS = 90;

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
  if (!res.success) {
    const code = (data.json as { error?: unknown } | undefined)?.error;
    throw new BankError(res.error ?? `HTTP ${data.status ?? '?'}`, data.status ?? null, typeof code === 'string' ? code.slice(0, 60) : null);
  }
  if (data.truncated) return { results: [], truncated: true };
  const results = (data.json as { results?: unknown } | undefined)?.results;
  return { results: Array.isArray(results) ? (results as Array<Record<string, unknown>>) : [], truncated: false };
}

const isAuthDead = (e: unknown) =>
  e instanceof BankError && (e.status === 401 || e.status === 403 || /invalid_grant|unauthori[sz]ed|expired/i.test(e.message));

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** `n` days before `d`, but not before `floor`. */
const daysBack = (d: string, n: number, floor: string) => {
  const back = new Date(Date.parse(`${d}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  return back < floor ? floor : back;
};
const dayBefore = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/**
 * All transactions for one source over the window, slicing to stay under the
 * cap. The open 90 days are read first and any failure there is a real one.
 * Older slices follow newest-first; the first the bank refuses ends the
 * reading, and `readFrom` says where the history this source gave begins.
 */
async function transactionsFor(
  source: SpendSource,
  window: { from: string; to: string },
  openFrom: string,
  psuIp: string | null,
  warnings: string[],
): Promise<{ txs: SpendTx[]; readFrom: string; refused: boolean }> {
  const base = source.kind === 'card' ? `/data/v1/cards/${encodeURIComponent(source.id)}` : `/data/v1/accounts/${encodeURIComponent(source.id)}`;
  const byId = new Map<string, SpendTx>();
  const recentFrom = window.from > openFrom ? window.from : openFrom;

  // Sequential on purpose: one source's slices one after another keeps the
  // bank's per-connection rate limit out of the picture.
  async function read(queue: Array<{ from: string; to: string }>, newestFirst: boolean): Promise<void> {
    while (queue.length) {
      const r = queue.shift()!;
      const { results, truncated } = await get({ path: `${base}/transactions`, query: { from: r.from, to: r.to }, psuIp });
      if (truncated) {
        const halves = halveRange(r);
        if (halves) queue.unshift(...(newestFirst ? [halves[1], halves[0]] : halves));
        else warnings.push(`${source.name}: ${r.from} had more transactions than one response holds; some are missing.`);
        continue;
      }
      for (const raw of results) {
        const tx = fromTrueLayerTx(raw, source.id);
        if (tx) byId.set(tx.id, tx);
      }
    }
  }

  await read(sliceRange(recentFrom, window.to, SLICE_DAYS), false);
  let readFrom = recentFrom;
  let refused = false;
  if (window.from < recentFrom) {
    // Month-long steps counted back from the open days, so each step is whole.
    const older: Array<{ from: string; to: string }> = [];
    for (let to = dayBefore(recentFrom); to >= window.from; ) {
      const from = daysBack(to, SLICE_DAYS - 1, window.from);
      older.push({ from, to });
      to = dayBefore(from);
    }
    for (const slice of older) {
      try {
        await read([slice], true);
        readFrom = slice.from;
      } catch (e) {
        if (e instanceof BankError && (e.status === 403 || e.code === 'sca_exceeded')) refused = true;
        else warnings.push(`${source.name}: history before ${dayFmtLong(readFrom)} could not be read (${msg(e)}).`);
        break;
      }
    }
  }
  return { txs: [...byId.values()], readFrom, refused };
}

const dayFmtLong = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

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

async function balanceOf(source: SpendSource, psuIp: string | null): Promise<Balance | null> {
  const base = source.kind === 'card' ? '/data/v1/cards' : '/data/v1/accounts';
  const { results } = await get({ path: `${base}/${encodeURIComponent(source.id)}/balance`, psuIp });
  return results[0] ? fromTrueLayerBalance(results[0], source.id, new Date().toISOString()) : null;
}

export async function loadSpend(opts: { days: number; fresh?: boolean; psuIp: string | null; now?: Date }): Promise<SpendLoad> {
  const hit = cache.get(opts.days);
  if (!opts.fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.value;

  const now = opts.now ?? new Date();
  const window = windowFor(now, opts.days);
  const openFrom = windowFor(now, OPEN_HISTORY_DAYS).from;
  const warnings: string[] = [];
  const empty = (error: string, authDead = false): SpendLoad => ({
    ...window,
    sources: [],
    txs: [],
    commitments: [],
    balances: [],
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
  let txs: SpendTx[] = [];
  const commitments: Commitment[] = [];
  const balances: Balance[] = [];
  let authDead = false;
  // Where each source's history begins; the window starts at the latest of them.
  const starts: string[] = [];
  let refused = false;
  await Promise.all(
    sources.map(async (s) => {
      try {
        const got = await transactionsFor(s, window, openFrom, opts.psuIp, warnings);
        txs.push(...got.txs);
        starts.push(got.readFrom);
        if (got.refused) refused = true;
      } catch (e) {
        if (isAuthDead(e)) authDead = true;
        warnings.push(`${s.name}: transactions could not be read (${msg(e)}).`);
      }
      if (s.kind === 'account') {
        const { list, failed } = await commitmentsFor(s, opts.psuIp);
        commitments.push(...list);
        if (failed.length) warnings.push(`${s.name}: the bank did not return ${failed.join(' or ')}.`);
      }
      // A balance is asked for last and never decides whether the link is dead:
      // without one the ledger is whole and only the forecast loses its start.
      try {
        const b = await balanceOf(s, opts.psuIp);
        if (b) balances.push(b);
      } catch (e) {
        warnings.push(`${s.name}: the bank did not return a balance (${msg(e)}).`);
      }
    }),
  );

  if (!txs.length && authDead) return empty('The bank turned the TrueLayer token down. Re-link it at /admin/connections.', true);

  // A window is only as long as its shortest account's history: a month that
  // one account cannot reach would otherwise read as a month it spent nothing.
  const from = starts.reduce((a, b) => (b > a ? b : a), window.from);
  if (from > window.from) {
    txs = txs.filter((t) => t.day >= from);
    warnings.push(
      refused
        ? `Your bank gives only the last ${OPEN_HISTORY_DAYS} days, except in the few minutes after the account is linked, so this shows ${dayFmtLong(from)} onward.`
        : `History before ${dayFmtLong(from)} could not be read, so this shows ${dayFmtLong(from)} onward.`,
    );
  }

  const value: SpendLoad = {
    from,
    to: window.to,
    sources,
    txs: txs.sort((a, b) => b.ts.localeCompare(a.ts)),
    commitments,
    balances,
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
