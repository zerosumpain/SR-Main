// src/lib/home/presence/checked.ts
//
// What jkai made of the things the home screens say (`$lib/home-check` does the
// asking). PURE: the shape of a check, the names the things go by, and which are
// held back. The loaders behind the pages, the app, chat and daydreams leave a
// held thing out, so it is gone everywhere at once; the strip at the top of the
// page says what was held and why, and one press puts it back.
//
// Two things are never held back, whatever jkai thinks: where somebody is, and an
// alert. A wrong one is marked. Hiding a right one is the mistake that matters.

export const SCREENS = {
  now: '/home', people: '/home/people', patterns: '/home/people/patterns', trips: '/home/people/patterns/trips', places: '/home/people/places',
  echoes: '/home/echoes', voice: '/home/voice', devices: '/home/devices', wishlist: '/jkai/daydreams/watches', backlog: '/home/backlog',
} as const;
export type Screen = keyof typeof SCREENS;
export const SCREEN_LABEL: Record<Screen, string> = { now: 'Now', people: 'Travel desk', patterns: 'Patterns & forecast', trips: 'Trips', places: 'Places', echoes: 'Echoes', voice: 'Voice', devices: 'Devices', wishlist: 'Wish list', backlog: 'Backlog' };

export type Verdict = 'ok' | 'doubt' | 'wrong';
export interface Check {
  id: string;
  screens: Screen[];
  /** What the page says, in words. */
  text: string;
  verdict: Verdict;
  why: string;
  /** What it goes against: something he told jkai, or another thing on the screens. */
  because: string | null;
  by: 'jkai' | 'john';
  held: boolean;
  sig: string;
  /** The words without their numbers: his word stands while these do. */
  says: string;
  at: string;
  /** The memory his word was written to. */
  memoryId?: string;
}
export interface Checks { at: string | null; /** Still to be looked at. */ waiting: number; error: string | null; /** Pages part of which could not be read, so was not checked. */ down?: Screen[]; items: Record<string, Check> }
export const NO_CHECKS: Checks = { at: null, waiting: 0, error: null, items: {} };

/** Short, and the same for the same words. */
export function hash(s: string): string {
  let h = 5381;
  for (const c of s) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0;
  return h.toString(36);
}

/** "Went 5 times" is the same thing to say as "went 6 times". */
export const saysOf = (text: string) => hash(text.replace(/\d+/g, '#'));

export const idOf = {
  finding: (text: string) => `finding:${saysOf(text)}`,
  change: (key: string) => `change:${key}`,
  next: (m: { subject: string; routineId: string | null; to: string }) => `next:${m.subject}:${m.routineId ?? m.to}`,
  ahead: (e: { subject: string; what: string; date: string }) => `ahead:${e.subject}:${e.what}:${e.date}`,
  lapsed: (l: { subject: string; placeId: string; weekday: number }) => `lapsed:${l.subject}:${l.placeId}:${l.weekday}`,
};
export const heldIds = (c: Checks): ReadonlySet<string> => new Set(Object.values(c.items).filter((x) => x.held).map((x) => x.id));

/** The page an address belongs to. A page under one of them is that one's. */
export function screenOf(path: string): Screen | null {
  const all = (Object.entries(SCREENS) as Array<[Screen, string]>).sort((a, b) => b[1].length - a[1].length);
  return all.find(([, p]) => path === p || (p !== '/home' && path.startsWith(`${p}/`)))?.[0] ?? null;
}

const ORDER: Record<Verdict, number> = { wrong: 0, doubt: 1, ok: 2 };
export const checksOn = (c: Checks, screen: Screen): Check[] => Object.values(c.items).filter((x) => x.screens.includes(screen)).sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict] || a.id.localeCompare(b.id));
