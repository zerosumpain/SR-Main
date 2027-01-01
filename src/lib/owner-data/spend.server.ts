// src/lib/owner-data/spend.server.ts
//
// The owner's spend, for the think loop (`$lib/daydream/think/reads` re-exports
// it) and chat's `spend_ledger` (`./chat-tools`).
//
// The answer comes from SR-Spend, which joins the bank (accounts and cards),
// PayPal and the inbox into one ledger and keeps it: every payment once, under
// the shop's name, with a category. Asking it costs one loopback call and no
// call to TrueLayer, PayPal or Gmail.
//
// When SR-Spend does not answer, the older reconciliation over
// `daydream_spend` (`./ledger`) still does, and says plainly what it lacks: it
// has no card purchases and no categories, so its totals are short.

import { postToExtracted } from '$lib/server/extracted-app';
import { localDay } from './day';
import { formatLedger, sameMerchant, staleFeedNote } from './ledger';
import { latestLedgerDays, loadLedger } from './ledger.server';

const ASK_PATH = '/projects/spend/api/ask';
const FIX_PATH = '/projects/spend/api/fix';
const PLAN_PATH = '/projects/spend/api/plan';
const ALERTS_PATH = '/projects/spend/api/alerts';
const TIMEOUT_MS = 12_000;
/** `fresh` waits for the bank and PayPal: SR-Spend gives that 45 seconds and then answers with what it has. */
const FRESH_TIMEOUT_MS = 60_000;
interface SpendAnswer {
  text?: unknown;
  path?: unknown;
  error?: unknown;
  totalMinor?: unknown;
  count?: unknown;
  rows?: unknown;
  upToDate?: unknown;
}

export interface SpendReply {
  text: string;
  /** Where the same answer is on the page. */
  url: string | null;
  /** For a workflow step, which cannot read a figure out of a sentence. */
  total?: number;
  count?: number;
  rows?: unknown[];
  upToDate?: boolean;
}

/** The figures beside the words, as SR-Spend gave them. */
function figures(a: SpendAnswer): Partial<SpendReply> {
  return {
    ...(typeof a.totalMinor === 'number' ? { total: a.totalMinor / 100 } : {}),
    ...(typeof a.count === 'number' ? { count: a.count } : {}),
    ...(Array.isArray(a.rows) ? { rows: a.rows } : {}),
    ...(typeof a.upToDate === 'boolean' ? { upToDate: a.upToDate } : {}),
  };
}

export async function askSpend(args: Record<string, unknown>, now = new Date(), post: typeof postToExtracted = postToExtracted): Promise<SpendReply> {
  // Sent as the model wrote it. SR-Spend refuses a field it does not know and
  // says which it does; dropped here, the answer would be all the spending there is.
  const body = Object.fromEntries(Object.entries(args).filter(([, v]) => v != null && v !== ''));
  let why: string;
  try {
    const a = await post<SpendAnswer>('spend', ASK_PATH, body, { timeoutMs: args.fresh === true ? FRESH_TIMEOUT_MS : TIMEOUT_MS });
    if (typeof a.text === 'string' && a.text) return { text: a.text, url: typeof a.path === 'string' && a.path.startsWith('/projects/spend') ? a.path : null, ...figures(a) };
    // Its own words for a question it could not read, so the model can ask again.
    if (typeof a.error === 'string' && !/ledger is empty/i.test(a.error)) return { text: `The spend ledger could not read that question: ${a.error}.`, url: null };
    why = typeof a.error === 'string' ? a.error : 'it answered with nothing';
  } catch (e) {
    why = e instanceof Error ? e.message : String(e);
  }
  // The older record has no cards. A person is told so in words; a step that adds
  // up rows would send a short total, or take no rows for a day with no spending.
  if (args.rows === true) throw new Error(`the full spend ledger did not answer (${why.slice(0, 160)})`);
  const old = await storedSpend(args, now);
  return {
    text: `NOTE: the full spend ledger (SR-Spend) did not answer (${why.slice(0, 160)}). This is the older record: the current account and PayPal only, with NO credit card purchases and no categories, so totals are short. Say so when giving a figure.\n\n${old}`,
    url: null,
  };
}

/** A correction, an undo or the list, in SR-Spend's own words. Throws what it says when it refuses. */
export async function fixSpend(body: Record<string, unknown>, post: typeof postToExtracted = postToExtracted): Promise<{ text: string; id: number | null }> {
  const a = await post<{ text?: unknown; id?: unknown; error?: unknown }>('spend', FIX_PATH, body, { timeoutMs: TIMEOUT_MS });
  if (typeof a.error === 'string') throw new Error(a.error);
  if (typeof a.text !== 'string') throw new Error('the ledger answered with nothing');
  return { text: a.text, id: typeof a.id === 'number' ? a.id : null };
}

/** SR-Spend's own words, or what it said when it refused. */
async function said(path: string, body: Record<string, unknown>, post: typeof postToExtracted): Promise<{ text: string; url: string | null }> {
  const a = await post<{ text?: unknown; path?: unknown; error?: unknown }>('spend', path, body, { timeoutMs: TIMEOUT_MS });
  if (typeof a.error === 'string') throw new Error(a.error);
  if (typeof a.text !== 'string' || !a.text) throw new Error('it answered with nothing');
  return { text: a.text, url: typeof a.path === 'string' && a.path.startsWith('/projects/spend') ? a.path : null };
}

/** The household's plan: what is coming, what could be saved, owed, owned and promised. It never reads the bank. */
export const askPlan = (view: unknown, post: typeof postToExtracted = postToExtracted) => said(PLAN_PATH, view ? { view } : {}, post);

/** The owner's answer to an idea, or an alert he does not want again. */
export function markPlan(args: { idea?: unknown; state?: unknown; alert?: unknown }, post: typeof postToExtracted = postToExtracted) {
  if (args.alert) return said(ALERTS_PATH, { op: args.state === 'new' ? 'open' : 'close', id: args.alert }, post);
  return said(PLAN_PATH, { idea: args.idea, state: args.state }, post);
}

export async function spendTool(args: Record<string, unknown>, now = new Date()): Promise<string> {
  return (await askSpend(args, now)).text;
}

function clampInt(raw: unknown, lo: number, hi: number, dflt: number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : dflt;
}

/** Verified `daydream_spend` rows, reconciled. The quarantine (`verified = false`) is the extractor's whole point. */
async function storedSpend(args: Record<string, unknown>, now: Date): Promise<string> {
  const days = clampInt(args.days, 7, 180, 60);
  const asked = typeof args.about === 'string' && args.about.trim() ? args.about : args.merchant;
  const q = typeof asked === 'string' ? asked.trim().slice(0, 80) : '';
  const floor = localDay(new Date(now.getTime() - days * 86_400_000));
  // Reconciled BEFORE the merchant filter: a receipt for "Apple" must still
  // find the bank line, and a top-up its PayPal payments (`ledger.ts`).
  const [lines, latest] = await Promise.all([loadLedger(floor), latestLedgerDays()]);
  const stale = staleFeedNote(latest, localDay(now));
  const needle = q.toLowerCase();
  const text = formatLedger(lines, {
    days,
    since: floor,
    filter: q ? (l) => l.merchant.toLowerCase().includes(needle) || sameMerchant(l.merchant, q) : undefined,
  });
  // A kind of spending ("groceries") matches no shop's name. An empty answer to
  // that was read as "you spent nothing", so give every shop to pick from.
  const all = !text && q ? formatLedger(lines, { days, since: floor, maxLines: 100, maxMerchants: 80 }) : '';
  if (all) {
    const note = `No shop is called "${q}". This filter matches shop names, not kinds of spending. Everything in the window is below: if "${q}" is a kind of spending, add up the shops that fit and name them.`;
    return [stale, note, all].filter(Boolean).join('\n\n');
  }
  const answer = text || `No verified spend in the last ${days} days${q ? ` matching "${q}"` : ''}. Absence of evidence, not of spending.`;
  return stale ? `${stale}\n\n${answer}` : answer;
}
