/**
 * What in admin needs its owner, in words. It feeds the marks in the admin menu
 * and the site's own lines on the one list (`$lib/today/waiting`); the overview
 * shows only that list's count.
 * PURE: the reads are in `routes/admin/overview.server.ts` and `$lib/today/site-needs.server`. Owner only, since
 * names of people, workflows and accounts are in the lines.
 */
export type Tone = 'urgent' | 'action' | 'watch';

export interface NeedsRow {
  id: string;
  text: string;
  detail?: string;
  href: string;
  tone: Tone;
}

/** What each source reported. `null` means it could not be read, which is never "all clear". */
export interface Reads {
  connections: { items: { id: string; label: string; auth: boolean; since: string | null; hint: string | null; href: string }[]; checkedAt: string | null } | null;
  services: { down: string[] } | null;
  workflows: {
    waiting: { title: string; href: string }[];
    /** Those whose latest run went wrong. `finished`: it got to the end, with a problem on the way. */
    failed: { title: string; href: string; error: string | null; finished: boolean }[];
  } | null;
  /** The latest run, or `none` when there has never been one. */
  advisories: { critical: number; high: number; at: string; ok: boolean } | 'none' | null;
  requests: { names: string[] } | null;
  responses: { held: number } | null;
  daydreams: { toRate: number; checks: number } | null;
}

const HREF = {
  connections: '/admin/connections',
  services: '#machines',
  workflows: '/jkai/canvas',
  advisories: '/admin/access/security?tab=advisories',
  requests: '/admin/access',
  responses: '/admin/content/comments',
  daydreams: '/jkai/daydreams',
} satisfies Record<keyof Reads, string>;

const NAMES: Record<keyof Reads, string> = {
  connections: 'connections',
  services: 'outside services',
  workflows: 'workflows',
  advisories: 'security advisories',
  requests: 'requests to join',
  responses: 'responses',
  daydreams: 'daydreams',
};

const HOUR = 3_600_000;
/** The watcher looks every half hour; the advisory check runs weekly. Past these, silence means nothing. */
const CONNECTIONS_STALE = 3 * HOUR;
const ADVISORIES_STALE = 9 * 24 * HOUR;
/** Rows one source may take before the rest fold into its last line. */
const SHOWN = 3;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** "A, B and 3 more". */
export function someOf(names: readonly string[], shown = 3): string {
  if (names.length <= shown) return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return `${names.slice(0, shown).join(', ')} and ${names.length - shown} more`;
}
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' });

function connections(r: NonNullable<Reads['connections']>, now: number): NeedsRow[] {
  const shown = r.items.length > SHOWN ? r.items.slice(0, SHOWN - 1) : r.items;
  const rest = r.items.slice(shown.length);
  const rows: NeedsRow[] = shown.map((c) => ({
    id: `connection-${c.id}`,
    text: c.auth ? `${c.label} needs signing in again` : `${c.label} has stopped working`,
    detail: [c.since ? `Since ${dayOf(c.since)}.` : '', c.hint ?? ''].filter(Boolean).join(' ') || undefined,
    href: c.href,
    tone: 'urgent',
  }));
  if (rest.length) rows.push({ id: 'connections-rest', text: `${rest.length} more connections are down`, detail: someOf(rest.map((c) => c.label)), href: HREF.connections, tone: 'urgent' });
  if (!r.checkedAt) rows.push({ id: 'connections-unchecked', text: 'Connections have never been checked here', href: HREF.connections, tone: 'watch' });
  else if (now - Date.parse(r.checkedAt) > CONNECTIONS_STALE) rows.push({ id: 'connections-stale', text: `Connections were last checked on ${dayOf(r.checkedAt)}`, href: HREF.connections, tone: 'watch' });
  return rows;
}

function workflows(r: NonNullable<Reads['workflows']>): NeedsRow[] {
  const rows: NeedsRow[] = [];
  const [w, f] = [r.waiting, r.failed];
  if (w.length === 1) rows.push({ id: 'workflow-waiting', text: `${w[0].title} is waiting for your answer`, href: w[0].href, tone: 'action' });
  else if (w.length) rows.push({ id: 'workflow-waiting', text: `${w.length} workflows are waiting for your answer`, detail: someOf(w.map((x) => x.title)), href: HREF.workflows, tone: 'action' });
  if (f.length === 1) rows.push({ id: 'workflow-failed', text: f[0].finished ? `${f[0].title} finished today with a problem` : `${f[0].title} failed today`, detail: f[0].error ?? undefined, href: f[0].href, tone: 'action' });
  else if (f.length) rows.push({ id: 'workflow-failed', text: `${f.length} workflows went wrong today`, detail: someOf(f.map((x) => x.title)), href: HREF.workflows, tone: 'action' });
  return rows;
}

function advisories(r: NonNullable<Reads['advisories']>, now: number): NeedsRow[] {
  if (r === 'none') return [{ id: 'advisories-never', text: 'The weekly security check has never run here', href: HREF.advisories, tone: 'watch' }];
  const rows: NeedsRow[] = [];
  const counts = [r.critical ? `${r.critical} critical` : '', r.high ? `${r.high} high` : ''].filter(Boolean).join(' and ');
  if (counts) rows.push({ id: 'advisories', text: `${counts} security ${r.critical + r.high === 1 ? 'advisory' : 'advisories'} to look at`, href: HREF.advisories, tone: r.critical ? 'urgent' : 'action' });
  if (!r.ok) rows.push({ id: 'advisories-failed', text: 'The last security check did not finish', detail: `It ran on ${dayOf(r.at)}.`, href: HREF.advisories, tone: 'watch' });
  else if (now - Date.parse(r.at) > ADVISORIES_STALE) rows.push({ id: 'advisories-stale', text: `The weekly security check last ran on ${dayOf(r.at)}`, href: HREF.advisories, tone: 'watch' });
  return rows;
}

function daydreams(r: NonNullable<Reads['daydreams']>): NeedsRow[] {
  const parts = [r.checks ? plural(r.checks, 'fact check to decide', 'fact checks to decide') : '', r.toRate ? plural(r.toRate, 'daydream note to rate', 'daydream notes to rate') : ''].filter(Boolean);
  return parts.length ? [{ id: 'daydreams', text: parts.join(', '), href: HREF.daydreams, tone: r.checks ? 'action' : 'watch' }] : [];
}

const ORDER: Tone[] = ['urgent', 'action', 'watch'];

export function needsYou(reads: Reads, now = Date.now()): { rows: NeedsRow[]; checked: string[] } {
  const rows: NeedsRow[] = [];
  if (reads.connections) rows.push(...connections(reads.connections, now));
  if (reads.services?.down.length) rows.push({ id: 'services', text: `${someOf(reads.services.down)} ${reads.services.down.length === 1 ? 'is' : 'are'} down`, detail: 'An outside service the site depends on.', href: HREF.services, tone: 'urgent' });
  if (reads.workflows) rows.push(...workflows(reads.workflows));
  if (reads.advisories) rows.push(...advisories(reads.advisories, now));
  if (reads.requests?.names.length) rows.push({ id: 'requests', text: reads.requests.names.length === 1 ? `${reads.requests.names[0]} is asking to join` : `${reads.requests.names.length} people are asking to join`, detail: reads.requests.names.length > 1 ? someOf(reads.requests.names) : undefined, href: HREF.requests, tone: 'action' });
  if (reads.responses?.held) rows.push({ id: 'responses', text: plural(reads.responses.held, 'response is waiting to be published', 'responses are waiting to be published'), href: HREF.responses, tone: 'action' });
  if (reads.daydreams) rows.push(...daydreams(reads.daydreams));

  const keys = Object.keys(HREF) as (keyof Reads)[];
  for (const k of keys) {
    if (reads[k] === null) rows.push({ id: `${k}-unread`, text: `Could not read ${NAMES[k]}`, detail: 'So this list may be missing something.', href: HREF[k], tone: 'watch' });
  }
  // Stable: within a tone the order above stands.
  rows.sort((a, b) => ORDER.indexOf(a.tone) - ORDER.indexOf(b.tone));
  return { rows, checked: keys.filter((k) => reads[k] !== null).map((k) => NAMES[k]) };
}
