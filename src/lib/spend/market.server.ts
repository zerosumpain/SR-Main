// Looking at the market, one grounded search per kind of product ($lib/spend/market
// says what leaves and what may be claimed). SR-Spend asks: when the owner
// presses for it, and once a week for at most two kinds if they leave that on.
// An answer is held for a day, so asking again re-reads nothing fresh.

import { askTheWeb, pageBacks } from './deals.server';
import { MARKET_SYSTEM, marketPrompt, readOffers, type MarketAsk, type MarketKind, type MarketResult, type Offer } from './market';

const HOLD_MS = 24 * 3600_000;
const held = new Map<string, { at: number; value: MarketResult }>();

async function lookAt(a: MarketAsk, now: Date): Promise<MarketResult> {
  const base = { ...a, foundAt: now.toISOString() };
  const nothing = (error: string): MarketResult => ({ ...base, summary: '', offers: [], sources: [], dropped: 0, error });
  try {
    const { text, citations } = await askTheWeb(MARKET_SYSTEM, marketPrompt(a, now));
    const read = readOffers(text, citations);
    if (!read) return nothing('The search answered in a form that could not be read.');
    const opened = (await Promise.all(read.unchecked.map(async (o) => ((await pageBacks(o)) ? o : null)))).filter((o): o is Offer => o !== null);
    const sources = [...read.sources];
    for (const o of opened) if (!sources.some((s) => s.url === o.url)) sources.push({ url: o.url, title: new URL(o.url).hostname.replace(/^www\./, '') });
    return { ...base, summary: read.summary, offers: [...read.offers, ...opened], sources, dropped: read.dropped + read.unchecked.length - opened.length, error: null };
  } catch (e) {
    return nothing(e instanceof Error ? e.message.slice(0, 300) : String(e));
  }
}

export async function lookAtMarket(asks: MarketAsk[], now = new Date()): Promise<MarketResult[]> {
  const out: MarketResult[] = [];
  // One after another: at most four, and the searches share a rate limit.
  for (const a of asks) {
    const key = `${a.kind}|${a.sizeMinor ?? ''}`;
    const hit = held.get(key);
    if (hit && now.getTime() - hit.at < HOLD_MS) {
      out.push(hit.value);
      continue;
    }
    const value = await lookAt(a, now);
    // A failure is not held: the next look should try again.
    if (!value.error) held.set(key, { at: now.getTime(), value });
    out.push(value);
  }
  return out;
}

const INVENTED: Record<MarketKind, Array<Partial<Offer>>> = {
  savings: [{ product: 'Easy Saver', rate: 4.6, terms: 'Includes 0.9% that ends after a year.' }, { product: 'Everyday Saver', rate: 4.35, terms: 'Three withdrawals a year.' }],
  cash_isa: [{ product: 'Flexible ISA', rate: 4.4, terms: 'Takes transfers in.' }],
  fixed: [{ product: 'One-year bond', rate: 4.55, months: 12, terms: 'From £1,000.' }],
  balance_transfer: [{ product: 'Transfer card', rate: 24.9, months: 32, feePct: 3.2, terms: 'You may be offered a shorter time.' }],
  loan: [{ product: 'Personal loan', rate: 6.1, terms: 'On £7,500 to £15,000 over one to five years.' }],
  mortgage: [{ product: 'Two-year fix', rate: 4.15, months: 24, terms: '£999 fee, up to 75% of the value.' }],
  bank_switch: [{ product: 'Current account', bonusMinor: 180_00, terms: 'Pay in £1,500 and move two direct debits.' }],
  energy: [{ product: 'Fix for a year', monthlyMinor: 128_00, months: 12, terms: 'For typical use.' }],
  broadband: [{ product: 'Full fibre 150', monthlyMinor: 24_00, months: 24, terms: 'Goes up by £3 each April.' }],
  mobile: [{ product: '30GB SIM', monthlyMinor: 8_00, months: 1, terms: 'No rise during the plan.' }],
  car_insurance: [{ product: 'Compare 26 days before renewal' }],
  home_insurance: [{ product: 'Compare three weeks before renewal' }],
};

/** Invented answers for the local stack's sample household. Never live. */
export function sampleMarket(asks: MarketAsk[], now = new Date()): MarketResult[] {
  return asks.map((a) => ({
    ...a,
    summary: 'Sample answer, invented for the local stack.',
    offers: INVENTED[a.kind].map((o, i) => ({ provider: ['Example Bank', 'Sample Society'][i] ?? 'Example', product: '', rate: null, monthlyMinor: null, feePct: null, months: null, bonusMinor: null, terms: null, url: `https://example.com/${a.kind}-${i + 1}`, ...o })),
    sources: [{ url: 'https://example.com/', title: 'example.com (sample)' }],
    dropped: 0,
    error: null,
    foundAt: now.toISOString(),
  }));
}
