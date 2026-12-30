import { requiredFor, routeIdsFor } from '$lib/access/catalogue';

// Route protection helpers — Auth.js config is in hooks.server.ts

// Routes that don't require authentication
const PUBLIC_PATHS = [
  '/',
  '/blog',
  '/writing',
  '/rss.xml',
  '/sitemap.xml',
  '/login',
  '/auth-error',
  // The way in for people who are not on the allow-list yet: the request-access
  // form and invite links (/welcome/<code>). The page decides everything else
  // for itself — a signed-out visitor sees only the form and whatever a LIVE
  // invite says; setup steps render only for a signed-in, allowed session, and
  // every form action re-checks that session (src/routes/welcome).
  // /welcome/app is registering from the iPhone app: its sign-in sheet signs
  // in with Google there, and /welcome/app/finish hands a one-time code back.
  '/welcome',
  '/auth',
  // Linked from Google's OAuth consent screen, which requires them to be public.
  '/privacy',
  // The project-app tracker the gateways inject ($lib/analytics/project-tracker): public script, site id only.
  '/sr-analytics.js',
  // jkai's head for the separate apps: the route itself answers anyone but the owner with an empty script.
  '/sr-jkai.js',
  '/tos',
  '/api/vitals/state',
  '/api/health/apple',
  '/api/jkai/cors',
  // The daydream trail's push ingest — a Home Assistant automation posts GPS
  // changes here with a shared secret (DAYDREAM_INGEST_SECRET), exactly as
  // Listed as exact paths, never as '/api/daydream':
  // the match here is a prefix, and the thoughts and feedback endpoints that
  // live under that tree are owner-only.
  '/api/daydream/observe',
  // (/api/file-shares is served by SR-Drive, which carries its own public
  // pattern for it; Main has no route there, so it is not opened here.)
  // Read-only public serving of blog post images — referenced by <img src> on the
  // public /blog pages, so it must be reachable by anonymous readers. The UPLOAD
  // endpoint (/api/admin/blog/upload-image) stays owner-gated; this serves only
  // already-public image bytes and is path-traversal guarded in blogImageKey().
  '/api/blog/images',
  // Public, read-only aggregator for the landing-page "Vital Signs" tiles.
  // Exposes only a count of shipped builds, the newest already-public one and
  // when Daydream last ran — never prompts, conversation ids, canvas slugs or
  // what the builder is doing now. See src/routes/api/landing/vitals/+server.ts.
  '/api/landing/vitals',
  '/projects',
  // Retired decks (2026-10-02). The only route left under this prefix answers
  // 410 Gone, so old share links reach that answer instead of a login page.
  '/decks',
  // Read-only shared jkai conversations. The /jkai/shared/<token> route
  // self-gates on shareVisibility ('public' → anyone; 'users' → requires a
  // signed-in session; else 404), so the hook must let anonymous visitors
  // reach it. Only shared conversations are exposed — the rest of /jkai stays
  // owner-only (isPublicPath('/jkai') remains false: this prefix is /jkai/shared).
  '/jkai/shared',
  // Research share links (11 Dec 2026, John: "make research share links public
  // too"). /deepdive/share/<token> checks the token by hash and 404s anything
  // else; the rest of /deepdive stays owner/member-only (this prefix is
  // /deepdive/share). The desk it renders reads the run through four GET
  // routes that a share cookie opens in the hook (shareReadRequest).
  '/deepdive/share',
  // A page made from research, for whoever holds its link. The route checks the
  // token by hash and 404s anything else; it serves the page sandboxed, with no
  // scripts. Everything else under /api/research stays closed.
  '/api/research/artefacts/shared',
  // Service-to-service endpoints for the stealth-scrape + interactive-VNC
  // proxy. Auth is enforced by each handler via SCRAPER_SERVICE_TOKEN
  // (Bearer header) — not Google OAuth, because the caller is the VPS
  // workflow engine reaching homeserv over Tailscale, not a human.
  '/api/scraper/run',
  '/api/scraper/interactive',
  '/api/scraper/node',
  // The browser tools' half of the same arrangement: production drives the
  // browser on homeserv. The handler checks the same bearer.
  '/api/browser',
  // Same shape, opposite direction: the security panel reads the PEER host's
  // sshd/fail2ban posture, and each host can only read its own. The cookie gate
  // is dropped so the bearer can be the gate — and the handler still refuses
  // anything without either a valid SERVICE_BRIDGE_SECRET or an owner session,
  // so this does not make posture public. The one mutating action (unban) is
  // owner-session ONLY and rejects the bearer outright.
  '/api/admin/security',
  // The browser's Mapbox token, validated as a `pk.` public token only.
  //
  // Anonymous readers need it and no Main page does: SR-Health's shared
  // activity pages draw a route for somebody with no account, and their browser
  // fetches `/api/maps/config` by absolute path — which cloudflared sends HERE,
  // because `/api/maps` is not a path that application owns.
  //
  // Removed by #871 along with Main's own map code, which took every map on
  // /health down until it was noticed. The dependency is an HTTP one, so
  // neither repository's build could see it. Pinned by a test in auth.test.ts
  // and by the public-routes lockfile, so the next prune has to argue with both.
  '/api/maps/config',
  // Somebody walking a route, for a person without the app: /follow/<token>.
  // The token is the permission — 256 bits, stored hashed, minted only when
  // the walker asked, dead when the walk ends or at six hours; unknown, ended
  // and expired all 404 alike ($lib/home/presence/route-session). A PREFIX, so
  // check-public-routes.mjs is what stops a sibling becoming anonymous.
  '/follow',
  // A fetched family-backlog video, for a TV: /cast/<ticket>.mp4. A Chromecast
  // or an AirPlay TV has no login, so the ticket is the permission — HMAC over
  // one item id, six hours, and the item must still be listed; forged, expired,
  // deleted and evicted all 404 alike ($lib/family/backlog-cast). A PREFIX, so
  // check-public-routes.mjs is what stops a sibling becoming anonymous.
  '/cast',
  // A family game's TV board, cast to the television: /games/<game> and its one
  // stream. A TV has no login, so the pairing is the permission: the page
  // shows a code, a player in a room types it on their phone, and the stream
  // then follows that room with an HMAC ticket ($lib/games/screens), carrying
  // only the game's `toScreen` — the table everyone in the room can see.
  // PREFIXES, so check-public-routes.mjs is what stops a sibling becoming
  // anonymous; the games API itself (/api/native/games) is untouched.
  '/games',
  '/api/games/screens',
  // sr. tv: a party at a linked TV, joined from its QR by phones with no login
  // ($lib/games/party.server). Every handler names its caller itself
  // ($lib/games/party-http.server): the TV by its `sr_tv` cookie (HMAC + a
  // linked, unrevoked row), a player by a seat cookie for that one party (or
  // their own signed-in session). A party is opened only by a linked TV.
  // /tv is the short address and only redirects. PREFIXES, so
  // check-public-routes.mjs is what stops a sibling becoming anonymous.
  '/tv',
  '/api/games/tv',
  '/api/games/party',
  // A Kelly's Quiz Night photo for the TV and the phones in a room playing
  // its pack: /api/games/photos/<pack>/<photo>?e=&s= — the HMAC signature
  // (twelve hours, written into the room) is the permission; forged, expired
  // and deleted all 404 ($lib/games/quiz-packs.server signedPhoto). A PREFIX.
  '/api/games/photos',
  // The iPhone app for a phone that cannot use TestFlight (a child's):
  // /app (the family's one address), /app/<code> (a join link) and
  // /install/<token> (the manifest and the app). Safari on that phone has no
  // session here, so the URL — or the cookie a join link left — is the
  // permission: HMACs over AUTH_SECRET; a wrong one 404s, and a bare /app
  // shows only "ask for your link" ($lib/server/adhoc-install). PREFIXES, so
  // check-public-routes.mjs is what stops a sibling becoming anonymous.
  '/app',
  '/install',
  // Apple's app-site association: the file iOS fetches to let
  // https://strangeramblings.com/app/… open the installed app. One route
  // lives under this prefix, and it serves nothing until APPLE_TEAM_ID is set.
  '/.well-known/apple-app-site-association',
  // The page that explains the landing page's pixel character. Public like the
  // landing page itself; only one route lives under this prefix.
  '/rambler',
  // His coarse day flags (bands only), re-read by a landing page left open.
  '/api/rambler/day',
  // The front page's live figures: page views, model calls, workflow runs, news
  // gathered. Aggregates only, by the rules in $lib/now/now. /now was a page of
  // its own and redirects to /: it stays here so an old link is not sent to
  // sign in. One route under each.
  '/now',
  '/api/now',
];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'));
}

// Authed pages AND authed APIs are owner-only by DEFAULT (see hooks.server.ts).
// A signed-in guest (on the allowed_user login allow-list, but not an owner) may
// reach the public paths above plus any prefix listed here — nothing else.
// /jkai, /admin, /live, /deepdive, the canvas, etc. are all owner-only.
// To grant guests a specific surface later, add its prefix here (e.g. '/live').
// Empty = guests can sign in but see only public content.
const GUEST_ALLOWED_PREFIXES: string[] = [];

export function isGuestAllowedPath(pathname: string): boolean {
  return GUEST_ALLOWED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/'));
}

// What a signed-in non-owner may reach beyond the guest surface is decided by
// the permission catalogue ($lib/access/catalogue): route id + verb → the
// permission it needs. These two wrappers keep the intel-era names for the
// tests that prove each intel route is scoped.

/** True when some grant opens this route + verb (whether the viewer holds it is the hook's job). */
export function isMemberAllowedRoute(routeId: string | null | undefined, method: string): boolean {
  return requiredFor(routeId, method) !== null;
}

/** The intel route ids, for the tests that prove each one is scoped. */
export function memberRouteIds(): string[] {
  return routeIdsFor('jkai.intel');
}
