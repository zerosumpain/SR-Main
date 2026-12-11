// One row per open of any share link (share_open), for the owner's ledger at
// /admin/access/shares (11 Dec 2026). Written by whichever application checks
// the link: Main for project, research and live-walk links, SR-Drive for file
// links, SR-Health for activity links, SR-Jkai-Core for conversations.
//
// What a row keeps is what project_share_visit keeps (./share-visitor's rules)
// plus two answers to "where did they come from": the referring HOST, never
// the full address, and the page the link landed on with its query removed
// and the token blanked. A visitor is an HMAC, a device a label like "Safari ·
// iPhone"; nothing raw.
//
// Raw SQL, not the drizzle table, so the module needs only `$lib/db` and the
// pure `$lib/projects/share-visitor` wherever it is copied. Byte-shared with
// SR-Drive, SR-Health and SR-Jkai-Core (keep the copies identical).

import { createHmac } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { agentLabel, networkPrefix, visitKey } from '$lib/projects/share-visitor';

export const SHARE_KINDS = ['project', 'file', 'activity', 'research', 'route', 'conversation'] as const;
export type ShareKind = (typeof SHARE_KINDS)[number];

/** Open rows a link may hold; past it, opens are counted only in the link's own use count. */
export const OPEN_ROW_CAP = 5000;

const MAX_AGENT = 256;
const MAX_PATH = 300;

/** Who opened, from where, onto which page. Hashes and labels only. */
export interface ShareOpenFacts {
  visitorHash: string | null;
  networkHash: string;
  agent: string | null;
  country: string | null;
  referrer: string | null;
  path: string | null;
}

/**
 * The host a Referer names, lower-cased, or null. Browsers mostly send only
 * an origin across sites (strict-origin-when-cross-origin), and a host is all
 * the ledger needs: "mail.google.com", "www.linkedin.com", "t.co".
 */
export function referrerHost(raw: string | null | undefined): string | null {
  const text = (raw ?? '').trim();
  if (!text || text.length > 2048) return null;
  try {
    const u = new URL(text);
    if (u.protocol !== 'http:' && u.protocol !== 'https:' && u.protocol !== 'android-app:') return null;
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    return host && host.length <= 253 ? host : null;
  } catch {
    return null;
  }
}

/** The landing page with its query gone and the token (if it is in the path) blanked. */
export function safeSharePath(pathname: string | null | undefined, token?: string | null): string | null {
  let path = (pathname ?? '').split(/[?#]/)[0].trim();
  if (!path.startsWith('/')) return null;
  if (token && token.length >= 16) {
    path = path.split(token).join('…').split(encodeURIComponent(token)).join('…');
  }
  // Anything still token-shaped (a long base64url run) is blanked too.
  path = path.replace(/[A-Za-z0-9_-]{32,}/g, '…');
  return path.slice(0, MAX_PATH);
}

function mac(key: Buffer, input: string): string {
  return createHmac('sha256', key).update(input).digest('hex');
}

/**
 * The facts of an open served by this application itself (no gateway visitor
 * cookie): the network and browser together stand in for a visitor, as
 * share-visitor does when the gateway sends none. `address` is the client's
 * address as the caller resolved it, used when no forwarding header names one.
 * `secret` keys the hashes: Main passes AUTH_SECRET, an app behind a gateway
 * its gateway key. Hashes from different apps never need to match.
 */
export function openFromRequest(
  request: Request,
  address: string,
  secret: string,
  opts: { path?: string | null; token?: string | null } = {},
): ShareOpenFacts {
  const key = visitKey(secret);
  const h = request.headers;
  const rawAgent = (h.get('user-agent') ?? '').slice(0, MAX_AGENT).trim();
  // Cloudflare's own header first; then the address an SR gateway states to
  // the app it fronts (it overwrites any the client sent); then the socket.
  const forwarded = (h.get('x-forwarded-for') ?? '').split(',')[0].trim();
  const network = networkPrefix(h.get('cf-connecting-ip') || forwarded || address);
  const country = (h.get('cf-ipcountry') ?? '').toUpperCase();
  const visitorHash = network || rawAgent ? mac(key, `network-agent:${network ?? ''}\n${rawAgent}`).slice(0, 32) : null;
  let pathname = opts.path ?? null;
  if (pathname == null) {
    try {
      pathname = new URL(request.url).pathname;
    } catch {
      pathname = null;
    }
  }
  return {
    visitorHash,
    networkHash: network ? mac(key, `network:${network}`).slice(0, 16) : '',
    agent: agentLabel(rawAgent),
    country: /^[A-Z]{2}$/.test(country) && country !== 'XX' && country !== 'T1' ? country : null,
    referrer: referrerHost(h.get('referer')),
    path: safeSharePath(pathname, opts.token),
  };
}

let warnedAt = 0;

/**
 * Add one open. Under the per-link cap only. Callers do not await it on the
 * request path; a failure (a missing runtime grant) is logged once a minute
 * and never reaches the visitor.
 */
export async function recordShareOpen(kind: ShareKind, shareRef: string, facts: ShareOpenFacts): Promise<void> {
  if (!shareRef) return;
  try {
    await db.execute(sql`
      insert into share_open (kind, share_ref, visitor_hash, network_hash, agent, country, referrer, path)
      select ${kind}, ${shareRef}, ${facts.visitorHash}, ${facts.networkHash}, ${facts.agent}, ${facts.country},
        ${facts.referrer}, ${facts.path}
      where (select count(*) from share_open where kind = ${kind} and share_ref = ${shareRef}) < ${OPEN_ROW_CAP}`);
  } catch (err) {
    if (Date.now() - warnedAt < 60_000) return;
    warnedAt = Date.now();
    console.warn(`[share-opens] open not recorded: ${(err as Error).message}`);
  }
}

/** Record without waiting: the shape every caller wants on a request path. */
export function noteShareOpen(kind: ShareKind, shareRef: string, facts: ShareOpenFacts): void {
  void recordShareOpen(kind, shareRef, facts);
}

/**
 * Note an open served by this application, from its request, without waiting
 * and without ever throwing: the ledger must not be able to break the page a
 * link opens. `event` is the SvelteKit request event (or anything with a
 * `request` and `getClientAddress`).
 */
export function noteShareOpenFrom(
  kind: ShareKind,
  shareRef: string,
  event: { request?: Request; getClientAddress?: () => string },
  secret: string,
  opts: { path?: string | null; token?: string | null } = {},
): void {
  try {
    if (!event?.request) return;
    let address = '';
    try {
      address = event.getClientAddress?.() ?? '';
    } catch {
      address = '';
    }
    noteShareOpen(kind, shareRef, openFromRequest(event.request, address, secret, opts));
  } catch (err) {
    if (Date.now() - warnedAt < 60_000) return;
    warnedAt = Date.now();
    console.warn(`[share-opens] open not noted: ${(err as Error).message}`);
  }
}
