// src/lib/daydream/joined/money.ts
//
// What a figure IS. PURE. A sum that was paid or is owed can tie two things
// together and can be lost. A cover limit, a budget or an estimate is the size of
// something, and does neither: one large round sum on an insurance policy and in a
// funding plan are two different facts that happen to be written the same.

export type Role = 'moves' | 'bound' | 'unknown';

const BOUND = /\b(limit|max(?:imum)?|cover(?:age|ed)?|liabilit\w*|protection|up to|per (?:event|item|claim)|excess|sum insured|budget\w*|estimat\w*|forecast|funding|target|salary|salaries|rate|range|threshold|allowance|fscs|worth|valu\w+|savings?|rrp|previous|old price|was)\b/i;
const MOVES = /\b(paid|pay|payment|payable|total|due|balance|premium|charge\w*|refund\w*|invoice|fee|fees|cost|price|deposit|subtotal|instal?ment|bill|debit|amount|order|fare)\b/i;

/** "Contents cover maximum" is a limit though it says nothing was paid; "Previous monthly premium" is no longer owed. */
export const roleOf = (label: string): Role => (BOUND.test(label) ? 'bound' : MOVES.test(label) ? 'moves' : 'unknown');
