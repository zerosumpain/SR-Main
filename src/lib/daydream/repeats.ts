// src/lib/daydream/repeats.ts
//
// One matter, one seat. PURE.
//
// Seventy-seven price alerts for one flight each had the same date ahead, so they
// filled every seat of a look, and the next, and the next (John, 2026-12-25: "only
// showing the same google flights email"). The newest speaks for the rest.
//
// The same matter: one sender, one category, the same days still to come when it
// was written, and mostly the same words. All four, or two parcels due on one day
// would be one parcel. Whatever asks something of him, or answers him,
// always stands for itself.

import type { BacklogItem } from './mail-room';

/** Of the shorter one's words, how many the other has too. */
export const SAME_WORDS = 0.6;

const wordsOf = (i: BacklogItem): Set<string> => new Set((i.facts?.summary ?? '').toLowerCase().match(/\p{L}{4,}/gu) ?? []);

function matterOf(i: BacklogItem): string | null {
  if (!i.senderDomain || i.needsAction || i.facts?.sentTo === 'reply' || i.facts?.asks.some((a) => a.waitingOn === 'me')) return null;
  const day = i.observedAt.slice(0, 10);
  const ahead = [...new Set((i.facts?.dates ?? []).map((d) => d.date).filter((d) => d > day))].sort();
  return ahead.length ? [i.senderDomain, i.category ?? '', ...ahead].join('|') : null;
}

function alike(a: Set<string>, b: Set<string>): boolean {
  const fewer = Math.min(a.size, b.size);
  return fewer > 0 && [...a].filter((w) => b.has(w)).length / fewer >= SAME_WORDS;
}

/** The newest of each matter, in the order given, and by its id the older ones it speaks for. */
export function newestOfEach<T>(rows: readonly T[], itemOf: (row: T) => BacklogItem): { rows: T[]; repeats: Map<string, string[]> } {
  const heads = new Map<string, Array<{ id: string; words: Set<string> }>>();
  const repeats = new Map<string, string[]>();
  const dropped = new Set<string>();
  for (const i of rows.map(itemOf).sort((a, b) => b.observedAt.localeCompare(a.observedAt))) {
    const matter = matterOf(i);
    if (!matter) continue;
    const words = wordsOf(i);
    const same = heads.get(matter) ?? [];
    const head = same.find((h) => alike(h.words, words));
    if (!head) heads.set(matter, [...same, { id: i.id, words }]);
    else {
      dropped.add(i.id);
      repeats.set(head.id, [...(repeats.get(head.id) ?? []), i.id]);
    }
  }
  return { rows: rows.filter((r) => !dropped.has(itemOf(r).id)), repeats };
}
