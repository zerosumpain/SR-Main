// src/lib/brain/measure.ts
//
// Where a figure of his stands, how it has been moving, and how soon the target
// could be reached. All of it is worked out here from his own readings: a model
// may put it into words, never work it out. PURE: `measure.server.ts` reads.

export interface Day {
  /** YYYY-MM-DD. */
  day: string;
  value: number;
}

/**
 * The fastest a figure is ever assumed to move in the right direction, a month.
 * A good few weeks in his record can be luck or an illness ending; this stops
 * one of those becoming a promise.
 */
export const MOST_A_MONTH: Readonly<Record<string, number>> = {
  sleep_hours: 0.5, deep_minutes: 10, rem_minutes: 10, sleep_performance: 5, sleep_resp_rate: 0.5, recovery: 8, hrv: 5, rhr: 2, skin_temp: 0.2, strain: 1.5,
  steps: 1500, active_energy: 150, heart_rate: 3, hrv_apple: 5, rhr_apple: 2, resp_rate: 0.5, wrist_temp: 0.2, spo2: 1, daylight: 20, mindful: 10,
  mood: 0.2, vo2max: 1, walking_speed: 0.1,
  daylightMinutes: 20, wristTemp: 0.2, mindfulMinutes: 10, familyShare: 5, awayOvernight: 0.1,
};

const LOWER = new Set(['rhr', 'rhr_apple', 'resp_rate', 'sleep_resp_rate']);
const HIGHER = new Set(['sleep_hours', 'deep_minutes', 'rem_minutes', 'sleep_performance', 'recovery', 'hrv', 'hrv_apple', 'steps', 'active_energy', 'spo2', 'daylight', 'mindful', 'mood', 'vo2max', 'walking_speed', 'daylightMinutes', 'mindfulMinutes', 'familyShare']);

/** Whether a lower figure is the better one. Where the figure alone does not say, the target against where he started does. */
export function lowerIsBetter(series: string, target?: number, start?: number): boolean {
  if (LOWER.has(series)) return true;
  if (HIGHER.has(series)) return false;
  return target !== undefined && start !== undefined && target < start;
}

export const reached = (latest: number, target: number, lower: boolean): boolean => (lower ? latest <= target : latest >= target);

export function shown(n: number): string {
  const a = Math.abs(n);
  return String(a >= 100 ? Math.round(n) : a >= 10 ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100);
}

const DAY = 86_400_000;
const at = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const variance = (xs: number[]) => {
  const m = mean(xs);
  return xs.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, xs.length - 1);
};

/** The straight line through the last `span` days: the change a month, how far that could be out, and the day-to-day swing. */
export function trendOver(days: readonly Day[], today: string, span: number): { change: number; give: number; swing: number } | null {
  const end = at(today);
  const within = days.filter((d) => end - at(d.day) < span && at(d.day) <= end);
  if (within.length < 10 || at(within.at(-1)!.day) - at(within[0].day) < span / 2) return null;
  const xs = within.map((d) => at(d.day));
  const ys = within.map((d) => d.value);
  const mx = mean(xs);
  const my = mean(ys);
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx;
  const rest = ys.reduce((a, y, i) => a + (y - my - slope * (xs[i] - mx)) ** 2, 0);
  const swing = Math.sqrt(rest / (within.length - 2));
  return { change: slope * 30, give: (2 * swing * 30) / Math.sqrt(sxx), swing };
}

/** The last 30 and 90 days in words, saying when the movement is lost in the noise. */
export function trendWords(days: readonly Day[], today: string): string {
  return [30, 90]
    .map((span) => {
      const t = trendOver(days, today, span);
      if (!t) return `Too few readings in the last ${span} days to say which way it is going.`;
      if (Math.abs(t.change) <= t.give) return `No clear change over the last ${span} days: it moves by about ${shown(t.swing)} from one day to the next.`;
      return `${t.change > 0 ? 'Up' : 'Down'} about ${shown(Math.abs(t.change))} a month over the last ${span} days, give or take ${shown(t.give)}.`;
    })
    .join(' ');
}

const MIN_READINGS = 30;
const MIN_SPAN = 84;
/** Eight weeks, its first fortnight set against its last. */
const WINDOW = 56;
const EDGE = 14;
const APART = WINDOW - EDGE;
const TOO_FAR = 3 * 365;

/** The best rate a day he has held for eight weeks, in the right direction, well clear of the noise. Null when there is none. */
function bestRate(days: readonly Day[], lower: boolean): number | null {
  const points = days.map((d) => ({ x: at(d.day), y: d.value }));
  let best: number | null = null;
  for (let from = points[0].x; from + WINDOW - 1 <= points.at(-1)!.x; from += 7) {
    const a = points.filter((p) => p.x >= from && p.x < from + EDGE).map((p) => p.y);
    const b = points.filter((p) => p.x >= from + WINDOW - EDGE && p.x < from + WINDOW).map((p) => p.y);
    if (a.length < 5 || b.length < 5) continue;
    const gain = lower ? mean(a) - mean(b) : mean(b) - mean(a);
    // Three standard errors: with this many windows, two would find a "best" in pure noise.
    if (gain <= 0 || gain <= 3 * Math.sqrt(variance(a) / a.length + variance(b) / b.length)) continue;
    best = Math.max(best ?? 0, gain / APART);
  }
  return best;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayAfter = (today: string, days: number) => new Date((at(today) + Math.ceil(days)) * DAY).toISOString().slice(0, 10);
const roughly = (day: string, today: string) => {
  const d = Number(day.slice(8, 10));
  const year = day.slice(0, 4) === today.slice(0, 4) ? '' : ` ${day.slice(0, 4)}`;
  return `${d <= 10 ? 'early' : d <= 20 ? 'mid' : 'late'} ${MONTHS[Number(day.slice(5, 7)) - 1]}${year}`;
};

/**
 * The soonest it could be reached, as a range: at his own best sustained pace,
 * never faster than `MOST_A_MONTH`, and at half that. Null when the record is
 * too thin to say, holds no such stretch, or he is there already.
 */
export function soonest(days: readonly Day[], o: { series: string; target: number; lower: boolean; today: string }): { by: string; why: string } | null {
  if (days.length < MIN_READINGS || at(days.at(-1)!.day) - at(days[0].day) < MIN_SPAN) return null;
  const best = bestRate(days, o.lower);
  const most = (MOST_A_MONTH[o.series] ?? 0) / 30;
  if (!best || !most) return null;
  const now = mean(days.filter((d) => at(days.at(-1)!.day) - at(d.day) < EDGE).map((d) => d.value));
  const gap = o.lower ? now - o.target : o.target - now;
  const rate = Math.min(best, most);
  if (gap <= 0 || gap / rate > TOO_FAR) return null;
  const by = dayAfter(o.today, gap / rate);
  const slow = dayAfter(o.today, (2 * gap) / rate);
  const [first, last] = [roughly(by, o.today), roughly(slow, o.today)];
  const pace = best > most ? `Counting on no more than ${shown(rate * 30)} a month, less than your best eight weeks` : `At the pace of your best eight weeks, about ${shown(rate * 30)} a month`;
  return { by, why: `${pace}: ${first === last ? `around ${first}` : `between ${first} and ${last}, the later one at half that pace`}.` };
}
