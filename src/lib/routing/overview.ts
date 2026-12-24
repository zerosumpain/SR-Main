// What the Routing tab on /admin/ai/models shows.
import { getCollectionBySlug } from '$lib/datastore';
import {
  loadAssignments,
  getRoutingConfig,
  isRoutingEnabled,
  listRuns,
  listEvents,
  loadOverrides,
} from '$lib/routing/events';
import { resolveDefaultModel } from '$lib/server/models/settings';
import { isSelectionRunning } from '$lib/routing/run';
import { buildSuccessIndex, type ProfileModelStat } from '$lib/routing/success';
import {
  SCHEDULE_WINDOW,
  RUNS_COLLECTION,
  EVENTS_COLLECTION,
  PROFILES,
  PROFILE_LABEL,
  PROFILE_BLURB,
  DEFAULT_CONFIG,
  PRICE_WEIGHT_CAP,
} from '$lib/routing/types';

// Reads tolerate the system collections not yet
// existing (the engine seeds them on boot / first run). Mutations go through the
// /api/admin/models/routing/* + /api/jkai/routing/* JSON routes.

export async function readRouting() {
  const [enabled, assignments, config, overrides, siteDefault] = await Promise.all([
    isRoutingEnabled(),
    loadAssignments(),
    getRoutingConfig(),
    loadOverrides(),
    resolveDefaultModel(),
  ]);

  const runsExist = await getCollectionBySlug(RUNS_COLLECTION);
  const eventsExist = await getCollectionBySlug(EVENTS_COLLECTION);
  const runs = runsExist ? await listRuns(20) : [];
  const events = eventsExist ? await listEvents(4000) : [];

  const index = buildSuccessIndex(events);
  const stats: ProfileModelStat[] = [...index.values()].sort(
    (a, b) => b.total - a.total || b.wilson - a.wilson,
  );
  const decidedCount = events.filter((e) => e.correctFirstTime != null).length;

  return {
    enabled,
    assignments,
    overrides,
    siteDefaultModelId: siteDefault.modelId,
    config,
    defaults: DEFAULT_CONFIG,
    priceWeightCap: PRICE_WEIGHT_CAP,
    running: isSelectionRunning(),
    schedule: { display: `${SCHEDULE_WINDOW.start} ${SCHEDULE_WINDOW.tz}` },
    runs,
    stats,
    eventCount: events.length,
    decidedCount,
    profiles: PROFILES.map((p) => ({ id: p, label: PROFILE_LABEL[p], blurb: PROFILE_BLURB[p] })),
  };
}

export type RoutingOverview = Awaited<ReturnType<typeof readRouting>>;
