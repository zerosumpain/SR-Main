// src/lib/spend/market.ts
//
// What is on the market for a KIND of product: the best savings rates, the
// longest balance transfers, what a bank pays you to switch. PURE: the prompt,
// the input checks and the reading of the answer, as in deals.ts beside it.
//
// Less leaves here than for a deal. No supplier is named and no cost is given:
// the kind, and at most a size rounded to £500, which is rounded again here so
// an exact balance can never reach a prompt.
//
// The same honesty rule holds: an offer is shown only with a page behind it,
// one the search cited or one Main opened and found naming the provider. It is
// "found", with its day, and never advice.

import { hostOf, str } from './deals';

export const MARKET_KINDS = ['savings', 'cash_isa', 'fixed', 'balance_transfer', 'loan', 'mortgage', 'bank_switch', 'energy', 'broadband', 'mobile', 'car_insurance', 'home_insurance'] as const;
export type MarketKind = (typeof MARKET_KINDS)[number];

const BRIEF: Record<MarketKind, { what: string; size?: string; note: string }> = {
  savings: { what: 'easy-access savings accounts', size: 'to hold about', note: 'Highest AER first. Say in terms if the rate includes a bonus that ends, limits withdrawals or needs a current account. FSCS-protected providers only.' },
  cash_isa: { what: 'easy-access cash ISAs', size: 'to hold about', note: 'Highest AER first. Say in terms if it accepts transfers in, and if the rate includes a bonus that ends. FSCS-protected providers only.' },
  fixed: { what: 'one-year and two-year fixed-rate savings accounts', size: 'to hold about', note: 'Highest AER first, with months as the length of the fix. Say the least deposit in terms. FSCS-protected providers only.' },
  balance_transfer: { what: '0% balance transfer credit cards', size: 'to move about', note: 'Longest 0% first, with months as its length, fee_pct as the transfer fee and rate as the APR afterwards. Say in terms if the length depends on the applicant.' },
  loan: { what: 'unsecured personal loans', size: 'to borrow about', note: 'Lowest representative APR first, as rate. Say the amounts and lengths it applies to in terms.' },
  mortgage: { what: 'fixed-rate remortgage deals, two and five years', size: 'to borrow about', note: 'Lowest rate first, with months as the length of the fix. Say the product fee and the largest loan to value in terms.' },
  bank_switch: { what: 'cash offers for switching current account', note: 'Largest first, as bonus_gbp. Say what has to be paid in or moved across, and the closing date if there is one, in terms.' },
  energy: { what: 'fixed gas and electricity tariffs', note: 'Set against the current Ofgem price cap. Give monthly_gbp only for typical use and say so in terms. months is the length of the fix.' },
  broadband: { what: 'fibre home broadband deals for a new customer', note: 'Lowest monthly price first, with months as the contract. Say the speed, and any rise during the contract, in terms.' },
  mobile: { what: 'SIM-only mobile plans with at least 20GB', note: 'Lowest monthly price first, with months as the contract. Say the data and any rise during the contract in terms.' },
  car_insurance: { what: 'ways to pay less for car insurance', note: 'Prices are personal, so leave every figure null unless the page states a cashback or saving, which goes in bonus_gbp. Name comparison sites and insurers not on them, and when before renewal to look.' },
  home_insurance: { what: 'ways to pay less for home insurance', note: 'Prices are personal, so leave every figure null unless the page states a cashback or saving, which goes in bonus_gbp. Name comparison sites and insurers not on them, and when before renewal to look.' },
};

export interface MarketAsk { kind: MarketKind; sizeMinor: number | null }

export interface Offer {
  provider: string;
  product: string;
  /** Per cent a year: earned on savings, charged on a loan. */
  rate: number | null;
  monthlyMinor: number | null;
  feePct: number | null;
  /** How long the rate or the price lasts. */
  months: number | null;
  /** Cash for taking it. */
  bonusMinor: number | null;
  terms: string | null;
  url: string;
}
export interface MarketResult {
  kind: MarketKind;
  sizeMinor: number | null;
  summary: string;
  offers: Offer[];
  sources: Array<{ url: string; title: string }>;
  /** Offers whose page could not be found or did not name the provider. */
  dropped: number;
  error: string | null;
  foundAt: string;
}

export const MAX_ASKS = 4;
const STEP = 500_00;

/** Check what the app sent. Anything that does not fit is refused, not repaired. */
export function readAsks(body: unknown): MarketAsk[] | string {
  const list = (body as { asks?: unknown } | null)?.asks;
  if (!Array.isArray(list) || !list.length) return 'asks must be a non-empty list';
  if (list.length > MAX_ASKS) return `at most ${MAX_ASKS} kinds at a time`;
  const out: MarketAsk[] = [];
  for (const raw of list) {
    const a = (raw ?? {}) as Record<string, unknown>;
    if (!(MARKET_KINDS as readonly unknown[]).includes(a.kind)) return 'unknown kind';
    const size = a.sizeMinor ?? null;
    if (size !== null && !(Number.isInteger(size) && (size as number) > 0 && (size as number) <= 2_000_000_00)) return 'sizeMinor must be a positive whole number of pence, or null';
    if (out.some((o) => o.kind === a.kind)) return 'each kind once';
    out.push({ kind: a.kind as MarketKind, sizeMinor: size === null ? null : Math.max(STEP, Math.round((size as number) / STEP) * STEP) });
  }
  return out;
}

export const MARKET_SYSTEM =
  'You find what is on offer now in the UK for a household looking after its money. ' +
  "Search the live web before answering. Give each offer the address of its own page (the provider's product page, or a best-buy table listing it): that page is opened and checked, and an offer it does not back is discarded. Never invent a provider, a rate or a URL. " +
  'Every figure must be the one the page states now; if it gives none, use null. Only offers open to new customers across the UK. ' +
  'Reply with JSON only, no prose around it, in exactly this shape: ' +
  '{"summary": string, "offers": [{"provider": string, "product": string, "rate": number|null, "monthly_gbp": number|null, "fee_pct": number|null, "months": number|null, "bonus_gbp": number|null, "terms": string|null, "url": string}]}. ' +
  'rate and fee_pct are per cent. At most four offers, best first. terms is one short sentence on the catch. The summary is one plain sentence on what a good one looks like today.';

export function marketPrompt(a: MarketAsk, now: Date): string {
  const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }).format(now);
  const b = BRIEF[a.kind];
  const size = a.sizeMinor && b.size ? `, ${b.size} £${(a.sizeMinor / 100).toLocaleString('en-GB')}` : '';
  return [`Find the best ${b.what} open today, ${day}${size}.`, b.note].join('\n');
}

const num = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const pence = (v: unknown, max: number): number | null => {
  const n = num(v, 0.01, max);
  return n === null ? null : Math.round(n * 100);
};

/** Read the answer against the pages the search used. `unchecked` is for the caller to open. */
export function readOffers(
  text: string,
  citations: Array<{ url: string; title?: string | null }>,
): { summary: string; offers: Offer[]; unchecked: Offer[]; dropped: number; sources: Array<{ url: string; title: string }> } | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let o: { summary?: unknown; offers?: unknown };
  try {
    o = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  const sources = [...new Map(citations.filter((c) => hostOf(c.url)).map((c) => [c.url, { url: c.url, title: str(c.title, 120) ?? hostOf(c.url)! }])).values()].slice(0, 10);
  const cited = new Set(sources.map((s) => hostOf(s.url)));
  const offers: Offer[] = [];
  const unchecked: Offer[] = [];
  let dropped = 0;
  for (const raw of Array.isArray(o.offers) ? o.offers.slice(0, 4) : []) {
    const d = (raw ?? {}) as Record<string, unknown>;
    const url = str(d.url, 500);
    const host = url ? hostOf(url) : null;
    const provider = str(d.provider, 80);
    if (!url || !host || !provider) {
      dropped += 1;
      continue;
    }
    const months = num(d.months, 1, 480);
    (cited.has(host) ? offers : unchecked).push({
      provider,
      product: str(d.product, 120) ?? '',
      rate: num(d.rate, 0, 100),
      monthlyMinor: pence(d.monthly_gbp, 10_000),
      feePct: num(d.fee_pct, 0, 20),
      months: months === null ? null : Math.round(months),
      bonusMinor: pence(d.bonus_gbp, 5_000),
      terms: str(d.terms, 240),
      url,
    });
  }
  return { summary: str(o.summary, 400) ?? '', offers, unchecked, dropped, sources };
}
