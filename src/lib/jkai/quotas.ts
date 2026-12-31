/**
 * What is left of everything that has a limit: thinking, credit, searches,
 * the machines. PURE.
 *
 * SR-Main reads them all (`$lib/today/quotas.server`) and answers at
 * `/api/brain/quotas`; the menu on every jkai bar (`components/jkai/Quotas`)
 * draws them. This file and that menu are the same in SR-Main, SR-Jkai-Core
 * and SR-Workflows, whose pages share one address.
 */

/** `watch`: getting close. `out`: used up, or being refused. */
export type Tone = 'ok' | 'watch' | 'out';

export interface Quota {
  name: string;
  /** Percent gone, 0 to 100. Null where there is no whole to be a part of. */
  used: number | null;
  /** What is left, in words: "31% left", "22 GB free". */
  left: string;
  tone: Tone;
  /** When it starts again, epoch ms. */
  resetAt?: number | null;
  note?: string | null;
}

export interface QuotaRow extends Quota {
  /** A machine's disk, memory and processor, side by side. */
  parts?: Quota[];
}

export interface QuotaGroup {
  name: string;
  /** The page with the detail. */
  href: string;
  rows: QuotaRow[];
}

export interface Quotas {
  at: number;
  /** Percent of thinking left in whichever ChatGPT window is nearest its end. Null when it could not be read. */
  left: number | null;
  groups: QuotaGroup[];
  /** What did not answer. */
  missing: string[];
}

/** Where jkai's bar reads them. */
export const QUOTAS_URL = '/api/brain/quotas';

const WATCH_FROM = 80;
export const toneOf = (used: number, watchFrom = WATCH_FROM): Tone => (used >= 100 ? 'out' : used >= watchFrom ? 'watch' : 'ok');

/** Everything close to its limit or past it, by name. */
export function toWatch(q: Quotas | null): string[] {
  return (q?.groups ?? []).flatMap((g) => g.rows).flatMap((r) =>
    r.parts ? r.parts.filter((p) => p.tone !== 'ok').map((p) => `${r.name} ${p.name.toLowerCase()}`) : r.tone === 'ok' ? [] : [r.name],
  );
}

/** "Starts again in 25 minutes", "… in 4 hours", "… on Sunday at 14:00", "… on 1 February". */
export function startsAgain(resetAt: number | null | undefined, now: number): string | null {
  if (!resetAt) return null;
  const minutes = Math.round((resetAt - now) / 60_000);
  if (minutes < 1) return 'Starts again any moment';
  if (minutes < 60) return `Starts again in ${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Starts again in ${hours} hour${hours === 1 ? '' : 's'}`;
  const at = new Date(resetAt);
  if (hours < 6 * 24) return `Starts again on ${at.toLocaleDateString('en-GB', { weekday: 'long' })} at ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  return `Starts again on ${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
}
