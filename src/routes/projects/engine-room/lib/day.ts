// day.ts — the day Daydream thinks in, as sums: how many questions fit in it, how many of
// them should have been asked by now, and whether it is asleep. Times are where I live.

export interface Hours { start: number; end: number }

export const slotsIn = (cadence: number, h: Hours): number => Math.ceil(((h.end - h.start) * 60) / cadence);

export const asleepAt = (minute: number, h: Hours): boolean => minute < h.start * 60 || minute >= h.end * 60;

/** Slots begun by this minute of the day. The first is on the hour it wakes. */
export const slotsDone = (minute: number, cadence: number, h: Hours): number =>
  Math.min(slotsIn(cadence, h), Math.max(0, Math.floor((minute - h.start * 60) / cadence) + 1));

/** Minutes since midnight, in London. */
export function londonMinute(at: Date = new Date()): number {
  const [h, m] = at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/London' }).split(':').map(Number);
  return h * 60 + m;
}
