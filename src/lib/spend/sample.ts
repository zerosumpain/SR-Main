// src/lib/spend/sample.ts
//
// A made-up household in TrueLayer's own payload shapes, for the local stack
// and the tests. The local stack has no bank credential (and must never get
// production's), so `/projects/spend?sample=1` — honoured only in `dev` —
// runs these payloads through the SAME readers the live path uses. Every name
// here is invented.
//
// Deterministic: a seeded generator, so a screenshot or a test reads the same
// figures every time for the same `now`.

import { fromTrueLayerAccount, fromTrueLayerCard, fromTrueLayerTx, fromDirectDebit, fromStandingOrder, windowFor, type Commitment, type SpendSource, type SpendTx } from './truelayer';
import type { SpendLoad } from './load.server';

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

/** Raw transactions per source over the `days` before `now`. */
export function sampleTransactions(now: Date, days: number): { 'acc-current': Raw[]; 'card-credit': Raw[] } {
  const r = rng(20261219);
  const acc: Raw[] = [];
  const card: Raw[] = [];
  let n = 0;
  const mk = (day: Date, type: 'DEBIT' | 'CREDIT', amount: number, description: string, kind: string, cls: string[], merchant?: string): Raw => ({
    transaction_id: `sample-${++n}`,
    timestamp: new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 9 + Math.floor(r() * 10), Math.floor(r() * 60))).toISOString(),
    description,
    transaction_type: type,
    transaction_category: kind,
    transaction_classification: cls,
    ...(merchant ? { merchant_name: merchant } : {}),
    amount: type === 'DEBIT' ? -Math.round(amount * 100) / 100 : Math.round(amount * 100) / 100,
    currency: 'GBP',
  });

  let cardMonth = 0;
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000);
    const dom = d.getUTCDate();
    const dow = d.getUTCDay();

    if (dom === 25) acc.push(mk(d, 'CREDIT', 3850, 'NORTHFIELD LTD SALARY', 'CREDIT', ['Income', 'Salary']));
    if (dom === 1) acc.push(mk(d, 'DEBIT', 1250, 'HARBOUR LETTINGS RENT', 'STANDING_ORDER', ['Home', 'Rent']));
    if (dom === 1) acc.push(mk(d, 'DEBIT', 182, 'CITY COUNCIL TAX', 'DIRECT_DEBIT', ['Bills and Utilities', 'Council tax']));
    if (dom === 5) acc.push(mk(d, 'DEBIT', 110 + r() * 60, 'GRIDWISE ENERGY', 'DIRECT_DEBIT', ['Bills and Utilities', 'Energy']));
    if (dom === 12) acc.push(mk(d, 'DEBIT', 24, 'SKYLINE MOBILE', 'DIRECT_DEBIT', ['Bills and Utilities', 'Mobile phone']));
    if (dom === 3) card.push(mk(d, 'DEBIT', 10.99, 'STREAMBOX.COM', 'PURCHASE', ['Entertainment', 'Streaming'], 'Streambox'));
    if (dom === 17) card.push(mk(d, 'DEBIT', 11.99, 'TUNELY PREMIUM', 'PURCHASE', ['Entertainment', 'Music'], 'Tunely'));
    if (dom === 20) acc.push(mk(d, 'DEBIT', 400, 'TO SAVINGS POT', 'TRANSFER', ['Transfers']));
    if (dow === 6) card.push(mk(d, 'DEBIT', 70 + r() * 45, `4628 ${dom}DEC26 C , FRESHWAY STORES 3297 , LEEDS GB`, 'PURCHASE', ['Shopping', 'Groceries']));
    if (dow === 3 && r() < 0.7) card.push(mk(d, 'DEBIT', 12 + r() * 20, 'CORNER GROCER 0412', 'PURCHASE', ['Shopping', 'Groceries']));
    if (dow >= 1 && dow <= 5 && r() < 0.55) card.push(mk(d, 'DEBIT', 3.1 + r() * 1.5, 'BEAN THERE COFFEE', 'PURCHASE', ['Food & Dining', 'Coffee shops'], 'Bean There'));
    if (dow >= 1 && dow <= 5 && r() < 0.4) card.push(mk(d, 'DEBIT', 6.8, 'METRO RAIL TICKETS', 'PURCHASE', ['Transport', 'Public transport'], 'Metro Rail'));
    if (r() < 0.12) card.push(mk(d, 'DEBIT', 15 + r() * 120, 'RIVERMART MARKETPLACE', 'PURCHASE', ['Shopping', 'Online'], 'Rivermart'));
    if ((dow === 5 || dow === 6) && r() < 0.35) card.push(mk(d, 'DEBIT', 25 + r() * 55, 'THE OLD MILL KITCHEN', 'PURCHASE', ['Food & Dining', 'Restaurants'], 'The Old Mill Kitchen'));
    if (r() < 0.05) card.push(mk(d, 'DEBIT', 40 + r() * 30, 'PUMP & GO FUEL', 'PURCHASE', ['Transport', 'Fuel'], 'Pump & Go'));
    if (r() < 0.02) acc.push(mk(d, 'DEBIT', 50, 'CASH MACHINE HIGH ST', 'ATM', []));
    // Many banks send no classification at all: these two arrive "Uncategorised",
    // as most of a real statement does, for the payee look-up to fill in.
    if ((dow === 2 || dow === 4) && r() < 0.5) card.push(mk(d, 'DEBIT', 2.8 + r() * 4, 'SQ *HARBOURSIDE BAKERY', 'PURCHASE', []));
    if (dom === 14) card.push(mk(d, 'DEBIT', 8.99, 'PAYPAL *PIXELCLOUD', 'PURCHASE', []));
    if (i === Math.floor(days / 3)) card.push(mk(d, 'DEBIT', 486, 'HALLWAY FURNISHINGS', 'PURCHASE', ['Home', 'Furniture'], 'Hallway Furnishings'));
    if (r() < 0.02) card.push(mk(d, 'CREDIT', 22.5, 'RIVERMART REFUND', 'CREDIT', ['Shopping', 'Online'], 'Rivermart'));

    // The card is cleared in full from the current account on the 8th: the
    // two legs the analysis must recognise as one movement, not two costs.
    if (dom === 8) {
      const bill = Math.round((600 + cardMonth * 37) * 100) / 100;
      cardMonth++;
      acc.push(mk(d, 'DEBIT', bill, 'SAMPLE BANK CREDIT CARD', 'BILL_PAYMENT', ['Bills and Utilities', 'Credit card']));
      const next = new Date(d.getTime() + 86_400_000);
      if (next <= now) card.push(mk(next, 'CREDIT', bill, 'PAYMENT RECEIVED - THANK YOU', 'CREDIT', []));
    }
  }
  return { 'acc-current': acc, 'card-credit': card };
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
    warnings: [],
    error: null,
    authDead: false,
    fetchedAt: now.toISOString(),
  };
}
