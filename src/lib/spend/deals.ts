// src/lib/spend/deals.ts
//
// "Could this be cheaper?" for the owner's regular payments. PURE — the
// prompt, the input checks and the reading of the model's answer — so the
// part that decides what the page may claim is testable without a model.
//
// What leaves Main, and where to: only a supplier's name, the kind of product
// and roughly what it costs a month, to the model provider the site already
// uses for research (the grounded route `research_web_search` takes). No
// transaction, account, date or description goes anywhere.
//
// The honesty rule: a deal is shown only if its link is one of the pages the
// search actually retrieved. A model that names a plausible tariff without a
// page behind it is dropped and counted, never shown. Everything kept is
// labelled as found, with the day it was found — not verified.

export const DEAL_KINDS = ['energy', 'mobile', 'broadband', 'tv', 'music', 'insurance', 'gym'] as const;
export type DealKind = (typeof DEAL_KINDS)[number];

export const KIND_LABEL: Record<DealKind, string> = {
  energy: 'Energy (gas and electricity)',
  mobile: 'Mobile phone plan',
  broadband: 'Home broadband',
  tv: 'TV and video streaming',
  music: 'Music streaming',
  insurance: 'Insurance',
  gym: 'Gym membership',
};

const KIND_BRIEF: Record<DealKind, string> = {
  energy:
    'UK household energy. Compare fixed tariffs with the current Ofgem price cap, say what yearly usage any price assumes, and give the monthly equivalent only where the page lets you.',
  mobile: 'UK SIM-only plans (30-day or 12-month), with a generous data allowance. Note any mid-contract price rise.',
  broadband: 'UK fibre home broadband. Give the new-customer monthly price, the contract length and any mid-contract rise.',
  tv: 'UK video streaming or pay-TV: cheaper tiers (with adverts), annual plans or bundles that cover the same service.',
  music: 'UK music streaming: cheaper tiers, student or family plans, annual plans or bundles.',
  insurance:
    'UK insurance. Prices depend on personal details, so give a price only where the page states a starting price; otherwise name the provider and leave the price empty.',
  gym: 'UK gym memberships on monthly terms, including low-cost chains.',
};

export interface DealCandidate {
  /** The page's own key for the row, echoed back so results line up. */
  key: string;
  kind: DealKind;
  /** The supplier as the bank names it. */
  name: string;
  /** What it costs a month now, in minor units. */
  monthlyMinor: number;
}

export interface Deal {
  provider: string;
  plan: string;
  monthlyMinor: number | null;
  contract: string | null;
  url: string;
  note: string | null;
}

export interface DealResult {
  key: string;
  kind: DealKind;
  name: string;
  monthlyMinor: number;
  summary: string;
  deals: Deal[];
  sources: Array<{ url: string; title: string }>;
  /** Suggestions the model made whose page was not among those retrieved. */
  dropped: number;
  error: string | null;
  foundAt: string;
}

export const MAX_CANDIDATES = 8;

/** Check what the app sent. Anything that does not fit is refused, not repaired. */
export function readCandidates(body: unknown): DealCandidate[] | string {
  const list = (body as { candidates?: unknown } | null)?.candidates;
  if (!Array.isArray(list) || list.length === 0) return 'candidates must be a non-empty list';
  if (list.length > MAX_CANDIDATES) return `at most ${MAX_CANDIDATES} candidates at a time`;
  const out: DealCandidate[] = [];
  for (const raw of list) {
    const c = raw as Record<string, unknown>;
    const kind = c?.kind;
    if (typeof kind !== 'string' || !(DEAL_KINDS as readonly string[]).includes(kind)) return 'unknown kind';
    const key = typeof c.key === 'string' ? c.key.trim().slice(0, 80) : '';
    // Letters, digits and plain punctuation only: this text goes into a prompt.
    const name = typeof c.name === 'string' ? c.name.replace(/[^\p{L}\p{N} &'.,()+-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    const monthly = Number(c.monthlyMinor);
    if (!key || !name) return 'every candidate needs a key and a name';
    if (!Number.isInteger(monthly) || monthly <= 0 || monthly > 10_000_00) return 'monthlyMinor must be a positive whole number of pence';
    out.push({ key, kind: kind as DealKind, name, monthlyMinor: monthly });
  }
  return out;
}

export const DEALS_SYSTEM =
  'You find current UK consumer deals for a household deciding whether to switch supplier. ' +
  'Search the live web before answering. Use only pages you actually retrieved: never invent a provider, a price or a URL. ' +
  'A price must be the one the page states now, in pounds per month; if the page gives none, use null. ' +
  'Reply with JSON only, no prose around it, in exactly this shape: ' +
  '{"summary": string, "deals": [{"provider": string, "plan": string, "monthly_gbp": number|null, "contract": string|null, "url": string, "note": string|null}]}. ' +
  'At most three deals, cheapest first. The summary is one or two plain sentences on whether switching looks worthwhile.';

export function dealPrompt(c: DealCandidate, now: Date): string {
  const month = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'Europe/London' }).format(now);
  const pounds = (c.monthlyMinor / 100).toFixed(2);
  return [
    `What I have now: ${KIND_LABEL[c.kind].toLowerCase()} from ${c.name}, about £${pounds} a month.`,
    `Find up to three current deals, as of ${month}, that could cost less for the same kind of service.`,
    KIND_BRIEF[c.kind],
  ].join('\n');
}

function hostOf(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
}

const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/**
 * Read the model's answer against the pages it retrieved. A deal survives only
 * if its link is on a host the search cited; the rest are counted as dropped.
 */
export function readDeals(text: string, citations: Array<{ url: string; title?: string | null }>): { summary: string; deals: Deal[]; dropped: number; sources: Array<{ url: string; title: string }> } | null {
  // The outermost braces: a code fence or a stray sentence around the JSON
  // does not matter.
  const body = text;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body.slice(start, end + 1));
  } catch {
    return null;
  }
  const o = parsed as { summary?: unknown; deals?: unknown };
  const seen = new Set<string>();
  const sources = citations
    .filter((c) => hostOf(c.url) && (seen.has(c.url) ? false : (seen.add(c.url), true)))
    .slice(0, 10)
    .map((c) => ({ url: c.url, title: str(c.title, 120) ?? hostOf(c.url)! }));
  const cited = new Set(sources.map((s) => hostOf(s.url)));

  const deals: Deal[] = [];
  let dropped = 0;
  for (const raw of Array.isArray(o.deals) ? o.deals.slice(0, 3) : []) {
    const d = raw as Record<string, unknown>;
    const url = str(d.url, 500);
    const host = url ? hostOf(url) : null;
    const provider = str(d.provider, 80);
    if (!url || !host || !provider || !cited.has(host)) {
      dropped += 1;
      continue;
    }
    const gbp = typeof d.monthly_gbp === 'number' && Number.isFinite(d.monthly_gbp) && d.monthly_gbp > 0 && d.monthly_gbp < 10_000 ? d.monthly_gbp : null;
    deals.push({
      provider,
      plan: str(d.plan, 120) ?? '',
      monthlyMinor: gbp == null ? null : Math.round(gbp * 100),
      contract: str(d.contract, 60),
      url,
      note: str(d.note, 240),
    });
  }
  return { summary: str(o.summary, 400) ?? '', deals, dropped, sources };
}
