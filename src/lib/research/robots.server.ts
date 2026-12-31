/**
 * Manners towards other people's sites: robots.txt, and one request at a time.
 *
 * Kept in this process's memory, not the database. The background worker does
 * nearly all the fetching, and the worst a second process can do is read
 * robots.txt again and arrive a little sooner.
 */
import { CRAWLER_USER_AGENT, guardedPublicFetch } from '$lib/server/safe-fetch';

const AGENT = CRAWLER_USER_AGENT.split('/')[0].toLowerCase();
const DAY = 24 * 60 * 60_000;
/** How long an unreadable robots.txt keeps us away before we ask again. */
const WAIT = 10 * 60_000;
const MIN_GAP_MS = 1_500;
const MAX_CRAWL_DELAY_S = 20;
/** A step does not sit out a longer wait than this; it tries another day. */
const MAX_SLEEP_MS = 60_000;

interface Rules {
  rules: { allow: boolean; path: string }[];
  crawlDelay: number;
}
type Entry = { at: number; ttl: number; rules: Rules | null };

const cache = new Map<string, Entry>();
/** Per host: the earliest time the next request may leave. */
const nextAt = new Map<string, number>();

/** The group for our agent if the file has one, otherwise the group for `*`. */
export function parseRobots(text: string, agent = AGENT): Rules {
  const groups: { agents: string[]; rules: Rules['rules']; delay: number }[] = [];
  let open = false; // still collecting User-agent lines for the current group
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z-]+)\s*:\s*([^#]*)/.exec(line);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === 'user-agent') {
      if (!open) groups.push({ agents: [], rules: [], delay: 0 });
      open = true;
      groups[groups.length - 1].agents.push(value.toLowerCase());
      continue;
    }
    const group = groups[groups.length - 1];
    if (!group) continue;
    if (field === 'allow' || field === 'disallow') {
      open = false;
      if (value) group.rules.push({ allow: field === 'allow', path: value });
    } else if (field === 'crawl-delay') {
      open = false;
      group.delay = Number(value) || 0;
    }
  }
  const own = groups.filter((g) => g.agents.some((a) => a !== '*' && a && agent.startsWith(a.split('/')[0])));
  const chosen = own.length ? own : groups.filter((g) => g.agents.includes('*'));
  return { rules: chosen.flatMap((g) => g.rules), crawlDelay: Math.max(0, ...chosen.map((g) => g.delay)) };
}

function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const parts = body.split('*');
  // Plain scanning: a stranger's pattern never becomes a regular expression.
  if (!path.startsWith(parts[0])) return false;
  let pos = parts[0].length;
  for (let i = 1; i < parts.length; i += 1) {
    const last = i === parts.length - 1;
    if (last && anchored) return path.endsWith(parts[i]) && path.length - parts[i].length >= pos;
    const found = path.indexOf(parts[i], pos);
    if (found === -1) return false;
    pos = found + parts[i].length;
  }
  return !anchored || pos === path.length;
}

/** The longest matching rule decides; a tie goes to Allow. */
export function allows(rules: Rules, path: string): boolean {
  let best = { length: -1, allow: true };
  for (const r of rules.rules) {
    if (!matches(r.path, path)) continue;
    if (r.path.length > best.length || (r.path.length === best.length && r.allow)) best = { length: r.path.length, allow: r.allow };
  }
  return best.allow;
}

async function load(origin: string, signal?: AbortSignal): Promise<Entry> {
  const hit = cache.get(origin);
  if (hit && Date.now() - hit.at < hit.ttl) return hit;
  let entry: Entry;
  try {
    const res = await guardedPublicFetch(`${origin}/robots.txt`, {
      headers: { 'User-Agent': CRAWLER_USER_AGENT },
      timeoutMs: 8_000,
      maxBytes: 512 * 1024,
      maxRedirects: 5,
      signal,
    });
    if (res.ok) entry = { at: Date.now(), ttl: DAY, rules: parseRobots(new TextDecoder().decode(res.body)) };
    // No file, or one we may not see, means no rules. "Too many requests" and server errors mean come back later.
    else if (res.status >= 400 && res.status < 500 && res.status !== 429) entry = { at: Date.now(), ttl: DAY, rules: { rules: [], crawlDelay: 0 } };
    else entry = { at: Date.now(), ttl: WAIT, rules: null };
  } catch (err) {
    signal?.throwIfAborted();
    entry = { at: Date.now(), ttl: WAIT, rules: null };
    // A refused address is refused for good, not "later".
    if (err instanceof Error && err.message.startsWith('ssrf_blocked')) entry = { ...entry, rules: { rules: [{ allow: false, path: '/' }], crawlDelay: 0 } };
  }
  cache.set(origin, entry);
  return entry;
}

export async function robotsVerdict(url: string, signal?: AbortSignal): Promise<'allowed' | 'disallowed' | 'wait'> {
  const u = new URL(url);
  const { rules } = await load(u.origin, signal);
  if (!rules) return 'wait';
  return allows(rules, `${u.pathname}${u.search}`) ? 'allowed' : 'disallowed';
}

export async function mayFetch(url: string): Promise<boolean> {
  return (await robotsVerdict(url)) === 'allowed';
}

/** Note a `Retry-After` header: seconds or a date. */
export function holdHost(url: string, retryAfter: string | null): void {
  if (!retryAfter) return;
  const seconds = Number(retryAfter);
  const until = Number.isFinite(seconds) ? Date.now() + seconds * 1000 : Date.parse(retryAfter);
  if (!Number.isFinite(until)) return;
  const host = new URL(url).host;
  nextAt.set(host, Math.max(nextAt.get(host) ?? 0, Math.min(until, Date.now() + DAY)));
}

/** Wait until it is polite to ask this host again, and take the turn. */
export async function waitTurn(url: string, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  const u = new URL(url);
  const delay = cache.get(u.origin)?.rules?.crawlDelay ?? 0;
  const gap = Math.max(MIN_GAP_MS, Math.min(delay, MAX_CRAWL_DELAY_S) * 1000);
  const at = Math.max(Date.now(), nextAt.get(u.host) ?? 0);
  const sleep = at - Date.now();
  if (sleep > MAX_SLEEP_MS) throw new Error('The site asked us to come back later.');
  // Taken before sleeping, so two callers cannot share a slot.
  nextAt.set(u.host, at + gap);
  if (sleep <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, sleep);
    signal?.addEventListener('abort', stop, { once: true });
  });
}

/** For tests. */
export function resetRobots(): void {
  cache.clear();
  nextAt.clear();
}
