/**
 * Who may put a response in a frame: the decision `hooks.server.ts` applies
 * to every response, as a pure function so it can be tested whole.
 *
 * `X-Frame-Options` alone is not enough. Every SvelteKit page also carries
 * the site CSP, whose `frame-ancestors 'self'` a browser obeys INSTEAD of
 * `X-Frame-Options` when both are present (CSP Level 2, and what Chromium,
 * Firefox and Safari do). Until 2026-12 admin and sign-in pages sent
 * `X-Frame-Options: DENY` beside `frame-ancestors 'self'`, so the DENY was
 * ignored and any same-origin page could frame them. A refusal therefore sets
 * both: `DENY` and `frame-ancestors 'none'`.
 *
 * The one opening: the design studio previews admin pages. Such a response
 * may be framed by this origin only when all of these hold —
 *
 *  - the request is the owner's (the session, checked on that request);
 *  - it carries a valid, unexpired studio frame ticket (`frame-ticket.ts`),
 *    which only the owner-only studio mints;
 *  - the browser says it is an iframe load from this origin
 *    (`Sec-Fetch-Dest: iframe`, `Sec-Fetch-Site: same-origin`), where it
 *    sends those headers at all;
 *  - it is not the sign-in page, nor the studio itself.
 *
 * Anything else gets the refusal. Content that runs here with an opaque
 * origin (generated apps, rendered web pages, Drive files, all CSP-sandboxed)
 * fails `'self'` even with a ticket; content that runs as a real same-origin
 * script already has the owner's session and gains nothing from a frame.
 */

export const STUDIO_PATH = '/admin/estate/design-system/studio';

export interface FrameRequest {
  path: string;
  /** Only needed for an admin path that carries a ticket; anything else never asks. */
  isOwner: boolean;
  ticketValid: boolean;
  /** `Sec-Fetch-Dest`, or null when the browser did not send it. */
  dest: string | null;
  /** `Sec-Fetch-Site`, or null when the browser did not send it. */
  site: string | null;
}

export interface FrameDecision {
  xFrameOptions: 'DENY' | 'SAMEORIGIN';
  /** What `frame-ancestors` in the CSP must say, or null to leave the CSP alone. */
  frameAncestors: "'none'" | null;
  /** Set on a response opened by a ticket, so the ticket in its URL goes no further. */
  noReferrer: boolean;
}

const OPEN: FrameDecision = { xFrameOptions: 'SAMEORIGIN', frameAncestors: null, noReferrer: false };
const REFUSE: FrameDecision = { xFrameOptions: 'DENY', frameAncestors: "'none'", noReferrer: false };

const under = (prefix: string, path: string) => path === prefix || path.startsWith(`${prefix}/`);

/** Paths that need the owner and ticket checks before a decision: an admin page with a ticket. */
export function mayOpenForStudio(path: string, hasTicket: boolean): boolean {
  return hasTicket && under('/admin', path) && !under(STUDIO_PATH, path);
}

export function framePolicy(req: FrameRequest): FrameDecision {
  const p = req.path;
  // Long-standing same-origin API carve-outs: the builder proxy and the web
  // frame (both serve sandboxed documents) and Drive downloads (PDF viewer).
  if (p.startsWith('/api/jkai/proxy/') || p === '/api/webframe/render' || (p.startsWith('/api/files/') && p.endsWith('/download'))) {
    return OPEN;
  }
  // The same prefixes as ever: nothing that refused before is opened here.
  if (p.startsWith('/login') || p.startsWith('/api')) return REFUSE;
  if (p.startsWith('/admin')) {
    const opened =
      mayOpenForStudio(p, req.ticketValid) &&
      req.isOwner &&
      (req.dest === null || req.dest === 'iframe') &&
      (req.site === null || req.site === 'same-origin');
    return opened ? { xFrameOptions: 'SAMEORIGIN', frameAncestors: null, noReferrer: true } : REFUSE;
  }
  // Pages: same-origin framing stays open (decks frame site pages as slides).
  return OPEN;
}

/**
 * Why a request that carries a studio frame ticket is refused, in words for a
 * log line, or null when it is not refused (or is not an admin page at all).
 * Checked in the order the studio could fix them: the page, the ticket, who
 * is asking, then what the browser says the load is.
 */
export function frameRefusalReason(req: FrameRequest): string | null {
  if (!req.path.startsWith('/admin')) return null;
  if (framePolicy(req).xFrameOptions === 'SAMEORIGIN') return null;
  if (under(STUDIO_PATH, req.path)) return 'the studio never opens inside its own preview';
  if (!req.ticketValid) return 'frame ticket invalid or expired';
  if (!req.isOwner) return 'not the owner (no owner session on this request)';
  if (req.dest !== null && req.dest !== 'iframe') return `Sec-Fetch-Dest is ${req.dest}, not iframe`;
  if (req.site !== null && req.site !== 'same-origin') return `Sec-Fetch-Site is ${req.site}, not same-origin`;
  return 'refused';
}

/** `csp` with its `frame-ancestors` set to `value` (added if it had none). */
export function withFrameAncestors(csp: string, value: string): string {
  const parts = csp
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s && !/^frame-ancestors(\s|$)/i.test(s));
  return [...parts, `frame-ancestors ${value}`].join('; ');
}
