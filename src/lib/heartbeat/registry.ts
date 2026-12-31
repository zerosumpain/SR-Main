import type { ActivityHandler } from './types';
import { homeObserve } from './activities/home-observe';
import { householdLive } from './activities/household-live';
import { daydreamFeatures } from './activities/daydream-features';
import { homePlaces } from './activities/home-places';
import { homeCheck } from './activities/home-check';
import { daydreamBank } from './activities/daydream-bank';
import { daydreamNotebook } from './activities/daydream-notebook';
import { daydreamThink } from './activities/daydream-think';
import { daydreamMail } from './activities/daydream-mail';
import { daydreamJoined } from './activities/daydream-joined';
import { daydreamHere } from './activities/daydream-here';
import { daydreamHabits } from './activities/daydream-habits';
import { daydreamPropose } from './activities/daydream-propose';
import { daydreamMull } from './activities/daydream-mull';
import { jkaiPlans } from './activities/jkai-plans';
import { daydreamSiteReview } from './activities/daydream-site-review';
import { daydreamStaleSweep } from './activities/daydream-stale-sweep';
import { daydreamMemory } from './activities/daydream-memory';
import { daydreamImprove } from './activities/daydream-improve';
import { activitySync } from './activities/activity-sync';
import { alexaSignalsSync, alexaVoiceSync, alexaVoiceTopics } from './activities/alexa-voice';
import { daydreamBrief } from './activities/daydream-brief';
import { daydreamNews } from './activities/daydream-news';
import { familySteps, familySteps4pm } from './activities/family-steps';
import { familyBacklogDigest } from './activities/family-backlog';
import { forecastNightly } from './activities/forecast-nightly';
import { newsPulse } from './activities/news-pulse';
import { modelRouting } from './activities/model-routing';
import { voiceDrift } from './activities/voice-drift';
import { researchSteps } from './activities/research-steps';
import { researchWatch } from './activities/research-watch';
import { wishlistSweep } from './activities/wishlist-sweep';
import { securityAdvisories } from './activities/security-advisories';
import { nightlySuite } from './activities/nightly-suite';
import { siteThings } from './activities/site-things';

/**
 * The full set of available heartbeat activity handlers. The engine looks
 * up each row in heartbeat_activities by name; rows whose name doesn't
 * appear here are skipped with a 'skipped' outcome ("no handler").
 */
const handlers: ActivityHandler[] = [
  homeObserve,
  householdLive,
  daydreamFeatures,
  homePlaces,
  homeCheck,
  daydreamBank,
  daydreamNotebook,
  daydreamThink,
  daydreamMail,
  daydreamJoined,
  daydreamHere,
  daydreamHabits,
  daydreamNews,
  daydreamBrief,
  daydreamPropose,
  jkaiPlans,
  daydreamMull,
  daydreamSiteReview,
  daydreamStaleSweep,
  daydreamMemory,
  daydreamImprove,
  activitySync,
  alexaVoiceSync,
  alexaSignalsSync,
  alexaVoiceTopics,
  familySteps,
  familySteps4pm,
  familyBacklogDigest,
  forecastNightly,
  newsPulse,
  modelRouting,
  voiceDrift,
  researchSteps,
  researchWatch,
  wishlistSweep,
  securityAdvisories,
  nightlySuite,
  siteThings,
];

const byName = new Map(handlers.map((h) => [h.name, h]));

export function getHandler(name: string): ActivityHandler | null {
  return byName.get(name) ?? null;
}

export function listHandlers(): ActivityHandler[] {
  return handlers.slice();
}
