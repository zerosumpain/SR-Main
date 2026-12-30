// src/lib/brain/measure.server.ts
//
// The figure an ambition is measured by, read from his own record through the
// readers that already undo how each one is stored (`owner-data/normalise`).

import { EXTRA_HEADINGS, EXTRA_METRICS, isExtraMetric, loadExtraSeries } from '$lib/daydream/think/extra-series.server';
import { localDay } from '$lib/owner-data/day';
import { APPLE_SERIES, SERIES_KEYS, WHOOP_SERIES, seriesDays } from '$lib/owner-data/health.server';
import { lowerIsBetter, reached, soonest, trendWords, type Day } from './measure';
import type { AmbitionUnder } from './types';

/** Every daily series the site can read, and no other. */
export const MEASURE_SERIES: readonly string[] = [...SERIES_KEYS, ...EXTRA_METRICS];

/** Figures added up over a day: today's is only part of one. */
const ADDED_UP = new Set<string>(['daylightMinutes', 'mindfulMinutes', 'familyShare', 'awayOvernight', ...Object.keys(APPLE_SERIES).filter((k) => APPLE_SERIES[k].how === 'sum')]);
const HISTORY_DAYS = 365;

/** The series with what each is counted in, for the model that picks one. */
export const seriesList = (): string =>
  MEASURE_SERIES.map((key) => `${key} (${isExtraMetric(key) ? EXTRA_HEADINGS[key] : (WHOOP_SERIES[key] ?? APPLE_SERIES[key]).unit})`).join(', ');

export async function readDays(series: string, now: Date): Promise<Day[]> {
  if (!MEASURE_SERIES.includes(series)) return [];
  const days = isExtraMetric(series)
    ? [...(await loadExtraSeries(series, HISTORY_DAYS, now))].map(([day, value]) => ({ day, value })).sort((a, b) => a.day.localeCompare(b.day))
    : ((await seriesDays(series, HISTORY_DAYS, now)) ?? []);
  const today = localDay(now);
  return ADDED_UP.has(series) ? days.filter((d) => d.day < today) : days;
}

export interface Reading {
  measure: NonNullable<AmbitionUnder['measure']>;
  /** The last 30 and 90 days in words. */
  trend: string;
  /** The latest reading is at or past the target. That asks him; it never ends anything. */
  reached: boolean;
}

/** The measure with today's figures in it. Null when there is no series to read, or nothing in it. */
export async function readMeasure(measure: AmbitionUnder['measure'], saidAt: Date, now: Date): Promise<Reading | null> {
  if (measure?.kind !== 'series' || !measure.series) return null;
  const days = await readDays(measure.series, now);
  if (!days.length) return null;
  const today = localDay(now);
  const last = days.at(-1)!;
  const said = localDay(saidAt);
  // Where he stood when he said it, kept once set.
  const first = measure.start ?? (() => {
    const d = days.filter((x) => x.day <= said).at(-1) ?? days[0];
    return { value: d.value, at: d.day };
  })();
  const { target } = measure;
  const lower = lowerIsBetter(measure.series, target, first.value);
  const could = target === undefined ? null : soonest(days, { series: measure.series, target, lower, today });
  const { soonest: _old, ...kept } = measure;
  return {
    measure: { ...kept, start: first, latest: { value: last.value, at: last.day }, lower, ...(could ? { soonest: could } : {}) },
    trend: trendWords(days, today),
    reached: target !== undefined && reached(last.value, target, lower),
  };
}
