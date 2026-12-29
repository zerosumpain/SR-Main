// The picture of the desk: a dot for a story, further up the more it is talked
// about, further right the faster it is moving, and lit when it is about the reader.
//
// PURE: figures in, places out. SR-AppleApp's `NewsLine.swift` sets the same field.
//
// Both scales are standing within a story's own wire (`pulse.ts`), so the dots
// spread over the whole of it, and two wires' leaders land on one spot. `apart`
// moves those off each other: a little out of place is a smaller lie than one
// dot hiding another.

import type { Pulse } from './pulse';

export const DOTS = 60;
/** From here a story is lit. */
export const LIT = 0.5;

export interface Dot {
  key: string;
  /** 0 to 1, left to right and bottom to top. */
  x: number;
  y: number;
  /** 0 to 1. */
  about: number;
  lit: boolean;
  /** Its place in "Look here first", from 1. */
  place: number | null;
}

export interface Field {
  dots: Dot[];
  /** On a wire that counts nothing, so there is nowhere to put them. The ones about the reader first. */
  uncounted: string[];
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** `gap`: the least room between two dots, as a share of the field's width and of its height. */
export function fieldOf(keys: readonly string[], pulses: Readonly<Record<string, Pulse>>, relevance: Readonly<Record<string, number>>, first: readonly string[], gap: { x: number; y: number }): Field {
  const about = (k: string) => relevance[k] ?? 0;
  const weight = (k: string) => (first.includes(k) ? 9 : 0) + (about(k) >= LIT ? 3 + about(k) : 0) + (pulses[k]?.popularity ?? 0) + (pulses[k]?.velocity ?? 0);
  const counted = keys.filter((k) => pulses[k] && pulses[k].popularity !== null).sort((a, b) => weight(b) - weight(a) || a.localeCompare(b)).slice(0, DOTS);
  const dots = counted.map((key): Dot => ({
    key, x: pulses[key].velocity ?? 0, y: pulses[key].popularity ?? 0, about: about(key), lit: about(key) >= LIT, place: first.includes(key) ? first.indexOf(key) + 1 : null,
  }));
  return { dots: apart(dots, gap), uncounted: keys.filter((k) => pulses[k]?.popularity === null).sort((a, b) => about(b) - about(a)) };
}

/** The ones that matter keep their place; each after them goes to the nearest free spot. */
function apart(dots: readonly Dot[], gap: { x: number; y: number }): Dot[] {
  const set: Dot[] = [];
  const free = (x: number, y: number) => set.every((d) => ((d.x - x) / gap.x) ** 2 + ((d.y - y) / gap.y) ** 2 >= 1);
  for (const d of dots) {
    let at = { x: d.x, y: d.y };
    // Outwards, a ring at a time. Sixty dots never fill the field, so this ends early.
    for (let ring = 1; ring <= 24 && !free(at.x, at.y); ring++) {
      const turns = 8 + ring * 6;
      const far = 0.5 + ring * 0.5;
      for (let turn = 0; turn < turns; turn++) {
        const a = (turn / turns) * 2 * Math.PI;
        const to = { x: clamp(d.x + Math.cos(a) * gap.x * far), y: clamp(d.y + Math.sin(a) * gap.y * far) };
        if (free(to.x, to.y)) { at = to; break; }
      }
    }
    set.push({ ...d, ...at });
  }
  return set;
}
