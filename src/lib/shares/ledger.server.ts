// The owner's share ledger (/admin/access/shares), the database half: every
// share link the site has minted, of every kind, with its full address where
// its token was sealed ($lib/shares/seal), what it opens, and who has opened
// it, when, how often and from where (share_open, $lib/shares/opens; and for
// project links, project_share_visit, which goes back to 24 Oct 2026).
//
// OWNER ONLY. This returns working capability URLs. It must never be reached
// by the admin showcase: /admin/access/* is outside the showcase catalogue,
// and the page's load refuses anyone but the owner as well.
//
// Each kind is read on its own and a failure there (a table this database
// lacks, a missing grant) is reported beside the list rather than failing
// the page. Server-only.

import { sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { BOT_LABEL, PREVIEW_LABEL, networkLetter } from '$lib/projects/share-visitor';
import { canOpenSealedTokens, openSealedToken } from './seal';
import {
  KIND_LABEL,
  dailySeries,
  linkStatus,
  shareUrl,
  sourceLabel,
  urlShape,
  type LedgerKind,
  type LedgerLink,
  type LedgerVisitor,
  type LinkStatus,
} from './ledger';

export type { LedgerLink, LedgerVisitor };

/** Days the views-over-time chart covers. */
export const SERIES_DAYS = 90;
/** Visitors listed per link, latest first. */
export const VISITORS_SHOWN = 30;

export interface Ledger {
  links: LedgerLink[];
  /** Kinds that could not be read here, and why. */
  problems: { kind: string; message: string }[];
  /** Whether this host holds the key that opens sealed tokens. */
  canOpen: boolean;
  generatedAt: string;
}

/** A person rather than a link previewer or a bot, in SQL (share-visitor's isAutomated). */
const HUMAN = sql.raw(`(coalesce(agent, '') <> '${BOT_LABEL}' and coalesce(agent, '') not like '${PREVIEW_LABEL} ·%')`);

const iso = (d: Date | string | null | undefined): string | null => (d == null ? null : new Date(d).toISOString());
/** Raw `db.execute` hands timestamps back as strings; the rows here want Dates. */
const date = (d: Date | string | null | undefined): Date | null => (d == null ? null : d instanceof Date ? d : new Date(d));

interface BaseRow {
  kind: LedgerKind;
  id: string;
  title: string;
  manageHref: string | null;
  label: string | null;
  notes: string[];
  token: string | null;
  urlMissing: string | null;
  base?: string | null;
  status: LinkStatus;
  createdBy: string | null;
  createdAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  useCount: number | null;
  lastUsedAt: Date | null;
}

const NOT_SEALED = 'Minted before links were sealed (11 Dec 2026): only its hash is kept.';
const NO_KEY = 'Sealed, but this host has no SHARE_LINK_OPEN_KEY to open it.';
const NO_OPEN = 'Sealed to a different key; it cannot be opened here.';

/** The raw token from a sealed copy, and why not when there is none. */
function unseal(sealed: string | null | undefined, canOpen: boolean): { token: string | null; urlMissing: string | null } {
  if (!sealed) return { token: null, urlMissing: NOT_SEALED };
  if (!canOpen) return { token: null, urlMissing: NO_KEY };
  const token = openSealedToken(sealed);
  return token ? { token, urlMissing: null } : { token: null, urlMissing: NO_OPEN };
}

type Rows<T> = Promise<{ rows: T[] }>;

/** What the ledger needs of a /projects card: its name and where its links point. */
export interface ProjectTarget {
  key: string;
  title: string;
  href: string;
  shareBase?: string;
}

async function projectRows(now: Date, canOpen: boolean, projects: readonly ProjectTarget[]): Promise<BaseRow[]> {
  const cards = new Map(projects.map((c) => [c.key, c]));
  const { rows } = await (db.execute(sql`
    select id, project_key, label, created_by, created_at, expires_at, revoked_at, last_used_at, use_count,
      token_sealed, password_hash is not null as has_password, pack
    from project_share order by created_at desc`) as Rows<Record<string, any>>);
  return rows.map((r) => {
    const card = cards.get(r.project_key);
    const notes: string[] = [];
    if (r.has_password) notes.push('asks for a password');
    if (r.pack) notes.push(`pack: ${r.pack}`);
    return {
      kind: 'project',
      id: r.id,
      title: card?.title ?? r.project_key,
      manageHref: '/projects',
      label: r.label,
      notes,
      ...unseal(r.token_sealed, canOpen),
      base: card?.shareBase ?? card?.href ?? `/projects/${r.project_key}`,
      status: linkStatus({ revokedAt: date(r.revoked_at), expiresAt: date(r.expires_at) }, now),
      createdBy: r.created_by,
      createdAt: date(r.created_at),
      expiresAt: date(r.expires_at),
      revokedAt: date(r.revoked_at),
      useCount: Number(r.use_count),
      lastUsedAt: date(r.last_used_at),
    } satisfies BaseRow;
  });
}

async function fileRows(now: Date, canOpen: boolean): Promise<BaseRow[]> {
  const { rows } = await (db.execute(sql`
    select s.id, s.label, s.created_by, s.created_at, s.expires_at, s.revoked_at, s.last_used_at, s.use_count,
      s.token_sealed, f.name as file_name
    from file_share_token s left join workflow_files f on f.id = s.file_id
    order by s.created_at desc`) as Rows<Record<string, any>>);
  return rows.map((r) => ({
    kind: 'file',
    id: r.id,
    title: r.file_name ?? '(file deleted)',
    manageHref: '/drive',
    label: r.label,
    notes: [],
    ...unseal(r.token_sealed, canOpen),
    status: linkStatus({ revokedAt: date(r.revoked_at), expiresAt: date(r.expires_at) }, now),
    createdBy: r.created_by,
    createdAt: date(r.created_at),
    expiresAt: date(r.expires_at),
    revokedAt: date(r.revoked_at),
    useCount: Number(r.use_count),
    lastUsedAt: date(r.last_used_at),
  }));
}

async function activityRows(now: Date, canOpen: boolean): Promise<BaseRow[]> {
  const { rows } = await (db.execute(sql`
    select s.id, s.activity_id, s.label, s.created_by, s.created_at, s.expires_at, s.revoked_at, s.last_used_at,
      s.use_count, s.token_sealed, s.trim_m, a.name as activity_name, a.start_date_local
    from activity_share_token s left join activities a on a.id = s.activity_id
    order by s.created_at desc`) as Rows<Record<string, any>>);
  return rows.map((r) => ({
    kind: 'activity',
    id: r.id,
    title: r.activity_name ? `${r.activity_name}${r.start_date_local ? ` · ${String(r.start_date_local).slice(0, 10)}` : ''}` : '(activity deleted)',
    manageHref: r.activity_name ? `/health/activities/${encodeURIComponent(r.activity_id)}` : null,
    label: r.label,
    notes: Number(r.trim_m) > 0 ? [`trims ${r.trim_m} m off each end`] : ['whole trace'],
    ...unseal(r.token_sealed, canOpen),
    status: linkStatus({ revokedAt: date(r.revoked_at), expiresAt: date(r.expires_at) }, now),
    createdBy: r.created_by,
    createdAt: date(r.created_at),
    expiresAt: date(r.expires_at),
    revokedAt: date(r.revoked_at),
    useCount: Number(r.use_count),
    lastUsedAt: date(r.last_used_at),
  }));
}

async function researchRows(now: Date, canOpen: boolean): Promise<BaseRow[]> {
  // A research run has one link at a time and keeps no dates or counts of its
  // own for it; the open log is its only history.
  const { rows } = await (db.execute(sql`
    select id, topic, created_at, share_token, share_token_hash, share_token_sealed, principal_id
    from research_session
    where share_token is not null or share_token_hash is not null
    order by created_at desc`) as Rows<Record<string, any>>);
  return rows.map((r) => {
    // A pre-2026-10-02 link was stored in plain text and has not been used since.
    const open = r.share_token ? { token: r.share_token as string, urlMissing: null } : unseal(r.share_token_sealed, canOpen);
    return {
      kind: 'research',
      id: r.id,
      title: r.topic,
      manageHref: `/deepdive/${encodeURIComponent(r.id)}`,
      label: null,
      notes: [
        ...(r.principal_id && r.principal_id !== 'owner' ? [`a household member's run (${r.principal_id})`] : []),
        ...(r.share_token ? ['legacy link, stored in plain text until first used'] : []),
      ],
      ...open,
      status: linkStatus({ revokedAt: null, expiresAt: null }, now),
      createdBy: null,
      createdAt: null,
      expiresAt: null,
      revokedAt: null,
      useCount: null,
      lastUsedAt: null,
    };
  });
}

async function routeRows(now: Date, canOpen: boolean): Promise<BaseRow[]> {
  // A walk's link dies with the walk (its hash is cleared), so an ended walk
  // is listed only when its token was sealed and kept.
  const { rows } = await (db.execute(sql`
    select id, route_name, sport, walker_email, started_at, ended_at, share_expires_at, share_token_hash, share_token_sealed
    from route_session
    where share_token_hash is not null or share_token_sealed is not null
    order by started_at desc`) as Rows<Record<string, any>>);
  return rows.map((r) => ({
    kind: 'route',
    id: r.id,
    title: `${r.route_name} (${r.sport})`,
    manageHref: null,
    label: null,
    notes: [],
    ...unseal(r.share_token_sealed, canOpen),
    status: linkStatus({ revokedAt: null, expiresAt: date(r.share_expires_at), endedAt: date(r.ended_at) }, now),
    createdBy: r.walker_email,
    createdAt: date(r.started_at),
    expiresAt: date(r.share_expires_at),
    revokedAt: null,
    useCount: null,
    lastUsedAt: null,
  }));
}

async function conversationRows(now: Date): Promise<BaseRow[]> {
  // Chat links were never hashed: the token is the stored value, so every one
  // has its full address. 'private' is a link switched off (the token is kept
  // for when it is switched back on).
  const { rows } = await (db.execute(sql`
    select id, title, share_token, share_visibility, created_at, updated_at, principal_id
    from jkai_conversations where share_token is not null
    order by updated_at desc`) as Rows<Record<string, any>>);
  return rows.map((r) => ({
    kind: 'conversation',
    id: r.id,
    title: r.title || '(untitled chat)',
    manageHref: r.principal_id && r.principal_id !== 'owner' ? null : `/jkai?c=${encodeURIComponent(r.id)}`,
    label: null,
    notes: [
      r.share_visibility === 'users' ? 'signed-in people only' : r.share_visibility === 'public' ? 'anyone with the link' : 'switched off',
      ...(r.principal_id && r.principal_id !== 'owner' ? [`a household member's chat (${r.principal_id})`] : []),
    ],
    token: r.share_token,
    urlMissing: null,
    status: r.share_visibility === 'private' ? 'revoked' : linkStatus({ revokedAt: null, expiresAt: null }, now),
    createdBy: null,
    createdAt: date(r.created_at),
    expiresAt: null,
    revokedAt: null,
    useCount: null,
    lastUsedAt: null,
  }));
}

async function deckRows(): Promise<BaseRow[]> {
  // Decks were retired on 2026-10-02; their links answer 410. Listed for the record.
  const { rows } = await (db.execute(sql`
    select s.id, s.label, s.created_by, s.created_at, s.expires_at, s.revoked_at, s.last_used_at, s.use_count, d.title
    from deck_share s left join decks d on d.id = s.deck_id
    order by s.created_at desc`) as Rows<Record<string, any>>);
  return rows.map((r) => ({
    kind: 'deck',
    id: r.id,
    title: r.title ?? '(deck deleted)',
    manageHref: null,
    label: r.label,
    notes: ['decks were retired on 2 Oct 2026; the link answers 410'],
    token: null,
    urlMissing: 'Decks are retired.',
    status: 'retired',
    createdBy: r.created_by,
    createdAt: date(r.created_at),
    expiresAt: date(r.expires_at),
    revokedAt: date(r.revoked_at),
    useCount: Number(r.use_count),
    lastUsedAt: date(r.last_used_at),
  }));
}

type OpenStats = LedgerLink['opens'];

const refKey = (kind: string, ref: string) => `${kind}\u0000${ref}`;

function emptyStats(now: Date): OpenStats {
  return {
    people: 0,
    automated: 0,
    browsers: 0,
    networks: 0,
    countries: [],
    firstOpen: null,
    lastOpen: null,
    series: dailySeries(new Map(), now, SERIES_DAYS),
    sources: [],
    previews: [],
    pages: [],
    visitors: [],
    likelyForwarded: false,
  };
}

/** Every link's open-log numbers, in a handful of queries whatever the number of links. */
async function openStats(now: Date): Promise<Map<string, OpenStats>> {
  const out = new Map<string, OpenStats>();
  const get = (kind: string, ref: string) => {
    const k = refKey(kind, ref);
    let s = out.get(k);
    if (!s) out.set(k, (s = emptyStats(now)));
    return s;
  };

  const [totals, days, sources, previews, pages, visitors] = await Promise.all([
    db.execute(sql`
      select kind, share_ref,
        (count(*) filter (where ${HUMAN}))::int as people,
        (count(*) filter (where not ${HUMAN}))::int as automated,
        (count(distinct visitor_hash) filter (where ${HUMAN}))::int as browsers,
        (count(distinct nullif(network_hash, '')) filter (where ${HUMAN}))::int as networks,
        array_agg(distinct country) filter (where ${HUMAN} and country is not null) as countries,
        min(opened_at) filter (where ${HUMAN}) as first_open,
        max(opened_at) filter (where ${HUMAN}) as last_open
      from share_open group by kind, share_ref`) as Rows<Record<string, any>>,
    db.execute(sql`
      select kind, share_ref, to_char(opened_at at time zone 'UTC', 'YYYY-MM-DD') as day, count(*)::int as opens
      from share_open
      where ${HUMAN} and opened_at >= now() - make_interval(days => ${SERIES_DAYS})
      group by 1, 2, 3`) as Rows<Record<string, any>>,
    db.execute(sql`
      select kind, share_ref, referrer, count(*)::int as n
      from share_open where ${HUMAN} group by 1, 2, 3`) as Rows<Record<string, any>>,
    db.execute(sql`
      select kind, share_ref, agent, count(*)::int as n
      from share_open where not ${HUMAN} group by 1, 2, 3`) as Rows<Record<string, any>>,
    db.execute(sql`
      select kind, share_ref, path, count(*)::int as n
      from share_open where ${HUMAN} and path is not null group by 1, 2, 3`) as Rows<Record<string, any>>,
    // Each visitor per link, numbered in the order they first came; the
    // newest few listed. Project links use project_share_visit instead (below).
    db.execute(sql`
      with v as (
        select kind, share_ref, visitor_hash, ${HUMAN} as human,
          min(opened_at) as first_seen, max(opened_at) as last_seen, count(*)::int as opens,
          (array_agg(agent order by opened_at desc))[1] as agent,
          (array_agg(country order by opened_at desc) filter (where country is not null))[1] as country,
          (array_agg(network_hash order by opened_at))[1] as network_hash
        from share_open where kind <> 'project' and visitor_hash is not null
        group by kind, share_ref, visitor_hash, ${HUMAN}
      ), ranked as (
        select v.*,
          case when human then row_number() over (partition by kind, share_ref, human order by first_seen) end as browser,
          case when human and network_hash <> '' then dense_rank() over (partition by kind, share_ref, human and network_hash <> '' order by network_hash) end as network,
          row_number() over (partition by kind, share_ref order by last_seen desc) as nth
        from v
      )
      select kind, share_ref, browser::int, network::int, agent, country, opens, first_seen, last_seen
      from ranked where nth <= ${VISITORS_SHOWN}
      order by kind, share_ref, last_seen desc`) as Rows<Record<string, any>>,
  ]);

  for (const r of totals.rows) {
    const s = get(r.kind, r.share_ref);
    s.people = Number(r.people);
    s.automated = Number(r.automated);
    s.browsers = Number(r.browsers);
    s.networks = Number(r.networks);
    s.countries = ((r.countries as string[] | null) ?? []).sort();
    s.firstOpen = iso(r.first_open);
    s.lastOpen = iso(r.last_open);
  }
  const dayMaps = new Map<string, Map<string, number>>();
  for (const r of days.rows) {
    const k = refKey(r.kind, r.share_ref);
    const m = dayMaps.get(k) ?? new Map<string, number>();
    m.set(r.day, Number(r.opens));
    dayMaps.set(k, m);
  }
  for (const [k, m] of dayMaps) {
    const [kind, ref] = k.split('\u0000');
    get(kind, ref).series = dailySeries(m, now, SERIES_DAYS);
  }
  const sourceMaps = new Map<string, Map<string, { hosts: Set<string>; count: number }>>();
  for (const r of sources.rows) {
    const k = refKey(r.kind, r.share_ref);
    const m = sourceMaps.get(k) ?? new Map();
    const label = sourceLabel(r.referrer ?? null);
    const e = m.get(label) ?? { hosts: new Set<string>(), count: 0 };
    if (r.referrer) e.hosts.add(r.referrer);
    e.count += Number(r.n);
    m.set(label, e);
    sourceMaps.set(k, m);
  }
  for (const [k, m] of sourceMaps) {
    const [kind, ref] = k.split('\u0000');
    get(kind, ref).sources = [...m.entries()]
      .map(([label, e]) => ({ label, hosts: [...e.hosts].sort(), count: e.count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }
  for (const r of previews.rows) {
    const s = get(r.kind, r.share_ref);
    s.previews.push({ label: r.agent ?? 'Bot', count: Number(r.n) });
    s.previews.sort((a, b) => b.count - a.count);
  }
  for (const r of pages.rows) {
    const s = get(r.kind, r.share_ref);
    s.pages.push({ label: r.path, count: Number(r.n) });
    s.pages.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    if (s.pages.length > 8) s.pages.length = 8;
  }
  for (const r of visitors.rows) {
    get(r.kind, r.share_ref).visitors.push({
      browser: r.browser == null ? null : Number(r.browser),
      network: r.network == null ? null : networkLetter(Number(r.network)),
      agent: r.agent,
      country: r.country,
      opens: Number(r.opens),
      firstSeen: iso(r.first_seen)!,
      lastSeen: iso(r.last_seen)!,
    });
  }
  return out;
}

/**
 * Project links' visitors from project_share_visit, which has counted them
 * since 24 Oct 2026 (the open log only from 11 Dec): its browser and network
 * figures are the fuller ones, so they win for project links.
 */
async function projectVisitors(): Promise<Map<string, Pick<OpenStats, 'browsers' | 'networks' | 'countries' | 'visitors'>>> {
  const out = new Map<string, Pick<OpenStats, 'browsers' | 'networks' | 'countries' | 'visitors'>>();
  const human = sql.raw(`(coalesce(agent, '') <> '${BOT_LABEL}' and coalesce(agent, '') not like '${PREVIEW_LABEL} ·%')`);
  const [totals, rows] = await Promise.all([
    db.execute(sql`
      select share_id,
        (count(distinct visitor_hash) filter (where ${human}))::int as browsers,
        (count(distinct nullif(network_hash, '')) filter (where ${human}))::int as networks,
        array_agg(distinct country) filter (where ${human} and country is not null) as countries
      from project_share_visit group by share_id`) as Rows<Record<string, any>>,
    db.execute(sql`
      with v as (
        select *, ${human} as human,
          min(first_seen) over (partition by share_id, visitor_hash) as visitor_first,
          min(first_seen) over (partition by share_id, network_hash) as network_first
        from project_share_visit
      ), ranked as (
        select v.*,
          case when human then dense_rank() over (partition by share_id, human order by visitor_first, visitor_hash) end as browser,
          case when human and network_hash <> '' then dense_rank() over (partition by share_id, human and network_hash <> '' order by network_first, network_hash) end as network,
          row_number() over (partition by share_id order by last_seen desc, id) as nth
        from v
      )
      select share_id, browser::int, network::int, agent, country, opens, first_seen, last_seen
      from ranked where nth <= ${VISITORS_SHOWN}
      order by share_id, last_seen desc, id`) as Rows<Record<string, any>>,
  ]);
  const get = (id: string) => {
    let s = out.get(id);
    if (!s) out.set(id, (s = { browsers: 0, networks: 0, countries: [], visitors: [] }));
    return s;
  };
  for (const r of totals.rows) {
    const s = get(r.share_id);
    s.browsers = Number(r.browsers);
    s.networks = Number(r.networks);
    s.countries = ((r.countries as string[] | null) ?? []).sort();
  }
  for (const r of rows.rows) {
    get(r.share_id).visitors.push({
      browser: r.browser == null ? null : Number(r.browser),
      network: r.network == null ? null : networkLetter(Number(r.network)),
      agent: r.agent,
      country: r.country,
      opens: Number(r.opens),
      firstSeen: iso(r.first_seen)!,
      lastSeen: iso(r.last_seen)!,
    });
  }
  return out;
}

/** Three or more browsers or networks: the Share panel's "likely forwarded" rule. */
const FORWARDED_AT = 3;

export async function loadLedger(origin: string, projects: readonly ProjectTarget[], now = new Date()): Promise<Ledger> {
  const canOpen = canOpenSealedTokens();
  const problems: Ledger['problems'] = [];
  const kinds: [string, () => Promise<BaseRow[]>][] = [
    ['project', () => projectRows(now, canOpen, projects)],
    ['file', () => fileRows(now, canOpen)],
    ['activity', () => activityRows(now, canOpen)],
    ['research', () => researchRows(now, canOpen)],
    ['route', () => routeRows(now, canOpen)],
    ['conversation', () => conversationRows(now)],
    ['deck', () => deckRows()],
  ];
  const settled = await Promise.all(
    kinds.map(([kind, read]) =>
      read().catch((err: Error) => {
        problems.push({ kind, message: err.message.split('\n')[0].slice(0, 200) });
        return [] as BaseRow[];
      }),
    ),
  );
  const stats = await openStats(now).catch((err: Error) => {
    problems.push({ kind: 'open log', message: err.message.split('\n')[0].slice(0, 200) });
    return new Map<string, OpenStats>();
  });
  const projectSeen = await projectVisitors().catch((err: Error) => {
    problems.push({ kind: 'project visitors', message: err.message.split('\n')[0].slice(0, 200) });
    return new Map<string, Pick<OpenStats, 'browsers' | 'networks' | 'countries' | 'visitors'>>();
  });

  const links: LedgerLink[] = settled.flat().map((r) => {
    let opens = stats.get(refKey(r.kind, r.id)) ?? emptyStats(now);
    const seen = r.kind === 'project' ? projectSeen.get(r.id) : undefined;
    if (seen) opens = { ...opens, ...seen, countries: [...new Set([...opens.countries, ...seen.countries])].sort() };
    opens.likelyForwarded = opens.browsers >= FORWARDED_AT || opens.networks >= FORWARDED_AT;
    const lastOpen = [opens.lastOpen, iso(r.lastUsedAt)].filter(Boolean).sort().pop() ?? null;
    return {
      kind: r.kind,
      kindLabel: KIND_LABEL[r.kind],
      id: r.id,
      title: r.title,
      manageHref: r.manageHref,
      label: r.label,
      notes: r.notes,
      url: r.token ? shareUrl(r.kind, origin, r.token, r.base) : null,
      shape: urlShape(r.kind, origin, r.base),
      urlMissing: r.token ? null : r.urlMissing,
      status: r.status,
      createdBy: r.createdBy,
      createdAt: iso(r.createdAt),
      expiresAt: iso(r.expiresAt),
      revokedAt: iso(r.revokedAt),
      useCount: r.useCount,
      lastUsedAt: lastOpen,
      opens,
    };
  });
  // Most recently opened first; never-opened links by when they were made.
  links.sort((a, b) => (b.lastUsedAt ?? b.createdAt ?? '').localeCompare(a.lastUsedAt ?? a.createdAt ?? ''));
  return { links, problems, canOpen, generatedAt: now.toISOString() };
}
