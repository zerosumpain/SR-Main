// The five figures in the strip under the hero, picked from the public /now
// figures, so the front page carries five numbers rather than the whole page.
import type { NowFigures } from '$lib/now/now';

export interface StripFigures {
  here: number | null;
  views: number | null;
  calls: number | null;
  runs: number | null;
  stories: number | null;
}

/** How long the front page waits for them. Past that the browser asks. */
export const STRIP_WAIT_MS = 400;

export function stripFigures(f: NowFigures): StripFigures {
  return {
    here: f.site.here,
    views: f.site.day?.views ?? null,
    calls: f.machines?.callsYesterday ?? null,
    runs: f.machines?.runsWeek ?? null,
    stories: f.news?.total ?? null,
  };
}

/** What the strip prints, or nothing when no figure is in: five dashes say less than no strip. */
export function stripItems(f: StripFigures | null): { id: keyof StripFigures; n: number | null; label: string }[] {
  if (!f || Object.values(f).every((n) => n === null)) return [];
  return [
    { id: 'here', n: f.here, label: 'here now' },
    { id: 'views', n: f.views, label: 'page views, 24 hours' },
    { id: 'calls', n: f.calls, label: 'AI calls yesterday' },
    { id: 'runs', n: f.runs, label: f.runs === 1 ? 'workflow run this week' : 'workflow runs this week' },
    { id: 'stories', n: f.stories, label: 'stories gathered' },
  ];
}

/** The figures if they are read in time, else null. Never rejects. */
export async function inTime<T>(read: Promise<T>, waitMs = STRIP_WAIT_MS): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => (timer = setTimeout(resolve, waitMs, null)));
  try {
    return await Promise.race([read.catch(() => null), late]);
  } finally {
    clearTimeout(timer);
  }
}
