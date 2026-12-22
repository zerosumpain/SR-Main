// What the rambler may know of the posters: the figures they print and nothing
// besides, taken from what the page was sent. A source that is not answering
// is null here, as it is a dash there.

import type { NowFigures } from '$lib/now/now';
import { skyFrom, WEATHER_WORDS } from '$lib/now/sky';
import type { NowVitals } from '$lib/now/vitals';
import type { ExhibitFacts } from './exhibits';

export interface PageFigures {
  figures: NowFigures;
  vitals: NowVitals | null | undefined;
  /** Null unless the page prints it. */
  bpm: number | null;
  steps: number | null;
  health: { km: number | null; steps: number | null } | null;
  daydream: { questions: number | null; worth: number | null } | null;
  valley: { day: number; generation: number | null; invented: number | null; places: number | null } | null;
  testLines: number | null;
  releases: { total: number; lines: number; days: { count: number }[] } | null;
  posts: { title: string }[];
}

export function factsFrom({ figures: { site, machines: m, news, built }, vitals, ...p }: PageFigures): ExhibitFacts {
  const counts = site.daily.map((d) => d.count);
  const town = vitals?.town?.trim() || null;
  const sky = skyFrom(vitals);
  const weather = town && sky.weather && vitals ? vitals.weather : null;
  const talked = news && [...news.talked].sort((a, b) => b.comments - a.comments)[0];
  return {
    here: site.here === null ? null : Math.max(1, site.here),
    visitors: site.day?.visitors ?? null,
    views: site.day?.views ?? null,
    month: counts.length ? counts.reduce((n, c) => n + c, 0) : null,
    today: counts.at(-1) ?? null,
    best: counts.length ? Math.max(...counts) : null,
    top: site.month ? site.top : undefined,
    stories: news?.day ?? null,
    feeds: news?.feeds ?? null,
    opened: news?.readMonth ?? null,
    argued: news ? (talked ?? null) : undefined,
    callsYesterday: m?.callsYesterday ?? null,
    callsWeek: m?.callsWeek ?? null,
    models: m?.models,
    runs: m?.runsWeek ?? null,
    jobs: m?.workflows ?? null,
    clean: m?.clean ?? null,
    questions: p.daydream?.questions ?? null,
    // The poster prints this only beside its questions.
    worth: p.daydream?.questions == null ? null : p.daydream.worth,
    tools: m?.jkaiSteps ?? null,
    toolsClean: m?.jkaiClean ?? null,
    sessions: built?.sessions ?? null,
    toolCalls: built?.toolCalls ?? null,
    lines: p.releases?.lines ?? null,
    tests: p.testLines,
    released: p.releases ? (p.releases.days.at(-1)?.count ?? 0) : null,
    releases: p.releases?.total ?? null,
    // Undefined while the page is still asking: he does not say the curtains are shut.
    town: vitals === undefined ? undefined : town,
    sky: weather && sky.weather ? WEATHER_WORDS[sky.weather].name : null,
    temp: weather ? Math.round(weather.temp) : null,
    wind: weather ? Math.round(sky.wind) : null,
    km: p.health?.km == null ? null : Math.max(0, Math.round(p.health.km)),
    // The poster is a dash without its kilometres, steps and all.
    steps: p.health?.km == null ? null : p.health.steps,
    bpm: p.bpm,
    stepsToday: p.steps,
    valleyDay: p.valley?.day ?? null,
    generation: p.valley?.generation ?? null,
    invented: p.valley?.invented ?? null,
    places: p.valley?.places ?? null,
    posts: p.posts.map((x) => x.title),
  };
}
