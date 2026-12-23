import type { ActivityHandler } from './types';
import { chatContinuation } from './activities/chat-continuation';
import { conversationCheckin } from './activities/conversation-checkin';
import { buildProgressCheck } from './activities/build-progress-check';
import { homeObserve } from './activities/home-observe';
import { householdLive } from './activities/household-live';
import { daydreamFeatures } from './activities/daydream-features';
import { homePlaces } from './activities/home-places';
import { daydreamBank } from './activities/daydream-bank';
import { daydreamNotebook } from './activities/daydream-notebook';
import { daydreamThink } from './activities/daydream-think';
import { daydreamMail } from './activities/daydream-mail';
import { daydreamSiteReview } from './activities/daydream-site-review';
import { daydreamStaleSweep } from './activities/daydream-stale-sweep';
import { daydreamMemory } from './activities/daydream-memory';
import { daydreamImprove } from './activities/daydream-improve';
import { activitySync } from './activities/activity-sync';
import { alexaSignalsSync, alexaVoiceSync, alexaVoiceTopics } from './activities/alexa-voice';
import { newsBrief } from './activities/news-brief';
import { familySteps, familySteps4pm } from './activities/family-steps';
import { familyBacklogDigest } from './activities/family-backlog';
import { forecastNightly } from './activities/forecast-nightly';
import { backlogGrooming } from './activities/backlog-grooming';
import { forgeSchedulesActivity } from './activities/forge-schedules';
import { modelRouting } from './activities/model-routing';
import { voiceDrift } from './activities/voice-drift';
import { wishlistSweep } from './activities/wishlist-sweep';
import { securityAdvisories } from './activities/security-advisories';
import { nightlySuite } from './activities/nightly-suite';
import { sandboxProof } from './activities/sandbox-proof';

/**
 * The full set of available heartbeat activity handlers. The engine looks
 * up each row in heartbeat_activities by name; rows whose name doesn't
 * appear here are skipped with a 'skipped' outcome ("no handler").
 */
const handlers: ActivityHandler[] = [
  newsBrief,
  chatContinuation,
  conversationCheckin,
  buildProgressCheck,
  homeObserve,
  householdLive,
  daydreamFeatures,
  homePlaces,
  daydreamBank,
  daydreamNotebook,
  daydreamThink,
  daydreamMail,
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
  backlogGrooming,
  forgeSchedulesActivity,
  modelRouting,
  voiceDrift,
  wishlistSweep,
  securityAdvisories,
  nightlySuite,
  sandboxProof,
];

const byName = new Map(handlers.map((h) => [h.name, h]));

export function getHandler(name: string): ActivityHandler | null {
  return byName.get(name) ?? null;
}

export function listHandlers(): ActivityHandler[] {
  return handlers.slice();
}
