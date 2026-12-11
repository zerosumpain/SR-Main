// The owner's share ledger (/admin/access/shares), the pure half: the URL each
// kind of link opens, where a visitor came from in words, and a link's opens
// as a daily series. The database half is ./ledger.server. Pinned by
// ledger.test.ts.

export type LedgerKind = 'project' | 'file' | 'activity' | 'research' | 'route' | 'conversation' | 'deck';

export const KIND_LABEL: Record<LedgerKind, string> = {
  project: 'Project',
  file: 'Drive file',
  activity: 'Activity',
  research: 'Research',
  route: 'Live walk',
  conversation: 'JKAI chat',
  deck: 'Deck',
};

export type LinkStatus = 'live' | 'expired' | 'revoked' | 'ended' | 'retired';

export interface LedgerVisitor {
  /** "Browser 3": the order this visitor first came in, per link. Null for a previewer or bot. */
  browser: number | null;
  network: string | null;
  agent: string | null;
  country: string | null;
  opens: number;
  firstSeen: string;
  lastSeen: string;
}

export interface LedgerLink {
  kind: LedgerKind;
  kindLabel: string;
  id: string;
  /** What the link opens, in words: the project, file, outing, research topic, walk or chat. */
  title: string;
  /** Where the owner manages the thing shared, when there is a page for it. */
  manageHref: string | null;
  /** The owner's own note on the link ("DfE team"). */
  label: string | null;
  /** Extra facts: "asks for a password", "pack: dfe", "trims 200 m". */
  notes: string[];
  /** The full working address, or null when the token was never sealed (or no open key here). */
  url: string | null;
  /** The address with the token elided, always. */
  shape: string;
  /** Why `url` is null, when it is. */
  urlMissing: string | null;
  status: LinkStatus;
  createdBy: string | null;
  createdAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  /** The link's own counter: every open since it was minted, previews included, before the open log existed too. */
  useCount: number | null;
  lastUsedAt: string | null;
  opens: {
    /** Opens in the log, people only. */
    people: number;
    /** Link previewers (WhatsApp, Slack…) and bots, which are not people. */
    automated: number;
    browsers: number;
    networks: number;
    countries: string[];
    firstOpen: string | null;
    lastOpen: string | null;
    series: { day: string; opens: number }[];
    sources: { label: string; hosts: string[]; count: number }[];
    previews: { label: string; count: number }[];
    pages: { label: string; count: number }[];
    visitors: LedgerVisitor[];
    likelyForwarded: boolean;
  };
}

/**
 * The full address a link opens, from its raw token. `base` is the project's
 * own address (a project's card href, or its own domain); the others are the
 * fixed routes each application serves. Null for a kind with no live route.
 */
export function shareUrl(kind: LedgerKind, origin: string, token: string, base?: string | null): string | null {
  const o = origin.replace(/\/+$/, '');
  const t = encodeURIComponent(token);
  switch (kind) {
    case 'project': {
      const target = base && /^https?:\/\//.test(base) ? base : `${o}${base ?? ''}`;
      return `${target}${target.includes('?') ? '&' : '?'}t=${t}`;
    }
    case 'file':
      return `${o}/api/file-shares/${t}/download`;
    case 'activity':
      return `${o}/health/shared/${t}`;
    case 'research':
      return `${o}/deepdive/share/${t}`;
    case 'route':
      return `${o}/follow/${t}`;
    case 'conversation':
      return `${o}/jkai/shared/${t}`;
    case 'deck':
      return null;
  }
}

/** The shape of a link whose token cannot be shown: where it goes, with the token elided. */
export function urlShape(kind: LedgerKind, origin: string, base?: string | null): string {
  return (shareUrl(kind, origin, 'TOKEN', base) ?? `${origin.replace(/\/+$/, '')}/decks/…`).replace('TOKEN', '…');
}

export function linkStatus(
  row: { revokedAt: Date | null; expiresAt: Date | null; endedAt?: Date | null; retired?: boolean },
  now: Date,
): LinkStatus {
  if (row.retired) return 'retired';
  if (row.revokedAt) return 'revoked';
  if (row.endedAt) return 'ended';
  if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) return 'expired';
  return 'live';
}

/** Known referring hosts, by suffix, in words. */
const SOURCES: [RegExp, string][] = [
  [/(^|\.)mail\.google\.com$/, 'Gmail'],
  [/(^|\.)(outlook\.(live|office|office365)\.com|outlook\.com)$/, 'Outlook'],
  [/(^|\.)mail\.yahoo\.com$/, 'Yahoo Mail'],
  [/(^|\.)web\.whatsapp\.com$|(^|\.)whatsapp\.com$/, 'WhatsApp'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'LinkedIn'],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, 'X'],
  [/(^|\.)(facebook\.com|fb\.me|messenger\.com)$/, 'Facebook'],
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)(slack\.com|slack-redir\.net)$/, 'Slack'],
  [/(^|\.)teams\.(microsoft|live)\.com$/, 'Teams'],
  [/(^|\.)(discord\.com|discordapp\.com)$/, 'Discord'],
  [/(^|\.)(telegram\.org|t\.me)$/, 'Telegram'],
  [/(^|\.)(reddit\.com)$/, 'Reddit'],
  [/(^|\.)(google\.[a-z.]+)$/, 'Google'],
  [/(^|\.)(bing\.com|duckduckgo\.com)$/, 'Search'],
  [/(^|\.)github\.com$/, 'GitHub'],
  [/(^|\.)notion\.(so|site)$/, 'Notion'],
  [/(^|\.)claude\.ai$/, 'Claude'],
  [/(^|\.)chatgpt\.com$/, 'ChatGPT'],
];

/** The site's own hosts: a referrer here means the visitor moved within the link. */
export const OWN_HOSTS = /(^|\.)(strangeramblings\.com|data-spine\.com)$|^(localhost|100\.\d+\.\d+\.\d+)$/;

export const NO_REFERRER = 'No referrer';
export const WITHIN_SITE = 'Moving between its pages';

/**
 * Where a visitor came from, in words. No referrer is common and honest:
 * apps (WhatsApp, Messages, Mail), a typed or pasted address, and many
 * privacy settings send none, so it is shown as such rather than as "direct".
 */
export function sourceLabel(host: string | null): string {
  if (!host) return NO_REFERRER;
  if (OWN_HOSTS.test(host)) return WITHIN_SITE;
  for (const [pattern, name] of SOURCES) if (pattern.test(host)) return name;
  return host.replace(/^www\./, '');
}

const DAY_MS = 86_400_000;

/** The UTC day a moment falls on, as YYYY-MM-DD. */
export function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * A link's opens per day over the last `days` days ending today (UTC), oldest
 * first, zeros filled. `counts` is day → opens, as the database groups them.
 */
export function dailySeries(counts: Map<string, number>, now: Date, days: number): { day: string; opens: number }[] {
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const out: { day: string; opens: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = dayKey(new Date(end - i * DAY_MS));
    out.push({ day, opens: counts.get(day) ?? 0 });
  }
  return out;
}

/** Tally labels, most first, ties by name. */
export function tally(labels: Iterable<string>): { label: string; count: number }[] {
  const m = new Map<string, number>();
  for (const l of labels) m.set(l, (m.get(l) ?? 0) + 1);
  return [...m.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
