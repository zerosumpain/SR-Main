/**
 * Paths that get past the Auth.js gate in `hooks.server.ts`, classified.
 *
 * ONE list, deliberately. This used to live inside
 * `scripts/check-public-routes.mjs`, which was fine while the CI gate was the
 * only reader. `/admin/estate` is now a second reader, and this codebase has
 * already learned what a second copy does: `public-api-paths.ts` says it in as
 * many words, and the sensitive-data detector taught the lesson by existing in
 * three copies that drifted. So the catalogue moved here and the script reads
 * it out of this file the same way it already reads `PUBLIC_PATHS` out of
 * `src/lib/auth.ts` — by extracting the literals, with canaries that fail loudly
 * if the extraction ever silently stops working.
 *
 * This file is DATA, not enforcement. `hooks.server.ts` is what actually lets a
 * request through; these arrays describe what it does so the surface can be
 * pinned and displayed. Keeping them honest is what
 * `assertNoUnclassifiedHookPaths` in the script is for: add a path literal to
 * the hook without classifying it here and CI fails.
 *
 * Server-only by name so it can never be pulled into a browser bundle — the
 * annotated map of every way into the estate is not client material.
 */

/**
 * Hook-level bypasses: paths `hooks.server.ts` lets through BEFORE the Auth.js
 * gate, each self-authenticating in its own handler (service tokens, bridge
 * tokens, HMAC). Curated deliberately rather than scraped, because the file
 * also contains path checks that are the OPPOSITE of a bypass — notably
 * `startsWith('/api/')`, which is the rule that ENFORCES auth on every API
 * route. Scraping picked that up and declared all 300+ /api routes public,
 * which is both wrong and useless.
 *
 * These are PREFIXES: an entry opens the path and everything beneath it.
 */
export const HOOK_BYPASSES: string[] = [
  // The iPhone companion's lane. The only bypass here that is a genuine TREE
  // on purpose: nothing under /api/native has a browser caller, so the subtree
  // exists solely for this credential rather than being an opening cut into
  // somebody else's endpoints. Every handler under it resolves its own identity
  // through `withDevice` (owner only) or `withNativeAccess` (owner, or a member
  // holding that route's area), so a file added here without one answers nothing.
  '/api/native',
  '/api/scraper/script', // SCRAPER_SERVICE_TOKEN
  '/api/mcp', // bridge token (tools/list + tools/call)
  '/api/whatsapp/inbound', // POST only, WHATSAPP_INBOUND_SECRET
  '/api/platform/workflow-engine', // watchdog probe
  '/api/health/workflow-engine', // watchdog probe (historical path, being retired)
  '/api/deepdive/index-sources',
  '/api/deepdive/reindex-facts',
  '/api/trails/segments', // POST ONLY — loopback + MAINTENANCE_SECRET, re-checked in the handler.
  // GET on the same path is NOT bypassed: it answers with segment geometry, and a
  // GPS trace starts at the front door. Only the idempotent rebuild is reachable.
  // Starting a studio build. POST only, STUDIO_SERVICE_TOKEN as a Bearer,
  // constant-time compared, refused entirely when the var is unset or under 32
  // chars — see $lib/server/studio-auth. Re-checked in the handler, which also
  // applies its own 3/hour ceiling because the hook's RATE_LIMITS pass is
  // skipped for a tokened call. Deliberately NOT loopback-gated: cloudflared
  // makes every VPS request look like 127.0.0.1, so loopback proves nothing
  // here. The action is reversible and cannot publish.
  '/api/jkai/studio', // POST only, STUDIO_SERVICE_TOKEN
  // The tool-invoke lane: Main serving its catalogue to a chat process outside
  // it. POST only, Bearer, constant-time compared, refused when unset or under
  // 32 chars — and there are TWO credentials, the second of which opens the 25
  // destructive tools and is unset by default. See $lib/server/invoke-auth.
  // Not loopback-gated, for the reason /api/jkai/studio is not: cloudflared
  // makes every VPS request look like 127.0.0.1.
  '/api/platform/tools/invoke', // POST only, JKAI_INVOKE_TOKEN / JKAI_INVOKE_DESTRUCTIVE_TOKEN
  // What tools exist and which need a human — the other half of the same seam,
  // on the same credential. GET only, and it carries no descriptions or schemas.
  '/api/platform/tools/catalogue', // GET only, same credential
  // Main-owned domains read and written by SR-Workflows and SR-Jkai-Core, on
  // the same credential, so neither needs its own copy of the daydream or
  // backlog code. Named one at a time; /api/platform is not a tree.
  '/api/platform/daydream/briefing', // GET only, same credential
  '/api/platform/briefing/context', // GET only, same credential; trip and family summary
  '/api/platform/backlog/intake', // POST only, same credential; trace ideas only
  // The model-plumbing lane for the extracted applications: per-application
  // MODEL_SERVICE_TOKEN_<APP> Bearer, constant-time compared, refused when unset
  // or under 32 chars. See $lib/server/model-service-auth.
  '/api/platform/models/config', // GET only, MODEL_SERVICE_TOKEN_<APP>
  '/api/platform/models/usage', // POST only, same credential; writes agent_actions llm_call rows
  // The two server-side calls chat makes to intel, cross-process now that
  // chat lives in SR-Jkai-Core. Same SR-JKAI credential; each also accepts an
  // owner session and re-checks it. Named one at a time — /api/jkai/intel is
  // NOT a tree here.
  '/api/jkai/intel/chat-context', // POST only, JKAI_INVOKE_TOKEN or owner
  '/api/jkai/intel/extract-thread', // POST only, same
  // Autonomous-builder tool bridge. HMAC-over-build-id bearer token, verified
  // in $lib/jkai/tool-bridge. Named one path at a time on purpose: the sibling
  // /api/jkai/tools/promote has NO auth of its own and must stay owner-gated.
  '/api/jkai/tools/manifest', // JKAI_BRIDGE_TOKEN
  '/api/jkai/tools/invoke', // JKAI_BRIDGE_TOKEN
  // Same bridge token, same reason: scripts/studio-image.mjs runs inside a
  // build with no session and draws one chapter illustration. POST only, and
  // the handler caps the subject length before it spends anything.
  '/api/jkai/studio/image', // JKAI_BRIDGE_TOKEN
  // Read-only search over research the owner has already gathered, POST only,
  // same per-build bridge token. Publishes no new data.
  '/api/jkai/studio/research', // JKAI_BRIDGE_TOKEN
  // The homeserv scanner posts extracted graph units here; the transcripts are
  // 858 MB and exist only on homeserv, so extraction cannot happen on the VPS.
  // POST only, Bearer CLAUDE_CHANGELOG_SECRET, and it FAILS CLOSED when that is
  // unset in production — which it was, from June until 2026-08-17, leaving an
  // unauthenticated write into claude_sessions open to the internet.
  '/api/claude-changelog/ingest', // CLAUDE_CHANGELOG_SECRET
  // What he said yes to, for Claude Code to build. POST only, same Bearer, fails
  // closed when it is unset. Exact path: it reads the accepted backlog.
  '/api/site-queue', // CLAUDE_CHANGELOG_SECRET
  '/api/jkai/codegraph/ingest', // CLAUDE_CHANGELOG_SECRET
  // Read-only retrieval, POST only. Reached from a build by bash via
  // scripts/codegraph-query.mjs, and by the owner from chat and the UI.
  '/api/jkai/codegraph/query', // CLAUDE_CHANGELOG_SECRET or owner session
  // Pulls a month of Home Assistant history into the daydream trail. POST only,
  // Bearer DAYDREAM_MAINTENANCE_SECRET, and it FAILS CLOSED when that is unset:
  // no secret means no bearer can ever match, so an unset variable leaves the
  // route owner-session-only rather than open. Sibling `/api/daydream/thoughts`
  // reads the owner's movements and is deliberately NOT here — this is an exact
  // path, not a prefix.
  '/api/daydream/backfill', // POST only · DAYDREAM_MAINTENANCE_SECRET or owner session
];

/**
 * Hook bypasses that are EXACT paths, not trees.
 *
 * `/health` used to be a prefix,
 * which meant every file created under `src/routes/health/` was anonymously
 * reachable the instant it existed — and the gate script could not see it,
 * because the check was an array compared inside a callback rather than a
 * `pathname === '...'` literal, so the surface went unmonitored and the gate
 * stayed green. The health hub now owns the GPS data (activities, segments,
 * planner, recorder), so `/health` is matched exactly and its children fall
 * through to the owner gate. Listing it HERE rather than in `HOOK_BYPASSES` is
 * the point: an exact match is not a tree, so `/health` enters the snapshot on
 * its own and nothing underneath it does.
 */
export const HOOK_EXACT_BYPASSES: string[] = [
  '/api/internal/session', // POST only, audience-bound session authority key
  '/api/internal/spend', // POST only, SPEND_READ_TOKEN, refused through Cloudflare
  '/api/internal/spend/deals', // POST only, SPEND_READ_TOKEN, refused through Cloudflare
  '/api/internal/spend/lookup', // POST only, SPEND_READ_TOKEN, refused through Cloudflare
  '/api/internal/spend/mail', // POST only, SPEND_READ_TOKEN, refused through Cloudflare
  '/api/internal/spend/paypal', // POST only, SPEND_READ_TOKEN, refused through Cloudflare
  '/health', // the public health landing; every /health/* child is owner-only
  '/api/platform/jkai/today', // GET only, service token; the jkai desk's Today (hooks match it with ===)
  // The two orchestrator paths a chat turn needs, opened to a paired iPhone's
  // device token as well as an owner session.
  //
  // EXACT, and that distinction is the whole point. Listed as prefixes these
  // would drag `chat/active`, `chat/presence` and `chat/[workflowId]` into the
  // anonymous surface with them — which `check-public-routes` duly reported
  // when they were first written into `HOOK_BYPASSES`. The hook itself always
  // compared with `===`; the catalogue was the thing that was wrong.
  '/api/workflows/orchestrator/chat',
  '/api/workflows/orchestrator/chat/stream',
  // Main's owner-only OpenID provider ($lib/server/oidc/provider), for Immich.
  // Each authenticates itself and 404s while unconfigured. /oauth is NOT a
  // tree: /oauth/authorize stays behind the session and owner gate.
  '/.well-known/openid-configuration',
  '/oauth/jwks',
  '/oauth/token',
  '/oauth/userinfo',
  // The Umami dashboard's gate, reached through Caddy on the analytics host
  // ($lib/server/analytics-gate). GET only, exact.
  '/api/analytics-gate/enter',
  '/api/analytics-gate/check',
  // The two release-log writers. POST only, Bearer RELEASE_LOG_SECRET
  // (summarise also takes an owner session). Matched with `===` in the hook,
  // so they live here: /api/releases is NOT a tree.
  '/api/releases/ingest',
  '/api/releases/summarise',
];

/** Prefix bypasses at the page level. `/tools` is a genuine tree (static/tools/*). */
export const HOOK_PAGE_PREFIX_BYPASSES: string[] = ['/tools'];

/**
 * Path literals in `hooks.server.ts` that are NOT bypasses, so drift detection
 * doesn't flag them every run.
 */
export const HOOK_NON_BYPASSES: string[] = [
  '/api', // the catch-all that REQUIRES auth for APIs
  '/projects', // share-token (?t=) handling; /projects is public via PUBLIC_PATHS
  // A 308 to the /health hub, emitted before the auth gate so a stale bookmark
  // lands somewhere instead of on /login with a dead callbackUrl. It grants no
  // access — the target is owner-gated like any other /health child — and no
  // route files live under src/routes/trails any more, so nothing enters the
  // inventory through it.
  '/trails',
  // Not anonymous: the hook resolves it only AFTER the session check (a visitor
  // with no session is sent to /login). It skips the owner-only page redirect so
  // a signed-in non-owner gets the handler's 403; only an owner gets a code.
  '/oauth/authorize',
];

/**
 * Short label for why a bypassed path is safe, keyed by the prefix. Used by
 * /admin/estate to say what stands in front of each open route instead of
 * leaving it looking unguarded. A prefix with no entry falls back to
 * "self-gated in the handler", which is the shared property of everything in
 * HOOK_BYPASSES.
 */
export const BYPASS_GUARDS: Record<string, string> = {
  '/api/internal/session': 'POST only · dedicated audience-bound session authority credential',
  '/api/native/companion-policy': 'Dedicated companion policy service token; current permission and version only',
  '/api/native/session': 'Bearer possession revokes only itself; unauthenticated DELETE is an idempotent no-op',
  '/api/native':
    'Bearer device token (native_credentials row) · re-checked per handler: withDevice (owner only) or withNativeAccess (owner, or a member holding that area)',
  '/api/workflows/orchestrator/chat':
    "owner session OR owner's Bearer device token · a member's device token only as that member's session (jkai.chat:self), through the member gate",
  '/api/workflows/orchestrator/chat/stream':
    "owner session OR owner's Bearer device token · a member's device as that member · SSE for the turn above",
  '/api/analytics-gate/enter': 'GET only · single-use 60 s HMAC ticket (AUTH_SECRET) minted by the owner-only /analytics',
  '/api/analytics-gate/check': 'GET only · yes/no on a 12 h host-only pass cookie (HMAC, AUTH_SECRET); returns no data',
  '/api/scraper/script': 'homeserv-only + SCRAPER_SERVICE_TOKEN',
  '/api/mcp': 'Bearer SERVICE_BRIDGE_SECRET',
  '/api/site-queue': 'POST only · Bearer CLAUDE_CHANGELOG_SECRET (fails closed)',
  '/api/claude-changelog/ingest': 'POST only · Bearer CLAUDE_CHANGELOG_SECRET (fails closed)',
  '/api/daydream/backfill': 'POST only · Bearer DAYDREAM_MAINTENANCE_SECRET or owner session (fails closed)',
  '/api/releases/ingest': 'POST only · Bearer RELEASE_LOG_SECRET (constant-time)',
  '/api/releases/summarise': 'POST only · Bearer RELEASE_LOG_SECRET or owner session',
  '/api/whatsapp/inbound': 'POST only · Bearer WHATSAPP_INBOUND_SECRET',
  '/api/platform/workflow-engine': 'loopback only · watchdog probe',
  '/api/health/workflow-engine': 'loopback only · watchdog probe (historical path, being retired)',
  '/api/deepdive/index-sources': 'loopback + MAINTENANCE_SECRET',
  '/api/deepdive/reindex-facts': 'loopback + MAINTENANCE_SECRET',
  '/api/trails/segments': 'POST only · loopback + MAINTENANCE_SECRET (GET stays gated)',
  '/api/jkai/studio': 'POST only · STUDIO_SERVICE_TOKEN',
  '/api/internal/spend':
    "POST only · SPEND_READ_TOKEN (constant-time, 32+) · refused when the request carries CF-Connecting-IP, so loopback only; the owner's normalised bank transactions for SR-Spend",
  '/api/internal/spend/deals':
    'POST only · SPEND_READ_TOKEN · loopback only (refused with CF-Connecting-IP); grounded deal searches for at most 8 named suppliers, held a day',
  '/api/internal/spend/lookup':
    "POST only · SPEND_READ_TOKEN · loopback only (refused with CF-Connecting-IP); grounded look-ups of at most 10 payee names, kept in app_settings, the owner's own category per payee, and sorting at most 60 names into categories",
  '/api/internal/spend/mail':
    "POST only · SPEND_READ_TOKEN · loopback only (refused with CF-Connecting-IP); reads the owner's own mailboxes for receipts and bills in the background and keeps sender, subject, day and the amount found in app_settings",
  '/api/internal/spend/paypal':
    "POST only · SPEND_READ_TOKEN · loopback only (refused with CF-Connecting-IP); reads the owner's PayPal activity for at most a year, read-only",
  '/api/platform/tools/invoke':
    'POST only · JKAI_INVOKE_TOKEN; destructive tools need JKAI_INVOKE_DESTRUCTIVE_TOKEN, unset by default',
  '/api/platform/tools/catalogue': 'GET only · JKAI_INVOKE_TOKEN; tool names and their destructive flag',
  '/api/platform/daydream/briefing': "GET only · JKAI_INVOKE_TOKEN; yesterday's daydream section for the morning briefing",
  '/api/platform/briefing/context': 'GET only · JKAI_INVOKE_TOKEN; today\'s trip and the family summary for the morning briefing',
  '/api/platform/backlog/intake': 'POST only · JKAI_INVOKE_TOKEN; trace findings into the build backlog intake',
  '/api/platform/models/config': 'GET only · MODEL_SERVICE_TOKEN_<APP>; an extracted app reads its model settings (secrets filtered)',
  '/api/platform/models/usage': 'POST only · MODEL_SERVICE_TOKEN_<APP>; an extracted app records LLM usage in the cost ledger',
  '/api/jkai/intel/chat-context': 'POST only · JKAI_INVOKE_TOKEN or owner session; intel context for a chat turn',
  '/api/jkai/intel/extract-thread': 'POST only · JKAI_INVOKE_TOKEN or owner session; fire-and-forget extraction',
  '/api/jkai/tools/manifest': 'JKAI_BRIDGE_TOKEN',
  '/api/jkai/tools/invoke': 'JKAI_BRIDGE_TOKEN',
  '/api/jkai/studio/image': 'JKAI_BRIDGE_TOKEN',
  '/api/jkai/studio/research': 'JKAI_BRIDGE_TOKEN',
  '/api/jkai/codegraph/ingest': 'Bearer CLAUDE_CHANGELOG_SECRET',
  '/api/jkai/codegraph/query': 'CLAUDE_CHANGELOG_SECRET or owner session',
  '/health': 'public page · owner payload withheld without a session',
  '/api/platform/jkai/today': 'GET only · jkai service token; the owner payload for the jkai desk Today',
  '/tools': 'public static tree',
  '/.well-known/openid-configuration': 'public OIDC discovery metadata (endpoint names only) · 404 until SR_OIDC_* is set',
  '/oauth/jwks': 'public, empty key set (ID tokens are HS256 with the client secret) · 404 until SR_OIDC_* is set',
  '/oauth/token':
    'POST only · client secret (basic or post, constant-time) + sealed 60 s single-use code + PKCE S256 verifier · 404 until SR_OIDC_* is set',
  '/oauth/userinfo': 'Bearer access token (HMAC, 5 min) from /oauth/token · 404 until SR_OIDC_* is set',
};
