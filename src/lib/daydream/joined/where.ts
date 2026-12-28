// src/lib/daydream/joined/where.ts
//
// Where somebody turned out to be says what a trip is for. PURE; the reading is
// `where.server.ts`.

import type { Context } from './context';
import type { Trace } from './traces';

export interface Arrival {
  who: string;
  name: string;
  /** "Conference centre", when a search has said. */
  what?: string | null;
  /** London days there. */
  days: string[];
  lat: number;
  lon: number;
  contexts: Context[];
}

/** The part of a trip or a stay away that a phone has been to. PURE. */
export function arrivedAt(t: Trace, list: readonly Arrival[], owner: string): Trace {
  if (!t.span) return t;
  const who = t.who?.length ? t.who : [owner];
  const there = list.filter((a) => who.includes(a.who) && a.days.some((d) => d >= t.span!.from && d <= t.span!.to)).sort((a, b) => b.days.length - a.days.length)[0];
  if (!there) return t;
  const first = there.days.find((d) => d >= t.span!.from)!;
  const arrived = `${there.who[0].toUpperCase()}${there.who.slice(1)} got to ${there.name}${there.what ? ` (${there.what.toLowerCase()})` : ''} on ${first}`;
  return {
    // In its words too, so that whoever labels it reads what it turned out to be.
    ...t, text: `${t.text}. ${arrived}`, at: { name: there.name, lat: there.lat, lon: there.lon }, contexts: [...new Set([...(t.contexts ?? []), ...there.contexts])],
    arrived,
  };
}
