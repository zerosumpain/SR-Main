// src/lib/spend/sample.ts
//
// A made-up household in TrueLayer's own payload shapes, for the local stack
// and the tests. The local stack has no bank credential (and must never get
// production's), so `/projects/spend?sample=1` — honoured only in `dev` —
// runs these payloads through the SAME readers the live path uses. Every name
// here is invented.
//
// It is awkward in the ways the real statements are: almost nothing classified,
// PayPal lines that name no shop, a card that is repaid but not linked.
//
// Deterministic: a day's payments depend only on the day, so every window and
// every visit reads the same figures.

import { fromTrueLayerAccount, fromTrueLayerBalance, fromTrueLayerCard, fromTrueLayerTx, fromDirectDebit, fromStandingOrder, windowFor, type Balance, type Commitment, type SpendSource, type SpendTx } from './truelayer';
import type { SpendLoad } from './load.server';
import type { PayPalRow } from './paypal';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SAMPLE_RAW = {
  accounts: [
    { account_id: 'acc-current', account_type: 'TRANSACTION', display_name: 'Current account', currency: 'GBP', provider: { display_name: 'Sample Bank' }, account_number: { number: '00000000', sort_code: '00-00-00' } },
  ],
  cards: [
    { account_id: 'card-credit', card_type: 'CREDIT', display_name: 'Credit card', partial_card_number: '4321', currency: 'GBP', provider: { display_name: 'Sample Bank' } },
  ],
  directDebits: [
    { direct_debit_id: 'dd1', name: 'CITY COUNCIL TAX', status: 'Active', previous_payment_amount: 182.0, previous_payment_timestamp: '2026-12-01T00:00:00Z', currency: 'GBP' },
    { direct_debit_id: 'dd2', name: 'GRIDWISE ENERGY', status: 'Active', previous_payment_amount: 141.37, previous_payment_timestamp: '2026-12-05T00:00:00Z', currency: 'GBP' },
    { direct_debit_id: 'dd3', name: 'SKYLINE MOBILE', status: 'Active', previous_payment_amount: 24.0, previous_payment_timestamp: '2026-12-12T00:00:00Z', currency: 'GBP' },
  ],
  standingOrders: [
    { frequency: 'Monthly', status: 'Active', payee: 'HARBOUR LETTINGS', reference: 'RENT', next_payment_amount: 1250.0, next_payment_date: '2027-01-01T00:00:00Z', currency: 'GBP' },
  ],
  balances: {
    'acc-current': { currency: 'GBP', available: 2346.18, current: 1846.18, overdraft: 500 },
    'card-credit': { currency: 'GBP', available: 3911.4, current: 1088.6, credit_limit: 5000 },
  },
};

interface Raw {
  transaction_id: string;
  timestamp: string;
  description: string;
  transaction_type: 'DEBIT' | 'CREDIT';
  transaction_category: string;
  transaction_classification: string[];
  merchant_name?: string;
  amount: number;
  currency: 'GBP';
}

type Sources = { 'acc-current': Raw[]; 'card-credit': Raw[] };
const DAY_MS = 86_400_000;
const dayNo = (d: Date) => Math.floor(d.getTime() / DAY_MS);
/** Each day has its own dice, so a day reads the same whichever window asks for it, and tomorrow too. */
const dice = (day: number, salt = 0) => rng((day * 7919 + salt * 104729 + 20261219) >>> 0);

/**
 * What the household bought through PayPal on a day. The bank side of it is a
 * line saying only "PAYPAL PAYMENT", two to five days later, as a real bank's is.
 * `usd` is the price in dollars; `elsewhere` was charged to a card that is not
 * linked; `with` is a second purchase PayPal collected in the same bank line.
 */
interface SamplePurchase {
  name: string;
  item: string;
  gbp: number;
  usd?: number;
  elsewhere?: boolean;
  declined?: boolean;
  lag: number;
  with?: { name: string; item: string; gbp: number };
}
function paypalOn(day: number): SamplePurchase[] {
  const r = dice(day, 3);
  const dom = new Date(day * DAY_MS).getUTCDate();
  const out: SamplePurchase[] = [];
  const pounds = (lo: number, hi: number) => Math.round((lo + r() * (hi - lo)) * 100) / 100;
  if (dom === 14) out.push({ name: 'PixelCloud', item: 'Cloud photo storage, 200 GB', gbp: 8.99, lag: 3 });
  if (r() < 0.09) out.push({ name: 'Nimbus Games', item: ['Moonlit Harbour', 'Tiny Railways 2', 'Season pass'][Math.floor(r() * 3)], gbp: [7.99, 7.99, 14.99][Math.floor(r() * 3)], lag: 2 + Math.floor(r() * 4) });
  if (r() < 0.06) out.push({ name: 'Little Paper Shop', item: ['Handmade notebook', 'Print, A3'][Math.floor(r() * 2)], gbp: pounds(9, 34), lag: 2 + Math.floor(r() * 3) });
  if (dom === 21) out.push({ name: 'Brightside Softworks', item: 'Editor licence, monthly', gbp: 15.8, usd: 20, lag: 3 });
  if (r() < 0.025) out.push({ name: 'Retro Parts Co', item: 'Replacement keyboard switches', gbp: pounds(18, 60), elsewhere: true, lag: 0 });
  if (dom === 27) out.push({ name: 'Fernside Plants', item: 'Two house plants', gbp: 21.5, lag: 3, with: { name: 'Little Paper Shop', item: 'Greetings cards', gbp: 8.25 } });
  if (dom === 9) out.push({ name: 'Nimbus Games', item: 'Collector edition', gbp: 64.99, declined: true, lag: 0 });
  return out;
}

/** Raw transactions per source over the `days` before `now`. */
export function sampleTransactions(now: Date, days: number): Sources {
  const acc: Raw[] = [];
  const card: Raw[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * DAY_MS);
    const no = dayNo(d);
    const r = dice(no);
    const dom = d.getUTCDate();
    const dow = d.getUTCDay();
    let n = 0;
    const mk = (day: Date, type: 'DEBIT' | 'CREDIT', amount: number, description: string, kind: string, cls: string[] = [], merchant?: string): Raw => ({
      transaction_id: `sample-${no}-${++n}`,
      timestamp: new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate())).toISOString(),
      description,
      transaction_type: type,
      transaction_category: kind,
      transaction_classification: cls,
      ...(merchant ? { merchant_name: merchant } : {}),
      amount: type === 'DEBIT' ? -Math.round(amount * 100) / 100 : Math.round(amount * 100) / 100,
      currency: 'GBP',
    });

    // Like the real bank, no classification on nearly anything: the shop has to
    // be read out of the statement line.
    if (dom === 25) acc.push(mk(d, 'CREDIT', 3850, 'NORTHFIELD LTD SALARY', 'CREDIT', ['Income', 'Salary']));
    if (dom === 1) acc.push(mk(d, 'DEBIT', 1250, 'HARBOUR LETTINGS RENT', 'STANDING_ORDER'));
    if (dom === 1) acc.push(mk(d, 'DEBIT', 182, 'CITY COUNCIL TAX', 'DIRECT_DEBIT'));
    if (dom === 5) acc.push(mk(d, 'DEBIT', 110 + r() * 60, 'GRIDWISE ENERGY', 'DIRECT_DEBIT'));
    if (dom === 12) acc.push(mk(d, 'DEBIT', 24, 'SKYLINE MOBILE', 'DIRECT_DEBIT'));
    if (dom === 3) card.push(mk(d, 'DEBIT', 10.99, 'STREAMBOX.COM LONDON GBR 4321', 'DEBIT', ['Entertainment', 'Streaming'], 'Streambox'));
    if (dom === 17) card.push(mk(d, 'DEBIT', 11.99, 'TUNELY PREMIUM', 'DEBIT', ['Entertainment', 'Music'], 'Tunely'));
    if (dom === 20) acc.push(mk(d, 'DEBIT', 400, 'TO SAVINGS POT', 'TRANSFER', ['Transfers']));
    if (dow === 6) card.push(mk(d, 'DEBIT', 70 + r() * 45, 'FRESHWAY STORES 3297 LEEDS GBR 4321', 'DEBIT'));
    if (dow === 3 && r() < 0.7) card.push(mk(d, 'DEBIT', 12 + r() * 20, 'CORNER GROCER 0412 LEEDS GBR GBR 4321', 'DEBIT'));
    if (dow >= 1 && dow <= 5 && r() < 0.55) card.push(mk(d, 'DEBIT', 3.1 + r() * 1.5, 'BEAN THERE COFFEE LEEDS GBR 4321', 'DEBIT'));
    if (dow >= 1 && dow <= 5 && r() < 0.4) card.push(mk(d, 'DEBIT', 6.8, 'METRO RAIL TICKETS LEEDS GBR 4321', 'DEBIT'));
    if (r() < 0.12) card.push(mk(d, 'DEBIT', 15 + r() * 120, 'RIVERMART MARKETPLACE LONDON GBR 4321', 'DEBIT'));
    if ((dow === 5 || dow === 6) && r() < 0.35) card.push(mk(d, 'DEBIT', 25 + r() * 55, 'SumUp **THE OLD MILL KITCHEN YORK GBR GBR 4321', 'DEBIT'));
    if (r() < 0.05) card.push(mk(d, 'DEBIT', 40 + r() * 30, 'PUMP & GO FUEL LEEDS GBR 4321', 'DEBIT'));
    if (r() < 0.02) acc.push(mk(d, 'DEBIT', 50, 'CASH MACHINE HIGH ST', 'ATM'));
    if ((dow === 2 || dow === 4) && r() < 0.5) card.push(mk(d, 'DEBIT', 2.8 + r() * 4, 'SQ *HARBOURSIDE BAKERY LEEDS GBR 4321', 'DEBIT'));
    // Names no rule can read: for the sorting, the look-up and the owner.
    if (dom === 18) acc.push(mk(d, 'DEBIT', 37.5, 'LARKSPUR 77120', 'DIRECT_DEBIT'));
    if (dow === 0 && r() < 0.4) card.push(mk(d, 'DEBIT', 12 + r() * 30, 'QUILLON LEEDS GBR 4321', 'DEBIT'));
    if (dom === 2) acc.push(mk(d, 'DEBIT', 45, 'ANNA REED ANNA REED VIA MOBILE - PYMT FP 02/12/26 10 00000000000000000N', 'TRANSFER'));
    // A long weekend away, in the second week of last month.
    const back = (now.getUTCFullYear() - d.getUTCFullYear()) * 12 + now.getUTCMonth() - d.getUTCMonth();
    if (back === 1 && dom >= 9 && dom <= 12) {
      card.push(mk(d, 'DEBIT', 24 + r() * 40, 'TRATTORIA AL PONTE VERONA VR ITA 4321', 'DEBIT'));
      card.push(mk(d, 'DEBIT', 5 + r() * 8, 'BAR ROSSO SRL VERONA VR ITA 4321', 'DEBIT'));
    }
    if (back === 1 && dom === 6) card.push(mk(d, 'DEBIT', 486, 'HALLWAY FURNISHINGS LEEDS GBR 4321', 'DEBIT'));
    if (r() < 0.02) card.push(mk(d, 'CREDIT', 22.5, 'RIVERMART MARKETPLACE LONDON GBR 4321', 'CREDIT'));

    // PayPal takes its money days after the purchase, and does not say for what.
    for (let lag = 2; lag <= 5; lag++) {
      for (const p of paypalOn(no - lag)) {
        if (p.lag === lag && !p.elsewhere && !p.declined) acc.push(mk(d, 'DEBIT', p.gbp + (p.with?.gbp ?? 0), 'PAYPAL PAYMENT', 'DIRECT_DEBIT'));
      }
    }

    // The linked card is cleared in full from the current account on the 8th:
    // the two legs the ledger must read as one movement, not two costs. The
    // other card is not linked, so only the money leaving can be seen.
    if (dom === 8) acc.push(mk(d, 'DEBIT', cardBill(d), 'SAMPLE BANK CREDIT CARD', 'DIRECT_DEBIT'));
    if (dom === 9) card.push(mk(d, 'CREDIT', cardBill(d), 'FASTER PAYMENT RECEIVED - THANK YOU', 'CREDIT'));
    if (dom === 16) acc.push(mk(d, 'DEBIT', 120 + (d.getUTCMonth() % 5) * 18, 'NORTHBANK CREDIT CARD', 'DIRECT_DEBIT'));
  }
  return { 'acc-current': acc, 'card-credit': card };
}
const cardBill = (d: Date) => 600 + d.getUTCMonth() * 37;

/** The household's PayPal activity, in the rows PayPal itself writes. */
export function samplePayPal(now: Date, window: { from: string; to: string }): PayPalRow[] {
  const rows: PayPalRow[] = [];
  const first = dayNo(new Date(`${window.from}T00:00:00Z`));
  const last = Math.min(dayNo(new Date(`${window.to}T00:00:00Z`)), dayNo(now));
  for (let no = first; no <= last; no++) {
    const day = new Date(no * DAY_MS).toISOString().slice(0, 10);
    let n = 0;
    const row = (r: Partial<PayPalRow> & { amount: number }): PayPalRow => {
      const { amount, ...rest } = r;
      return { id: `PP${no}X${++n}`, ts: `${day}T1${n % 10}:00:00.000Z`, day, code: 'T0006', status: 'S', refId: null, name: '', items: [], amountMinor: Math.round(amount * 100), currency: 'GBP', ...rest };
    };
    for (const p of paypalOn(no)) {
      const buy = row({ amount: -(p.usd ?? p.gbp), currency: p.usd ? 'USD' : 'GBP', name: p.name, items: [p.item], status: p.declined ? 'D' : 'S' });
      rows.push(buy);
      if (p.declined) continue;
      if (p.usd) rows.push(row({ amount: -p.gbp, code: 'T0200', refId: buy.id }), row({ amount: p.usd, currency: 'USD', code: 'T0200', refId: buy.id }));
      if (p.with) rows.push(row({ amount: -p.with.gbp, name: p.with.name, items: [p.with.item] }));
      if (!p.elsewhere && !p.with) rows.push(row({ amount: p.gbp, code: 'T0300', refId: buy.id }));
      if (p.elsewhere) rows.push(row({ amount: p.gbp, code: 'T0700', refId: buy.id }));
    }
  }
  return rows;
}

export function sampleSpend(now: Date, days: number): SpendLoad {
  const window = windowFor(now, days);
  const sources = [
    ...SAMPLE_RAW.accounts.map(fromTrueLayerAccount),
    ...SAMPLE_RAW.cards.map(fromTrueLayerCard),
  ].filter((s): s is SpendSource => s !== null);
  const raw = sampleTransactions(now, days);
  const txs: SpendTx[] = [];
  for (const [sourceId, list] of Object.entries(raw)) {
    for (const t of list) {
      const tx = fromTrueLayerTx(t as unknown as Record<string, unknown>, sourceId);
      if (tx) txs.push(tx);
    }
  }
  const commitments: Commitment[] = [
    ...SAMPLE_RAW.directDebits.map((d) => fromDirectDebit(d, 'acc-current')),
    ...SAMPLE_RAW.standingOrders.map((s) => fromStandingOrder(s, 'acc-current')),
  ].filter((c): c is Commitment => c !== null);
  return {
    ...window,
    sources,
    txs: txs.sort((a, b) => b.ts.localeCompare(a.ts)),
    commitments,
    balances: Object.entries(SAMPLE_RAW.balances)
      .map(([id, b]) => fromTrueLayerBalance(b, id, now.toISOString()))
      .filter((b): b is Balance => b !== null),
    warnings: [],
    error: null,
    authDead: false,
    fetchedAt: now.toISOString(),
  };
}
