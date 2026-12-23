import { privacyMaintenance } from '$lib/people/privacy-maintenance';
import { building } from '$app/environment';
// Daydream registers its chat toolset itself; see $lib/daydream/chat-tools.
import '$lib/daydream/chat-tools';
// The owner's private reads, trips and captures register theirs the same way
// (overhaul plan 2026-10-28, slice 7a).
import '$lib/owner-data/chat-tools';
import '$lib/trips/chat-tools';
import '$lib/captures/chat-tools';
// The knit's read and light-write tools, each registered by the domain that
// owns the service it wraps (workflow knit 2026-11-11, slices 3 and 4).
import '$lib/family/chat-tools';
import '$lib/games/chat-tools';
import '$lib/home/presence/chat-tools';
import '$lib/daydream/notebook/chat-tools';
import '$lib/releases/chat-tools';
import '$lib/estate/chat-tools';
import '$lib/nav/chat-tools';
import '$lib/site-review/chat-tools';
// Commissioning's quota reader and backlog intake, registered by the domains
// that own them so $lib/jkai never imports them back (see $lib/jkai/commission/ports).
import { registerCommissionQuota } from '$lib/daydream/commission-port';
import { registerCommissionIntake } from '$lib/selfimprove/commission-port';
registerCommissionQuota();
registerCommissionIntake();
// WhatsApp reply codes reach the tool catalogue through a port, so
// $lib/integrations never imports $lib/tools (see reply-code-port).
import { registerReplyCodeToolRuntime } from '$lib/tools/reply-code-runtime';
registerReplyCodeToolRuntime();
// The capability-gap queue (slice 7b): chat files a not-built-yet ask, the
// backlog takes it in out of band. Registered by selfimprove, which owns the
// backlog, so $lib/capabilities stays a leaf.
import { registerCapabilityGapQueue, drainCapabilityGaps, GAP_DRAIN_INTERVAL_MS } from '$lib/selfimprove/capability-gaps';
registerCapabilityGapQueue();
import { startForgeScheduler, stopForgeScheduler } from '$lib/jkai/forge-scheduler';
import {
  startDependencyMonitor,
  stopDependencyMonitor,
} from '$lib/dependencies/monitor.server';
import { startHealthWatch, stopHealthWatch } from '$lib/server/notify/health-watch';
import { startPushDispatch, stopPushDispatch } from '$lib/server/notify/push-dispatch';
import { startConnectorWatch, stopConnectorWatch } from '$lib/connectors/watch';
import { startWildmindWatch, stopWildmindWatch } from '$lib/wildmind/watch.server';
// JKAI build orchestrator no longer boots in the SvelteKit web app — it runs
// in the jkai-builder sidecar service (packages/jkai-builder/, system unit
// jkai-builder.service). Build-control routes call it over the Unix socket
// via $lib/jkai/builder-client. Phase 3 of jkai-build-rewrite.md in the Drive
// archive linked from docs/README.md.
// Side-effect import: every integration adapter registers itself on load.
// The barrel is maintained by the node-builder codegen.
import '$lib/integrations/adapters';
// Boots WhatsApp (delegated to the worker), the owner WhatsApp channel and
// Home Assistant, as the workflows barrel used to on import.
import '$lib/integrations/platform-boot';
import { isPublicPath, isGuestAllowedPath } from '$lib/auth';
import { requiredFor, satisfies } from '$lib/access/catalogue';
import { requestHost } from '$lib/request-host';
import { resolveAdminRedirect } from '$lib/nav/admin-nav';
import { isEmailAllowedToSignIn, isOwnerEmail } from '$lib/server/access';
import { sessionStillAllowed } from '$lib/server/session-recheck';
import { INVITE_COOKIE, signInWithInvite } from '$lib/server/invites';
import { REGISTER_COOKIE, REGISTER_COOKIE_MAX_AGE_S, REGISTER_FINISH_PATH, isRegisterNonce } from '$lib/server/registration';
import { viewerHolds, viewerOf } from '$lib/server/viewer';
import {
  VIEW_AS_COOKIE,
  VIEW_AS_PATH,
  VIEW_AS_WRITE_REFUSED,
  actAs,
  verifyViewAs,
  viewerForEmail,
} from '$lib/server/view-as';
import { rateLimit } from '$lib/server/rate-limit';
import { actAsDeviceMember, actAsDeviceOwner, memberDevice, nativeDevice, nativeViewAs, pairedDevice } from '$lib/server/native-gate';
import { hasMaintenanceSecret } from '$lib/server/maintenance-auth';
import { isPublicApiPath } from '$lib/server/public-api-paths';
import { shareReadRequest } from '$lib/deepdive/share';
import { hasStudioServiceToken } from '$lib/server/studio-auth';
import { invokeLaneFor, hasJkaiServiceToken, presentsCommissionToken } from '$lib/server/invoke-auth';
import { modelServiceAppFor } from '$lib/server/model-service-auth';
import { defaultsToNoStore } from '$lib/server/cache-defaults';
import { clientAddressOf, isDevBypassAddress, isLocalRequest } from '$lib/server/client-address';
import { SvelteKitAuth } from '@auth/sveltekit';
import Google from '@auth/sveltekit/providers/google';
import { isRedirect, redirect, type Handle } from '@sveltejs/kit';
import { sequence } from '@sveltejs/kit/hooks';
import { env } from '$env/dynamic/private';
import { withFrameAncestors } from '$lib/server/frame-policy';
import { frameDecisionFor, studioFrameHandle } from '$lib/server/frame-handle';
import { runsService } from '$lib/server/service-role';
import { initEventLoopMonitor, startBlockReporter, startMemoryLog } from '$lib/server/runtime-monitor';

// Main's watchdog measures this process, independently of Workflows ownership.
if (!building) {
  initEventLoopMonitor();
  startBlockReporter();
  startMemoryLog();
}

/**
 * The rate-limit decision, shared by the owner gate and the native device lanes.
 *
 * Lifted out of the owner gate when the iPhone lane was added: that lane returns
 * before the gate, so a copy of this logic there would have been a second place
 * for the ceilings to drift from the table they are supposed to enforce.
 *
 * Returns a 429 Response when the caller is over, or null to proceed.
 */
function rateLimited(pathname: string, method: string, callerKey: string): Response | null {
  const limit = RATE_LIMITS.find((r) => r.pattern.test(pathname) && (!r.methods || r.methods.includes(method)));
  if (!limit || method === 'GET') return null;
  const result = rateLimit(`${callerKey}:${limit.bucket ?? pathname}`, {
    capacity: limit.capacity,
    refillPerSecond: limit.refillPerSecond,
  });
  if (result.allowed) return null;
  return new Response(
    JSON.stringify({ error: 'Rate limit exceeded', retryAfterMs: result.retryAfterMs }),
    {
      status: 429,
      headers: {
        'Content-Type': 'application/json',
        'Retry-After': String(Math.ceil(result.retryAfterMs / 1000)),
      },
    },
  );
}

// Expensive endpoints — apply per-user rate limits.
// Pattern → { capacity (burst), refillPerSecond (steady-state) }. `methods`
// narrows an entry to those verbs; `bucket` shares one bucket across every
// path the pattern matches (otherwise each path has its own).
const RATE_LIMITS: Array<{
  pattern: RegExp;
  capacity: number;
  refillPerSecond: number;
  methods?: string[];
  bucket?: string;
}> = [
  // Synthesis is a per-toggle streamed LLM pass — costlier than a deep run kickoff
  // and user-triggerable in bursts. Must precede the broad /api/deepdive rule
  // because RATE_LIMITS.find() returns the FIRST matching pattern.
  { pattern: /^\/api\/deepdive\/[^/]+\/synthesize$/, capacity: 3, refillPerSecond: 3 / 60 }, // 3/min
  // /api/deepdive/source-image is GET-only and not listed here — the rate-limiter
  // below only fires on non-GET requests, so a GET entry would be dead code.
  // Cost is bounded by: auth gate + 1h in-process cache + 5s fetch timeout + SSRF guard.
  { pattern: /^\/api\/deepdive(\/|$)/, capacity: 5, refillPerSecond: 5 / 60 }, // 5/min
  // Starting a run (and, for members, the metered acts under it) — the same
  // ceiling as the legacy tree, so the newer door is not the cheaper one.
  { pattern: /^\/api\/research(\/|$)/, capacity: 5, refillPerSecond: 5 / 60 }, // 5/min
  // Keep-in-graph extracts with a model; research starts a run.
  { pattern: /^\/api\/news\/actions$/, capacity: 10, refillPerSecond: 10 / 60 }, // 10/min
  { pattern: /^\/api\/quickanswer(\/|$)/, capacity: 10, refillPerSecond: 10 / 60 }, // 10/min
  { pattern: /^\/api\/workflows\/orchestrator(\/|$)/, capacity: 10, refillPerSecond: 10 / 60 },
  { pattern: /^\/api\/workflows\/webhook(\/|$)/, capacity: 20, refillPerSecond: 20 / 60 },
  { pattern: /^\/api\/jkai\/builds(\/|$)/, capacity: 5, refillPerSecond: 5 / 60 },
  // Studio and Forge each kick off an autonomous multi-hour build (STUDIO_BUDGET:
  // up to $15 and 480 minutes). Unlike /builds these were unmatched entirely, so
  // a retry loop could queue them serially. 3/hour, not 3/minute.
  { pattern: /^\/api\/jkai\/(studio|forge)(\/|$)/, capacity: 3, refillPerSecond: 3 / 3600 }, // 3/hour
  { pattern: /^\/api\/jkai\/(conversations|chat)(\/|$)/, capacity: 30, refillPerSecond: 30 / 60 },
  // Each run is a docker exec with a 20s ceiling. 20/min is far more than a
  // human clicking Run in the runner window, and caps what a stuck retry loop
  // in that window could hold open at once.
  { pattern: /^\/api\/jkai\/run-snippet(\/|$)/, capacity: 20, refillPerSecond: 20 / 60 },
  { pattern: /^\/api\/projects\/share(\/|$)/, capacity: 30, refillPerSecond: 30 / 60 }, // share-link create/revoke
  // The phone's Drive uploads: one POST per file, so importing 200 photos (or
  // "move from phone" draining an album) is 200 writes in a minute or two and
  // broke on the 60/min lane below. Its own, larger bucket — 300 burst,
  // refilling at 5/s — still caps a runaway retry loop, and Drive's quota is
  // what bounds the bytes. Must precede the broad /api/native rule (first
  // match wins). Only the upload paths: `files` exactly (not a file's own
  // rename, delete or jkai calls) and the chunked `uploads` lane (phase 2).
  //
  // A chunk PUT of a resumable upload has its own bucket, ONE per device across
  // every session: a 4 GiB video is 512 sequential 8 MiB PUTs and several files
  // may go at once, so at ~10/s the 5/s refill above would 429 a long video
  // part-way. 20/s sustained (160 MiB/s of pieces — more than any phone sends)
  // with a 600 burst never starves a real upload and still caps a runaway loop;
  // Drive's 6 open sessions, staging guard and quota bound the bytes. Must
  // precede the entry below (first match wins).
  { pattern: /^\/api\/native\/drive\/uploads\/[^/]+$/, methods: ['PUT'], capacity: 600, refillPerSecond: 20, bucket: 'native-drive-chunks' },
  { pattern: /^\/api\/native\/drive\/(files|uploads(\/.*)?)$/, capacity: 300, refillPerSecond: 5 },
  // The phone's writes. Matched nothing until now: the per-device key was being
  // computed and handed to a table with no pattern for it, so `rateLimited`
  // returned null and the lane was uncapped. The limiter only fires on non-GET,
  // so this covers acknowledging notifications, changing a routing switch,
  // starting a thread and renaming or deleting one — not the reads.
  //
  // 60/min is far above anything a thumb produces (a background refresh sends
  // ONE acknowledgement for a whole batch) and low enough to stop a retry loop
  // in a background task from running all night.
  { pattern: /^\/api\/native(\/|$)/, capacity: 60, refillPerSecond: 60 / 60 },
];


// Start the Forge trigger scheduler (scheduled + autonomous brass-and-rails
// builds). Leader-elected on its own advisory-lock lane.
if (runsService('scheduler')) startForgeScheduler().catch((err) => {
  console.error('[hooks.server] Forge scheduler failed to start:', err);
});

// Record the public journey and upstream provider state every five minutes,
// including while nobody has /admin open.
if (runsService('scheduler')) startDependencyMonitor();

// Watch the health figures and raise a notification when they move. The check
// is cheap (a fingerprint comparison) and frequent; the three-hour floor John
// asked for lives on the `health` notification category, enforced against the
// ledger inside notifyOwner — so this interval is free to be much shorter than
// the rate at which anybody is told anything.
if (runsService('scheduler')) startHealthWatch();

// Push the owner's alert ledger to their phones as rows land — including the
// rows SR-Jkai-Core writes when a chat turn stops at a gate, which is why this
// reads the ledger rather than hooking notifyOwner. Rows claimed one at a time,
// so a second process running it cannot double-push.
if (runsService('scheduler')) startPushDispatch();

// Watch every connector and tell the owner (phone + WhatsApp, category
// `connections`) when one needs re-authorising or is down, with a 12-hour
// reminder while it stays that way. Replaced the 06:45 daily check, which let
// a Gmail token that died at 07:40 go unnoticed for 23 hours.
if (runsService('scheduler')) startConnectorWatch();

// Watch Wildmind and tell the owner's phone when JKai or Wren dies, once per
// death whatever restarts in between, and quietly once a day the best thing
// they invented. Watches nothing where the owner lane is not configured.
if (runsService('scheduler')) startWildmindWatch();

// The JKAI orphan-attachment sweep, WhatsApp escalation, the Drive
// Intelligence outbox drain and the nightly intel engine all run in
// SR-Jkai-Core now. Main's copies only ever started under
// SR_JKAI_CORE_OWNER=main and were retired with that rollback switch.

// Start the heartbeat engine — periodic autonomous activities (chat
// continuation, build/job nudges, workflow review). Tickers are configured
// in the heartbeat_activities table; the engine ticks every 30s and fires
// any activity whose next_tick_at has passed.
import { startHeartbeatEngine, stopHeartbeatEngine } from '$lib/heartbeat/engine';
if (runsService('background')) startHeartbeatEngine().catch((err) => {
  console.error('[hooks.server] Heartbeat engine failed to start:', err);
});

// Scheduled-callbacks engine — the OpenClaw "cron lane". One-shot
// time-based fires. Distinct from heartbeat (periodic agent turns) and
// background tasks (long-running watched work).
import { startScheduledEngine, stopScheduledEngine } from '$lib/scheduled/engine';
if (runsService('background')) startScheduledEngine().catch((err) => {
  console.error('[hooks.server] Scheduled engine failed to start:', err);
});

// Datastore TTL reaper + self-improvement seeds. The reaper sweeps expired
// records hourly; self-improvement seeds its system collections and API
// catalogue on every boot. Its nightly RUN is no longer scheduled here — that
// moved onto the heartbeat as the `daydream-improve` activity, so the site has
// one idle-cycle scheduler instead of two. Neither belongs in the jkai-builder
// sidecar process.
import { startDatastoreReaper, stopDatastoreReaper } from '$lib/datastore';
import { startSelfImprovementSeeds } from '$lib/selfimprove/engine';
import { startVoiceDrift } from '$lib/voice/drift-engine';
// Nightly workflow doctor — triages node_executions failures, quarantines
// runaway schedules, proposes fixes. Structural sibling of selfimprove: same
// prod-only cron gate, same leader-elected lane, so it boots the same way.
// Both engines now run on the heartbeat: this import only seeds the doctor's
// two datastore collections at boot, and `daydream-doctor` is the schedule.
import { startWorkflowDoctor, stopWorkflowDoctor } from '$lib/workflowdoctor/engine';
import { startBriefingEngine, stopBriefingEngine } from '$lib/briefing/engine';
import { startModelRouting, stopModelRouting } from '$lib/routing/engine';
// Research runs whose worker was lost. Worker state is process-local and
// `startResearch` is fire-and-forget, so a deploy landing mid-run used to strand
// the session permanently — seven of thirty-one production sessions were stuck
// in a non-terminal status before this existed, the oldest for four months. CI
// deploys on every merge, so the exposure is continuous.
import { runResumeSweep, RESUME_SWEEP_INTERVAL_MS } from '$lib/deepdive/resume';
// Durable family game rooms: wakes async games whose deadline passed, drops
// idle ones from memory and deletes rows past retention. Inert until a game
// declares `durable` (spec 2026-10-22-family-games-durable-rooms.md).
// Imported only where it runs: the registry pulls in every game module.
if (runsService('rooms')) {
  void import('$lib/games/rooms.server')
    .then((m) => m.startGameRoomSweep())
    .catch((err) => console.error('[hooks.server] game room sweep:', err));
}
// Re-enabled custom tools (plan P2-0a): every site process (web, http and the
// worker, whose daydreams call tools), and only the
// reviewed allow-list in $lib/tools/custom-tools-enabled. JKAI_CUSTOM_TOOLS=off
// is the kill switch; =on loads them whatever the role (the local preview,
// whose Main runs as 'builder' so no WhatsApp or engines start).
import { servesSite } from '$lib/server/service-role';
import { keepsOwnNativeCache } from '$lib/drive/native-preview-cache';
const customToolsSwitch = (process.env.JKAI_CUSTOM_TOOLS ?? '').trim().toLowerCase();
if (!building && customToolsSwitch !== 'off' && (customToolsSwitch === 'on' || servesSite())) {
  void import('$lib/tools/custom-tool-loader')
    .then((m) => m.loadCustomTools())
    .catch((err) => console.error('[hooks.server] custom tools:', err));
}
// Gaps a restart left queued; the usual path drains right after the chat call.
if (!building && runsService('background')) {
  setInterval(() => void drainCapabilityGaps(), GAP_DRAIN_INTERVAL_MS).unref?.();
}
if (runsService('background')) {
  startDatastoreReaper();
  startSelfImprovementSeeds();
  // Monthly, advisory only — it writes a note and never touches the card.
  startVoiceDrift();
  startWorkflowDoctor();
  startBriefingEngine();
  startModelRouting();
  /**
   * Deliberately delayed, then repeated.
   *
   * The delay is because a redeploy restarts this process while the OLD one may
   * still be finishing its graceful drain, and adopting a session its previous
   * owner is still working on would run it twice.
   *
   * The repeat is because one sweep at boot could not do the job it was written
   * for. It fires 30 seconds in, and only adopts a run whose heartbeat is older
   * than STALE_AFTER_MS (90 seconds) — so a run that was beating right up to the
   * restart is ALWAYS too fresh to be seen, and nothing ever looks again. It
   * survived to the next deploy, which lost the same race. Measured on
   * production 2026-08-15: the service restarted at 06:33:30 with a heartbeat
   * from 06:33:24, the sweep ran at 06:34:00 and skipped it, and the run sat
   * unowned in phase2 with 848 facts and nobody working on it.
   *
   * Now the sweep is a heartbeat of its own. A dead worker is picked up within a
   * couple of minutes rather than at the whim of when the next merge lands.
   */
  const sweep = () =>
    runResumeSweep().catch((err) => console.error('[hooks.server] research resume sweep:', err));
  setTimeout(() => {
    void sweep();
    setInterval(sweep, RESUME_SWEEP_INTERVAL_MS).unref?.();
  }, 30_000).unref?.();
}

// Graceful shutdown — stop schedulers so process can exit on SIGTERM

let shuttingDown = false;
async function gracefulShutdown() {
  // SIGTERM can fire more than once during a deploy; only drain/stop once.
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('[hooks.server] Shutting down...');
  // No workflow drain: this process runs no workflows (SR-Workflows does).
  stopHeartbeatEngine();
  stopScheduledEngine();
  stopForgeScheduler();
  stopDependencyMonitor();
  stopHealthWatch();
  stopPushDispatch();
  stopWorkflowCompletionTail();
  stopDatastoreReaper();
  stopWorkflowDoctor();
  stopBriefingEngine();
  stopConnectorWatch();
  stopWildmindWatch();
  stopModelRouting();
  // Durable game rooms write behind the move; save what is still unsaved
  // (bounded) so a deploy restart does not roll a room back.
  try {
    const { drainRoomWrites } = await import('$lib/games/rooms.server');
    await drainRoomWrites(2_000);
  } catch (err) {
    console.error('[hooks.server] game room drain failed:', err);
  }
  process.exit(0);
}

process.on('SIGTERM', () => void gracefulShutdown());
process.on('SIGINT', () => void gracefulShutdown());

// Build recovery moved to packages/jkai-builder/bin/start.ts.
// hooks.server.ts intentionally does NOT call orchestrator.recoverOnStartup()
// any more — the SvelteKit web app is no longer the build state owner.

// Subscribe build orchestrator to workflow_completed events for push-back delivery
import { registerDeliveryListener } from '$lib/jkai/workflow-deliveries';
if (runsService('background')) registerDeliveryListener();

// …and hear the runs SR-Workflows finishes. Its `workflow.completed` reaches
// this process only as a `platform_events` row, so the listener above never
// fired for a real run; the tail reads those rows and hands them to the same
// once-only delivery. One process: the same service as the listener.
import { startWorkflowCompletionTail, stopWorkflowCompletionTail } from '$lib/jkai/workflow-completion-tail';
if (runsService('background')) startWorkflowCompletionTail();

// Event monitors ("tell me when <event> happens"): one process listens, the
// same one as the tail above. The monitors tool module used to start this at
// import, so every role (and every test) subscribed and one event could
// notify more than once.
import { startEventMonitors } from '$lib/monitors/event-monitors.server';
if (runsService('events')) startEventMonitors();

// Hear the other process's trail writes (http <-> worker), so presence reads
// drop their caches as promptly as they do for this process's own writes.
import { startPeerSignals } from '$lib/home/presence/peer-signals.server';
if (!building && runsService('peers')) startPeerSignals();

// Sign-in gating (owners env + guest allow-list) lives in $lib/server/access.

// Auth.js handler.
//
// The config is a FUNCTION of the request so the `signIn` callback can read the
// invite cookie: /welcome/<code> puts a one-time code in `sr_invite` before the
// Google redirect, and the OAuth callback request carries it back (SameSite=Lax
// rides a top-level GET). Everything else about the config is unchanged.
const { handle: authHandle } = SvelteKitAuth(async (event) => ({
  providers: [
    Google({
      clientId: env.GOOGLE_CLIENT_ID!,
      clientSecret: env.GOOGLE_CLIENT_SECRET!,
    }),
  ],
  secret: env.AUTH_SECRET,
  trustHost: true,
  cookies: {
    sessionToken: {
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: import.meta.env.PROD,
      },
    },
    callbackUrl: {
      options: {
        sameSite: 'lax',
        path: '/',
        secure: import.meta.env.PROD,
      },
    },
    csrfToken: {
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: import.meta.env.PROD,
        // csrfToken must NOT carry a domain attribute — must stay host-locked.
      },
    },
  },
  callbacks: {
    async signIn({ user, profile }) {
      const email = (user?.email || (profile as any)?.email || '').toLowerCase();
      // Owners (AUTH_ALLOWED_EMAILS) OR guests (allowed_user table) may sign in,
      // exactly as before; failing that, a live invite in the cookie admits
      // them once and puts them on the allow-list ($lib/server/invites).
      const outcome = await signInWithInvite(email, event.cookies.get(INVITE_COOKIE));
      const how = outcome.allow ? `allowed (${outcome.via})` : `denied (${outcome.reason})`;
      console.log(`[auth] Sign-in attempt: ${email} → ${how}`);
      if (outcome.allow) return true;
      // Registering from the iPhone app (/welcome/app set a nonce cookie):
      // anyone whose address Google has VERIFIED may sign in, for
      // /welcome/app/finish to learn who they are. The session is marked
      // (jwt below) and reads as signed out everywhere but finish, for ten
      // minutes; finish records the request and deletes it.
      if (email && isRegisterNonce(event.cookies.get(REGISTER_COOKIE)) && (profile as any)?.email_verified === true) {
        console.log(`[auth] Sign-in for app registration: ${email}`);
        return true;
      }
      return false;
    },
    async jwt({ token, account, user }) {
      // At sign-in only (`account` is present then). A sign-in made while
      // /welcome/app's nonce is set carries that nonce, so finish can tell
      // THIS sign-in from a session the browser already had.
      if (account) {
        const nonce = event.cookies.get(REGISTER_COOKIE);
        if (isRegisterNonce(nonce)) {
          const email = (user?.email ?? '').toLowerCase();
          token.registerNonce = nonce;
          token.registerUntil = Date.now() + REGISTER_COOKIE_MAX_AGE_S * 1000;
          token.registrant = !(await isEmailAllowedToSignIn(email));
        }
        return token;
      }
      // Every later read of the session: a guest removed from the allow-list
      // loses it (null clears the cookie) within GUEST_RECHECK_MS. Owners are
      // answered from env with no database read. A registration session is
      // left alone — it is already nobody's session outside finish (see
      // `session` below), and its holder is by definition not on the list.
      if (!token.registrant && !(await sessionStillAllowed(token.email))) {
        console.log(`[auth] Session ended: ${token.email} is no longer allowed`);
        return null;
      }
      return token;
    },
    async session({ session, token }) {
      const t = token as { registerNonce?: string; registerUntil?: number; registrant?: boolean };
      const live = typeof t.registerUntil === 'number' && Date.now() < t.registerUntil;
      if (t.registrant && (!live || event.url.pathname !== REGISTER_FINISH_PATH)) {
        // A stranger's registration session is nobody's session anywhere
        // else: no page or API, here or behind the gateway, sees a user.
        return { expires: session.expires } as typeof session;
      }
      if (live && event.url.pathname === REGISTER_FINISH_PATH) {
        (session as typeof session & { registerNonce?: string }).registerNonce = t.registerNonce;
      }
      return session;
    },
  },
  pages: {
    signIn: '/login',
    error: '/auth-error',
  },
}));

// JKAImaps (maps.strangeramblings.com) was retired in favour of the /health hub, which
// does the same job with a server behind it — routes and recordings live in
// Postgres instead of one phone's IndexedDB. The hostname now points at this
// app, so every request arriving under it is a stale bookmark: send it to the
// nearest equivalent rather than dumping everything on one landing page.
//
// This runs before the auth gate on purpose. /health/activities is owner-only, so a
// redirect emitted after the gate would send visitors to /login?callbackUrl=…
// instead of telling them where the thing went.
const RETIRED_MAPS_HOST = 'maps.strangeramblings.com';

function retiredMapsTarget(pathname: string): string {
  const path = pathname.replace(/\/+$/, '').toLowerCase();
  if (path === '/create' || path === '/discover') return '/health/plan';
  if (path === '/record' || path.endsWith('/record')) return '/health/record';
  if (path.startsWith('/route')) return '/health/routes';
  if (path.startsWith('/history')) return '/health/activities';
  return '/health/activities';
}

/**
 * /trails moved under /health (2026-08).
 *
 * The body and the ground it covers were two dashboards asking the same
 * question, so they became one hub. Old URLs are in the installed PWA, in saved
 * links and in the retired-maps redirect above, so they 308 rather than 404.
 *
 * `/trails/dashboard` has no successor of its own — the physiology it showed is
 * the signed-in view of /health itself.
 *
 * Kept as a pure function and mirrored by trails-redirect.test.ts, which cannot
 * import this module without pulling in Auth.js and the whole workflow engine.
 */
export function trailsRedirectTarget(pathname: string): string | null {
  if (pathname !== '/trails' && !pathname.startsWith('/trails/')) return null;
  const rest = pathname.slice('/trails'.length).replace(/^\//, '').replace(/\/+$/, '');
  if (!rest) return '/health/activities';
  const [head, ...tail] = rest.split('/');
  if (head === 'dashboard') return '/health';
  if (head === 'segments' || head === 'plan' || head === 'routes' || head === 'record') {
    return ['/health', head, ...tail].join('/');
  }
  // Anything else is an activity id.
  return ['/health/activities', head, ...tail].join('/');
}

// Route protection
const protectionHandle: Handle = async ({ event, resolve }) => {
  const { pathname } = event.url;

  // Browser state-changing requests must be same-origin. Requests made by
  // service clients generally carry no Origin/Sec-Fetch-Site and authenticate
  // with their own bearer/HMAC secret.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(event.request.method)) {
    const origin = event.request.headers.get('origin');
    const fetchSite = event.request.headers.get('sec-fetch-site');
    if ((origin && origin !== event.url.origin) || fetchSite === 'cross-site') {
      return new Response(JSON.stringify({ error: 'Cross-origin request blocked' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  }

  // This read-only authority validates view-as itself; POST does not mutate data.
  if (pathname === '/api/internal/session' && event.request.method === 'POST') return resolve(event);

  // SR-Spend reading the owner's bank through Main ($lib/server/spend-auth),
  // asking for cheaper deals on its regular payments, looking payees up, and reading the inbox and PayPal. POST only; each
  // handler checks SPEND_READ_TOKEN and refuses any request that came through
  // Cloudflare, so the lane exists on loopback alone. Exact paths, not a tree.
  if ((pathname === '/api/internal/spend' || pathname === '/api/internal/spend/deals' || pathname === '/api/internal/spend/lookup' || pathname === '/api/internal/spend/mail' || pathname === '/api/internal/spend/paypal') && event.request.method === 'POST') return resolve(event);

  // View as ($lib/server/view-as): the owner sees the site as one person on the
  // allow-list. Before every gate below — the dev LAN bypass included — so the
  // public pages, the owner gates and the member gate all answer for that
  // person. Honoured only for the owner's own session with a cookie signed for
  // it; read-only; never applied to the exit endpoint.
  const viewAsCookie = event.cookies.get(VIEW_AS_COOKIE);
  if (viewAsCookie && pathname !== VIEW_AS_PATH) {
    const owner = (await event.locals.auth())?.user?.email ?? '';
    const signed = isOwnerEmail(owner) ? verifyViewAs(env.AUTH_SECRET ?? '', owner, viewAsCookie) : null;
    const target = signed ? await viewerForEmail(signed.email) : null;
    if (signed && target && target.kind !== 'owner' && target.kind !== 'anonymous') {
      actAs(event.locals, target, signed.expiresAt);
      if (!['GET', 'HEAD', 'OPTIONS'].includes(event.request.method)) {
        return new Response(JSON.stringify({ error: VIEW_AS_WRITE_REFUSED }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    } else {
      // Expired, forged, or the person was removed: drop it.
      event.cookies.delete(VIEW_AS_COOKIE, { path: '/' });
    }
  }

  if (requestHost(event) === RETIRED_MAPS_HOST) {
    throw redirect(301, `https://strangeramblings.com${retiredMapsTarget(pathname)}`);
  }

  // JKAI's small ambient/configuration pages were folded into the two places
  // they conceptually belong: background intelligence lives in Daydreams,
  // while prompts have their own page in SR-Jkai-Core. Keep exact redirects for
  // old bookmarks and notification payloads, but only the destination pages
  // are presented as features. Existing query parameters are retained unless
  // they would override the destination tab.
  const retiredJkaiPage = new Map<string, string>([
    ['/jkai/briefing', '/jkai/daydreams/briefing'],
    ['/jkai/monitors', '/jkai/daydreams/watches'],
    ['/jkai/improvement', '/jkai/develop/improvement'],
    ['/jkai/doctor', '/jkai/develop/doctor'],
    ['/jkai/research', '/research'],
    // The household moved to its own top-level section, /home (2026-09-25).
    ['/jkai/voice', '/home/voice'],
    ['/jkai/daydreams/family', '/home/people'],
  ]).get(pathname);
  if (retiredJkaiPage) {
    const destination = new URL(retiredJkaiPage, event.url.origin);
    for (const [key, value] of event.url.searchParams) {
      if (key !== 'tab') destination.searchParams.append(key, value);
    }
    throw redirect(308, destination.pathname + destination.search);
  }

  // /trails folded into /health. Before the auth gate on purpose — /trails is no
  // longer a route at all, so falling through would 302 a stale bookmark to
  // /login with a callbackUrl that leads nowhere.
  {
    const target = trailsRedirectTarget(pathname);
    if (target) throw redirect(308, target + event.url.search);
  }

  // Admin consolidation (2026-07): the /admin route tree was reorganised into
  // six sections. 308-redirect the old flat URLs to their new homes (preserving
  // any sub-path + query so ?token= and /blog/[id] survive). Only page routes
  // are in the map — /api/admin/* endpoints did not move and never match here.
  {
    const target = resolveAdminRedirect(pathname);
    if (target) {
      const search = event.url.search; // '' or '?...'
      const suffix = target.includes('?')
        ? search
          ? '&' + search.slice(1)
          : ''
        : search;
      throw redirect(308, target + suffix);
    }
  }

  // Development-only local-network bypass. Production builds never honour an
  // environment toggle: a reverse tunnel makes internet clients appear to be
  // loopback, so address classification cannot safely authorise production.
  if (import.meta.env.DEV && !event.locals.viewingAs) {
    // This machine plus the owner's own devices named in AUTH_BYPASS_ALLOW —
    // not every private address. "Private" took in every other server on the
    // LAN and tailnet, and a server that can reach the dev box is not the
    // owner. The address helpers handle the `::ffff:127.0.0.1` spelling a
    // dual-stack listener reports; see $lib/server/client-address.
    if (isDevBypassAddress(clientAddressOf(event), env.AUTH_BYPASS_ALLOW)) {
      // Development identity is explicit; production never enters this branch.
      event.locals.auth = async () => ({ user: { email: env.AUTH_ALLOWED_EMAILS?.split(',')[0]?.trim() }, expires: new Date(Date.now()+60_000).toISOString() });
      event.locals.viewer = undefined;
      return resolve(event);
    }
  }

  // The handler validates a dedicated, audience-bound credential itself.

  if (isPublicPath(pathname)) {
    return resolve(event);
  }

  // Main's owner-only OpenID provider ($lib/server/oidc/provider): Immich signs
  // the owner in with this site's session. These four authenticate themselves
  // (discovery and keys are public metadata; token checks the client secret,
  // the sealed code and the PKCE verifier; userinfo checks its bearer) and all
  // 404 while the provider is unconfigured. EXACT paths. /oauth/authorize is
  // deliberately NOT here: it needs the session and the owner gate below.
  if (
    pathname === '/.well-known/openid-configuration' ||
    pathname === '/oauth/jwks' ||
    pathname === '/oauth/token' ||
    pathname === '/oauth/userinfo'
  ) {
    return resolve(event);
  }

  // A research share link's holder reading the one run it opens: GET of
  // /api/deepdive/<id>/{data,stream,clusters,report} only, and only with that
  // run's share cookie (set by the public /deepdive/share/<token> page). The
  // route checks the cookie's token against the run's live link by hash
  // (requireResearchRead), so this lets nothing through on its own: no other
  // method, route or run.
  if (shareReadRequest(event.request.method, pathname, event.request.headers.get('cookie'))) {
    return resolve(event);
  }

  // The Umami dashboard's gate ($lib/server/analytics-gate), reached only
  // through Caddy on analytics.strangeramblings.com. `enter` redeems a
  // single-use 60 s HMAC ticket minted by the owner-only /analytics; `check`
  // verifies the host-only pass cookie and answers yes or no. EXACT paths.
  if (pathname === '/api/analytics-gate/enter' || pathname === '/api/analytics-gate/check') {
    if (event.request.method === 'GET') return resolve(event);
  }

  // /api/scraper/script is service-to-service when called on homeserv (the
  // host that owns the scrape scripts) and user-authenticated when called on
  // the VPS (the panel proxies through). Whitelist on homeserv only — its
  // POST handler still enforces SCRAPER_SERVICE_TOKEN.
  if (pathname.startsWith('/api/scraper/script')) {
    const { hostname } = await import('os');
    if (hostname() === 'homeserv' || process.env.SCRAPER_ALLOW_NON_HOMESERV) {
      return resolve(event);
    }
  }

  // Public API routes — read-only, used by public pages (plus the write-only
  // heartbeat-renderer telemetry beacon, which stores nothing). The list lives
  // in $lib/server/public-api-paths so the security panel can display exactly
  // what this gate enforces, rather than a second copy that drifts from it.
  if (isPublicApiPath(pathname)) {
    return resolve(event);
  }

  // /api/mcp* are service-to-service: the routing proxy and the local
  // dispatcher both authenticate via `Authorization: Bearer
  // SERVICE_BRIDGE_SECRET` inside the handlers themselves. They must
  // bypass the Auth.js gate so a tool call from an MCP client can land.
  if (pathname === '/api/mcp' || pathname.startsWith('/api/mcp/')) {
    return resolve(event);
  }

  // /api/jkai/tools/{manifest,invoke} are service-to-service: the autonomous
  // builder's pi extension fetches its tool manifest and invokes site tools
  // from inside the build sandbox, with no user session. Both handlers
  // self-authenticate via `Authorization: Bearer <JKAI_BRIDGE_TOKEN>` — an
  // HMAC over the build id, verified in `$lib/jkai/tool-bridge` — so they must
  // bypass the Auth.js gate (mirrors /api/mcp above).
  //
  // Without this the gate 401s the bridge before the handler ever runs, and
  // because `verifyBridgeToken` swallows its own errors the failure surfaces as
  // "invalid token" rather than "blocked". That is why every production build
  // ran with ZERO site tools while the same code worked on homeserv, where
  // AUTH_BYPASS=1 hid it (found 2026-08-08 debugging builds #125/#126).
  //
  // Named exactly, NOT by prefix: the sibling `/api/jkai/tools/promote` has no
  // auth of its own and must keep falling through to the owner gate, or
  // promoting an ephemeral tool into the permanent registry becomes anonymous.
  //
  // `/api/jkai/studio/image` is the same arrangement: scripts/studio-image.mjs
  // runs inside the build, holds the same per-build bridge token, and its
  // handler verifies it the same way before spending any model budget.
  if (
    pathname === '/api/jkai/tools/manifest' ||
    pathname === '/api/jkai/tools/invoke' ||
    pathname === '/api/jkai/studio/image' ||
    pathname === '/api/jkai/studio/research'
  ) {
    return resolve(event);
  }

  // /api/daydream/backfill POST is service-to-service: it pulls a month of
  // Home Assistant history into the daydream trail and is triggered from a
  // script, which has no user session. It self-authenticates via
  // `Authorization: Bearer DAYDREAM_MAINTENANCE_SECRET` and ALSO accepts an
  // owner session, so the button on /jkai/daydreams keeps working.
  //
  // Matched EXACTLY and POST-only, following the claude-changelog bypass above:
  // a prefix here would hand the exemption to every future `/api/daydream/*`
  // route, and `/api/daydream/thoughts` reads the owner's movements.
  if (pathname === '/api/daydream/backfill' && event.request.method === 'POST') {
    return resolve(event);
  }

  // /api/claude-changelog/ingest POST is service-to-service: the homeserv cron
  // scanner (scripts/claude-changelog/ingest.mjs) POSTs parsed transcripts and has
  // no user session. It self-authenticates via `Authorization: Bearer
  // CLAUDE_CHANGELOG_SECRET`, so the POST bypasses the Auth.js gate (mirrors
  // /api/policy-engine above). GET (debug summary) is deliberately NOT bypassed —
  // it falls through to the owner gate below (spec Decision Log #6: reads stay
  // owner-only).
  //
  // Matched EXACTLY, not by prefix — the same rule the tools/studio bypasses
  // above already follow. A prefix here silently hands the exemption to every
  // future `/api/claude-changelog/*` route somebody adds, which is how an
  // endpoint ends up unauthenticated without anyone choosing that. Today only
  // `/ingest` has a POST handler; the exemption should name it and no more.
  if (pathname === '/api/claude-changelog/ingest' && event.request.method === 'POST') {
    return resolve(event);
  }

  // /api/site-queue POST: the ideas he accepted, read and moved along by
  // scripts/site-queue.mjs where Claude Code runs. Same bearer as the ingest
  // above, checked in the handler, fails closed. Exact path, for the same reason.
  if (pathname === '/api/site-queue' && event.request.method === 'POST') {
    return resolve(event);
  }

  // /api/jkai/codegraph/{ingest,query} POST are service-to-service: the
  // homeserv backfill posts extracted graph units, and a running build reaches
  // the graph through `scripts/codegraph-query.mjs` over bash — bash being the
  // only transport pi has never stripped (all 5,214 recorded build actions are
  // pi built-ins; the site-tool bridge has never once been called). Both
  // self-authenticate with `Authorization: Bearer CLAUDE_CHANGELOG_SECRET` and
  // fail CLOSED when it is unset in production; /query additionally accepts an
  // owner session for chat and the UI.
  //
  // Exact pathnames, never a prefix — see the note above.
  if (
    (pathname === '/api/jkai/codegraph/ingest' || pathname === '/api/jkai/codegraph/query') &&
    event.request.method === 'POST'
  ) {
    return resolve(event);
  }

  // /api/releases/{ingest,summarise} POST are service-to-service: the deploy
  // records itself from the GitHub Actions runner and
  // scripts/release-log/ingest.mjs drives the backfill from homeserv — neither
  // has a user session. Both handlers self-authenticate via `Authorization:
  // Bearer RELEASE_LOG_SECRET` (mirrors /api/claude-changelog above);
  // /summarise additionally accepts an owner session and refuses to run
  // unauthenticated. GET is deliberately NOT bypassed — it falls through to
  // the owner gate below. Exact paths, not the /api/releases/ prefix, for the
  // reason given at /api/claude-changelog/ingest.
  if (
    (pathname === '/api/releases/ingest' || pathname === '/api/releases/summarise') &&
    event.request.method === 'POST'
  ) {
    return resolve(event);
  }

  // /api/workflows/webhook/[id] is the INBOUND webhook trigger — external
  // services POST here with no user session (that is the entire point of a
  // webhook). The route requires a timestamped per-workflow HMAC signature,
  // rejects replay, and only fires workflows whose trigger type is 'webhook'.
  // Public client and global rate limits are applied before database work. Without this bypass the
  // owner-gate below 401s every external caller and webhooks are dead code.
  if (/^\/api\/workflows\/webhook\/[^/]+$/.test(pathname) && event.request.method === 'POST') {
    return resolve(event);
  }

  // /api/whatsapp/inbound is service-to-service: in delegated (production) mode
  // The WhatsApp worker relays owner messages here to run the approval-reply /
  // whatsapp-trigger intercepts, with no user session. The handler
  // self-authenticates via `Authorization: Bearer WHATSAPP_INBOUND_SECRET` (and
  // is disabled 503 if the secret is unset), so it bypasses the Auth.js gate
  // (mirrors /api/policy-engine above).
  if (pathname === '/api/whatsapp/inbound' && event.request.method === 'POST') {
    return resolve(event);
  }

  // The workflow-engine probe is consumed by the systemd watchdog timer (curl
  // from 127.0.0.1) — no user session, no service token. Restrict to requests
  // made ON the box to prevent it being scraped externally for run counts —
  // `isLocalRequest`, not bare loopback, because the tunnel delivers every
  // internet request from loopback too. Both paths are listed
  // while the watchdog unit is repointed off the /api/health prefix, which the
  // health application is due to take over.
  if (
    pathname === '/api/platform/workflow-engine' ||
    pathname === '/api/health/workflow-engine'
  ) {
    if (isLocalRequest(event.request, clientAddressOf(event))) {
      return resolve(event);
    }
  }

  // Maintenance endpoints (research re-index / source backfill) are driven by a
  // one-off run from the box (VPS loopback) carrying a shared secret, with no
  // user session — so they can't pass the owner-gate below. Let a valid
  // secret + loopback through here; the endpoint re-checks the secret
  // (defence-in-depth). An owner browser (no secret) falls through to the normal
  // owner-gate and still works.
  // /api/trails/segments is POST-ONLY here, unlike the others: the same path
  // answers GET with segment geometry, and a GPS trace starts at the front
  // door. A rebuild is an idempotent recompute of data already stored; handing
  // out where it happened is not.
  if (
    pathname === '/api/deepdive/index-sources' ||
    pathname === '/api/deepdive/reindex-facts' ||
    (pathname === '/api/trails/segments' && event.request.method === 'POST')
  ) {
    if (isLocalRequest(event.request, clientAddressOf(event)) && hasMaintenanceSecret(event.request)) {
      return resolve(event);
    }
  }

  // Studio builds can be started by a service credential as well as an owner
  // session — see $lib/server/studio-auth for why this one action is safe to
  // open and why it is not loopback-gated. Scoped to exactly this path and to
  // POST; everything else stays session-only. The route re-checks the token
  // itself (defence in depth), and the RATE_LIMITS entry below does not apply
  // to a tokened call, so the route enforces its own ceiling.
  if (pathname === '/api/jkai/studio' && event.request.method === 'POST' && hasStudioServiceToken(event.request)) {
    return resolve(event);
  }

  // The tool-invoke lane: Main serving its catalogue to a chat process that
  // does not live inside it. Service-to-service by construction — SR-JKAI has
  // no user session to present, and its gateway deliberately refuses a
  // client-supplied identity — so it self-authenticates on a bearer credential
  // (see $lib/server/invoke-auth for the two lanes and why the destructive one
  // is shut by default). Scoped to exactly this path and to POST; the route
  // re-checks the credential itself, defence in depth, and an unrecognised one
  // falls through to the owner gate below and 401s there.
  // The intel lane: the two calls chat makes to intel on the SERVER, which
  // are cross-process now that chat lives in SR-Jkai-Core. Same credential as the tool lane —
  // it identifies SR-JKAI as the caller, and what it may DO is the tool lane's
  // question, not this one. Each route also accepts an owner session and
  // re-checks for itself, so this bypass only ever widens the tokened path.
  if (
    ((pathname === '/api/jkai/intel/chat-context' && event.request.method === 'POST') ||
      (pathname === '/api/jkai/intel/extract-thread' && event.request.method === 'POST')) &&
    hasJkaiServiceToken(event.request)
  ) {
    event.locals.serviceAreas = ['jkai.intel'];
    return resolve(event);
  }

  // Named one path and verb at a time, like the bridge above it: neither is a
  // tree, so nothing new under /api/platform/tools is reachable by existing.
  if (
    ((pathname === '/api/platform/tools/invoke' && event.request.method === 'POST') ||
      (pathname === '/api/platform/tools/catalogue' && event.request.method === 'GET') ||
      (pathname === '/api/platform/daydream/briefing' && event.request.method === 'GET') ||
      (pathname === '/api/platform/briefing/context' && event.request.method === 'GET') ||
      (pathname === '/api/platform/jkai/today' && event.request.method === 'GET') ||
      (pathname === '/api/platform/backlog/intake' && event.request.method === 'POST')) &&
    invokeLaneFor(event.request) !== 'none'
  ) {
    return resolve(event);
  }
  // The commission credential reaches exactly one path and verb, and the route
  // then opens only the commission lane with it (`presentsCommissionToken`).
  if (pathname === '/api/platform/tools/invoke' && event.request.method === 'POST' && presentsCommissionToken(event.request)) {
    return resolve(event);
  }

  // The model-plumbing lane: an extracted application (Drive, Health, Policy
  // Engine, DfE Data Strategy, Data Standard Designer) reading its model
  // configuration and sending LLM usage into the cost ledger. One credential
  // per application (/server/model-service-auth), re-checked in each
  // handler. Named one path and verb at a time, like the tool lane above.
  if (
    ((pathname === '/api/platform/models/config' && event.request.method === 'GET') ||
      (pathname === '/api/platform/models/usage' && event.request.method === 'POST')) &&
    modelServiceAppFor(event.request) !== null
  ) {
    return resolve(event);
  }

  // The native lane: the iPhone companion reading chat and the news desk.
  //
  // This one IS a tree, which every bypass above it deliberately is not, so it
  // owes an explanation. The lanes above guard endpoints that already existed
  // for a browser and were later opened to one extra caller — naming each path
  // is what stops the next file added beside them inheriting the opening.
  // `/api/native` has no browser caller and never will: the whole subtree exists
  // only for this credential, so "everything under here" is the accurate rule
  // rather than a widening of somebody else's.
  //
  // What makes it safe is not the tree, it is `withDevice` in
  // `$lib/server/native-handler`: every handler under here resolves the identity
  // itself and 401s without one, so this bypass grants reachability and nothing
  // else. A new file that forgets is not a hole that opens quietly — it has no
  // session and no identity, so it cannot read anything. `withDevice` is
  // owner-only; the few routes a MEMBER's phone may reach opt in one at a time
  // through `withNativeAccess`, which checks the member's grant itself.
  //
  // `/api/native/pair` is the deliberate exception and gates itself: it is the
  // one path that must answer a caller holding no device token yet, because
  // exchanging the one-time code is how a caller gets one.
  if (pathname.startsWith('/api/native/')) {
    // /api/native/pair gates itself and has its own per-address ceiling; every
    // other path here is behind a device token and gets the same per-caller
    // limits a browser session would. Keyed on ANY live device (`pairedDevice`),
    // since a member's phone finds no bucket under the owner-only `nativeDevice`.
    if (pathname !== '/api/native/pair') {
      const device = await pairedDevice(event.request);
      const capped = device ? rateLimited(pathname, event.request.method, `device:${device.id}`) : null;
      if (capped) return capped;
    }
    return resolve(event);
  }

  // The same credential, on the three orchestrator paths a turn actually needs:
  // POST to start one, GET to stream or poll it, DELETE to cancel.
  //
  // Named one path and verb at a time, like the bridges above — this is NOT a
  // tree, so nothing new under /api/workflows/orchestrator becomes reachable by
  // existing. The phone calls these directly rather than through a proxy under
  // /api/native because `handleWithLoop` is 590 lines of the busiest endpoint on
  // the site and reads nothing from the session: it is driven entirely by its
  // body. Lifting it into $lib to wrap it would be a refactor of chat itself,
  // carried out in a change about an iPhone app, for no behavioural gain.
  //
  // The credential is checked here rather than in the route because these
  // handlers are shared with the browser and must keep answering a session
  // exactly as they do today.
  if (
    (pathname === '/api/workflows/orchestrator/chat' ||
      pathname === '/api/workflows/orchestrator/chat/stream') &&
    ['GET', 'POST', 'DELETE', 'PATCH'].includes(event.request.method)
  ) {
    const device = await nativeDevice(event.request);
    const viewAs = device ? await nativeViewAs(event.request, device) : ({ kind: 'none' } as const);
    if (device && viewAs.kind === 'none') {
      actAsDeviceOwner(event.locals, device);
      // The 10/min orchestrator cap lives INSIDE the owner-gate block below, and
      // this lane returns before reaching it — so without this a paired phone
      // could start chat turns without limit. Every turn is a paid model call
      // and the app retries on failure, so an unbounded lane is a cost hole, not
      // just a load one. Keyed on the DEVICE, so one phone stuck in a retry loop
      // cannot spend the browser's allowance too.
      const capped = rateLimited(pathname, event.request.method, `device:${device.id}`);
      if (capped) return capped;
      return resolve(event);
    }

    // A member phone establishes its own identity and current grants.
    // The request is made to look like the member
    // signed in (`actAsDeviceMember` sets `locals.viewer` and `locals.auth`) and
    // falls through to the ordinary `/api` gate below — `memberMayReach`, the
    // per-user limit — and then the handler's own member path: `chatAccess`,
    // the restricted tool policy, the daily turn cap, `requireOwnJob`.
    //
    // A member device without chat is refused here rather than falling through
    // as a request with no session, so the phone gets a 403 it can explain
    // instead of a 401 that reads as "pair again".
    //
    // The owner's phone viewing the app as a member (Settings → View as) takes
    // this same lane AS that member — never the owner's sessionless one — and
    // `nativeViewAs` has already refused anything but a read.
    if (viewAs.kind === 'refused') {
      return new Response(JSON.stringify({ error: viewAs.error }), {
        status: viewAs.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const held = await memberDevice(event.request) ?? (viewAs.kind === 'as' ? viewAs.member : null);
    if (held) {
      if (!satisfies(held.grants, 'jkai.chat:self')) {
        return new Response(JSON.stringify({ error: 'Forbidden' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      // Keyed on the device as well as (below) on the member's email, so a
      // phone stuck in a retry loop spends its own allowance first.
      const capped = rateLimited(pathname, event.request.method, `device:${held.identity.id}`);
      if (capped) return capped;
      actAsDeviceMember(event.locals, held);
    }
  }

  // API routes return 401
  if (pathname.startsWith('/api/')) {
    const session = await event.locals.auth();
    if (!session?.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Authed APIs are owner-only by default. A guest on the login allow-list has
    // a valid session but may only reach the guest-allowed surface (none, by
    // default). The genuinely public / service-to-service APIs (vitals, agent,
    // jkai proxy, space-lander, scraper, mcp, policy-engine, …)
    // already returned earlier via isPublicPath and the explicit bypasses above,
    // so they never reach here. This subsumes the old /api/admin/* gate. Before
    // guests existed a session implied owner; introducing guests broke that
    // equivalence for every authed API, so gate them all here. (The homeserv LAN
    // bypass returns earlier still, so local access on the box is unaffected.)
    if (
      !isOwnerEmail(session.user.email) &&
      !isGuestAllowedPath(pathname) &&
      !(await memberMayReach(event))
    ) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Rate-limit expensive endpoints per authenticated user. Same helper the
    // device lanes use, so the ceilings cannot drift between the two.
    const userKey = (session.user as any).email || (session.user as any).id || 'anon';
    const capped = rateLimited(pathname, event.request.method, userKey);
    if (capped) return capped;

    return resolve(event);
  }

  // Public page routes — no auth required.
  //
  // /health is EXACT, and that is the whole point. The health hub now owns the
  // ground data too: /health/activities, /health/segments, /health/plan,
  // /health/routes and /health/record all carry GPS traces, and a GPS trace
  // starts at the front door. Under the old prefix rule every one of those
  // became anonymous the moment its directory existed — with no allowlist edit
  // to review and, because scripts/check-public-routes.mjs could not see this
  // array, a green gate. Written as explicit literals so that gate DOES see
  // them; they are classified in HOOK_EXACT_BYPASSES / HOOK_BYPASSES there.
  //
  // The page itself decides what an anonymous visitor gets: /health builds two
  // disjoint payloads and never sends the owner one to a browser without a
  // session (see its +page.server.ts).
  //
  // /tools stays a PREFIX — static/tools/* is a genuine tree.
  if (pathname === '/health') return resolve(event);
  if (pathname === '/tools' || pathname.startsWith('/tools/')) return resolve(event);

  // Page routes redirect to sign-in
  const session = await event.locals.auth();
  if (!session?.user) {
    const callbackUrl = encodeURIComponent(pathname + event.url.search);
    throw redirect(302, `/login?callbackUrl=${callbackUrl}`);
  }

  // Signing in to another app with this site ($lib/server/oidc/provider): a
  // SIGNED-IN non-owner reaches the handler so it can say "only the owner"
  // with a 403, rather than being bounced to `/` with no explanation. Session
  // already required above; the handler gives a code to an owner only.
  if (pathname === '/oauth/authorize') return resolve(event);

  // Authed pages are owner-only by default. A guest on the login allow-list can
  // sign in but only reach public pages plus any guest-allowed prefix
  // (isGuestAllowedPath — empty by default). /jkai, /admin, /live, /deepdive, the
  // canvas, etc. are all owner-only. The homeserv LAN bypass above returns
  // earlier, so local access on the box is unaffected.
  if (
    !isOwnerEmail(session.user.email) &&
    !isGuestAllowedPath(pathname) &&
    !(await memberMayReach(event))
  ) {
    throw redirect(303, '/');
  }

  return resolve(event);
};

/**
 * A member (a signed-in non-owner holding permissions — $lib/server/grants)
 * may reach exactly the routes and verbs the catalogue opens to a permission
 * they hold ($lib/access/catalogue), and nothing else. The route is checked
 * first, so a request for anything the catalogue does not name costs no
 * database read. What the member then SEES is their area's scope seam, not
 * this gate's.
 */
async function memberMayReach(event: Parameters<Handle>[0]['event']): Promise<boolean> {
  const required = requiredFor(event.route.id, event.request.method);
  if (!required) return false;
  try {
    return viewerHolds(await viewerOf(event), required);
  } catch (err) {
    // Fail closed: a member lookup that cannot reach the database refuses the
    // request, it does not wave it through.
    console.error('[auth] member lookup failed:', err);
    return false;
  }
}

const securityHeadersHandle: Handle = async ({ event, resolve }) => {
  let response: Response;
  try {
    response = await resolve(event);
  } catch (cause) {
    // SvelteKit normally materialises redirects after hooks have unwound,
    // which means early auth redirects miss the header layer. Materialise them
    // here so the same policy applies to every response.
    if (!isRedirect(cause)) throw cause;
    response = new Response(null, {
      status: cause.status,
      headers: { Location: cause.location },
    });
  }
  response.headers.set('X-Content-Type-Options', 'nosniff');
  if (defaultsToNoStore(event.url.pathname, response.headers)) {
    response.headers.set('Cache-Control', 'private, no-store');
  }
  if (event.url.pathname.startsWith('/api/native/') || event.url.pathname === '/api/internal/session' || event.url.pathname.startsWith('/api/internal/spend')) {
    response.headers.set('Cache-Control', 'private, no-store');
  }
  // Framing policy: pages default to SAMEORIGIN (cross-origin embedding stays
  // blocked) because sr. decks legitimately frames site pages as slides — the
  // deck iframe block and the editor's site-media browser both need it. The
  // sensitive surfaces (admin, auth, APIs) keep hard DENY, except the two
  // long-standing same-origin API carve-outs: the jkai build proxy and /drive
  // file downloads (PDF viewer).
  //
  // A refusal is DENY *and* `frame-ancestors 'none'`: the page CSP's
  // `frame-ancestors 'self'` overrides X-Frame-Options in every current
  // browser, so DENY alone was never enforced (see $lib/server/frame-policy).
  // The one opening is an admin page in the design studio's preview: owner,
  // studio frame ticket, same-origin iframe load.
  // Owner and ticket were checked BEFORE the response was built
  // (studioFrameHandle): the session cannot be asked now, because Auth.js
  // re-sets its cookie and SvelteKit refuses that after the response exists.
  const frame = frameDecisionFor(event);
  response.headers.set('X-Frame-Options', frame.xFrameOptions);
  if (frame.frameAncestors) {
    for (const name of ['Content-Security-Policy', 'Content-Security-Policy-Report-Only']) {
      const csp = response.headers.get(name);
      if (csp) response.headers.set(name, withFrameAncestors(csp, frame.frameAncestors));
    }
    if (!response.headers.has('Content-Security-Policy')) {
      response.headers.set('Content-Security-Policy', `frame-ancestors ${frame.frameAncestors}`);
    }
  }
  response.headers.set('Referrer-Policy', frame.noReferrer ? 'no-referrer' : 'strict-origin-when-cross-origin');
  // The phone's API is never cached — except the Drive previews, whose
  // private, ETag-keyed headers are what let the app keep a tile instead of
  // fetching it again (SR-Drive sets them; the relay refuses anything public).
  const keepsPreviewCache = keepsOwnNativeCache(event.route.id, response.status, response.headers.get('Cache-Control'));
  if (event.url.pathname.startsWith('/api/native/') && !keepsPreviewCache) response.headers.set('Cache-Control', 'private, no-store');
  // Defence-in-depth for share links: any /projects/* response opened with a
  // share token (?t=) must never be edge-cached, indexed, or leak the token
  // onward via Referer — even if a route handler forgets. (Per-route guards
  // already set no-store/noindex for shared/private views; this is the backstop,
  // and no-referrer additionally stops the live token in the URL reaching any
  // same-origin sub-resource via the Referer header.)
  if (event.url.pathname.startsWith('/projects/') && event.url.searchParams.has('t')) {
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.set('X-Robots-Tag', 'noindex');
    response.headers.set('Referrer-Policy', 'no-referrer');
  }
  // `microphone=(self)`, NOT `microphone=()`. An empty allowlist disables the
  // feature for every origin INCLUDING this one, and a Permissions Policy is
  // checked BEFORE the permission prompt: `getUserMedia` then rejects with
  // NotAllowedError and the browser never asks. The site setting stays on
  // "Ask" — because nothing ever asked — so it looks exactly like a user
  // denial that site settings cannot fix. That shipped in #2, before the site
  // had a microphone at all, and silently broke the notebook's voice notes
  // (#711/#712), /capture and the chat recorder. Only widen this for a feature
  // the first-party site genuinely uses: camera, payment and usb stay closed.
  // Untrusted builder output is a different document and keeps the empty
  // allowlist — see safeGeneratedResponseHeaders in $lib/server/generated-content.
  if (!response.headers.has('Permissions-Policy')) {
    response.headers.set(
      'Permissions-Policy',
      'geolocation=(self), microphone=(self), camera=(), payment=(), usb=()',
    );
  }
  // HSTS only for hosts that actually serve HTTPS. The homeserv systemd build
  // is a prod build but serves plain HTTP on the LAN / Tailscale, and a stray
  // HSTS header there poisons the browser cache for the hostname — every
  // subsequent http://homeserv... request gets force-upgraded to https://...
  // which has no listener, so the page silently breaks (no JS, no API calls).
  if (import.meta.env.PROD && event.url.hostname.endsWith('strangeramblings.com')) {
    response.headers.set(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains',
    );
  }
  return response;
};

// Header handling is outermost so auth redirects and early public/service
// responses cannot bypass it.
export const handle = sequence(securityHeadersHandle, authHandle, studioFrameHandle(() => env.AUTH_SECRET), protectionHandle);

// One lightweight retry timer per web process. Database receipts make duplicate
// workers safe; no health/location payload is logged on failure.
if (!building && process.env.COMPANION_HOUSEHOLD_TOKEN) {
  const maintain = () => void privacyMaintenance().catch(() => console.warn('[privacy] maintenance pending; retrying'));
  const timer = setInterval(maintain, 60_000);
  timer.unref();
  maintain();
}
