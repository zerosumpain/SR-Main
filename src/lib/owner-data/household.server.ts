// src/lib/owner-data/household.server.ts
//
// Gathering the household's movement for the think loop and chat
// (`household.ts`): the nightly patterns report and its month history, the
// live forecast, the forecast's own scorecard and the weekly digest.
// Every read is soft, as on the situation card: one that fails is "unknown"
// in the text and costs the cycle nothing. The forecast is read as the OWNER
// (`{ kind: 'owner' }`, as the watch and parent alerts read it) — the think
// loop is his, and only a PRIVATE cycle ever calls this; chat's tools are
// owner-only (`chat-tools.ts`).

import { renderMovement, movementCardLines, MOVEMENT_SECTIONS, type MovementInputs, type MovementSection } from './household';

const soft = async <T>(p: Promise<T>): Promise<T | null> => {
  try {
    return await p;
  } catch {
    return null;
  }
};

export async function loadMovement(now = new Date()): Promise<MovementInputs> {
  const [{ loadPatterns, loadHistory }, { loadForecast }, { loadScorecard }, { loadDigest }, { listMembers }, { historyView }] = await Promise.all([
    import('$lib/home/presence/patterns.server'),
    import('$lib/home/presence/forecast.server'),
    import('$lib/home/presence/forecast-eval.server'),
    import('$lib/home/presence/forecast-digest.server'),
    import('$lib/home/presence/members'),
    import('$lib/home/presence/patterns-history'),
  ]);
  const [{ loadAhead, loadLog }, { activityOf }, { localClock }, { DEFAULT_SUBJECT }] = await Promise.all([
    import('$lib/home/presence/trip-log.server'), import('$lib/home/presence/activity'), import('$lib/home/presence/forecast'), import('$lib/home/presence/types'),
  ]);
  const today = localClock(now).date, week = +now - 7 * 86_400_000;
  const [report, read, stored, digest, history, roster, log, ahead] = await Promise.all([
    soft(loadPatterns()),
    soft(loadForecast({ kind: 'owner' }, 28, null, now)),
    soft(loadScorecard()),
    soft(loadDigest()),
    soft(loadHistory()),
    soft(listMembers()),
    soft(loadLog(localClock(+now - 60 * 86_400_000).date, today, now)),
    soft(loadAhead(now)),
  ]);
  return {
    report,
    forecast: read?.forecast ?? null,
    scorecard: stored?.latest ?? null,
    digest,
    history: history ? historyView(history) : null,
    trips: log ? log.trips.filter((t) => t.start >= week) : null,
    ahead,
    activity: log ? log.people.map((p) => activityOf(p.subject, log.days, today, p.child)).filter((a) => a != null) : null,
    placeNames: log ? Object.fromEntries(Object.entries(log.places).map(([id, p]) => [id, p.name])) : {},
    owner: DEFAULT_SUBJECT,
    names: Object.fromEntries((roster ?? []).map((m) => [m.subject, m.displayName])),
  };
}

/** The situation card's movement lines. */
export async function movementCard(now = new Date()): Promise<string[]> {
  return movementCardLines(await loadMovement(now));
}

/** The `household_patterns` tool. */
export async function householdPatternsTool(args: Record<string, unknown>, now = new Date()): Promise<string> {
  const asked = typeof args.section === 'string' ? args.section : 'summary';
  const section = ((MOVEMENT_SECTIONS as readonly string[]).includes(asked) ? asked : 'summary') as MovementSection;
  const person = typeof args.person === 'string' ? args.person : null;
  return renderMovement(await loadMovement(now), section, person);
}
