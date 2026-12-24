/**
 * Which admin pages and sections want looking at. The same rows as "Needs you"
 * on the overview, filed under the page each one is put right on, so the menu
 * and the list cannot disagree. PURE, and owner only: the layout sends nothing
 * to anyone else.
 */
import { adminPages, type AdminNavItem, type AdminSection } from '$lib/nav/admin-nav';
import type { NeedsRow, Tone } from '$lib/today/site-needs';

/** `count` is things to do. Nought means only something worth a glance, drawn as a dot. */
export interface Mark {
  count: number;
  tone: Tone;
}
/** By page address. `/admin` holds what has no page of its own. */
export type Attention = Record<string, Mark>;

const RANK: Tone[] = ['urgent', 'action', 'watch'];
const KNOWN = adminPages().map((p) => p.href).sort((a, b) => b.length - a.length);

/** The menu page a row is put right on. A fix that is on another site counts under Connections. */
function pageOf(row: NeedsRow): string {
  const path = row.href.split(/[?#]/)[0];
  const known = KNOWN.find((h) => path === h || path.startsWith(`${h}/`));
  return known ?? (/^connections?-/.test(row.id) ? '/admin/connections' : '/admin');
}

function join(marks: readonly Mark[]): Mark | null {
  if (!marks.length) return null;
  return {
    count: marks.reduce((n, m) => n + m.count, 0),
    tone: RANK.find((t) => marks.some((m) => m.tone === t)) ?? 'watch',
  };
}

export function attentionOf(rows: readonly NeedsRow[]): Attention {
  const out: Attention = {};
  for (const row of rows) {
    const at = pageOf(row);
    const one: Mark = { count: row.tone === 'watch' ? 0 : 1, tone: row.tone };
    out[at] = join(out[at] ? [out[at], one] : [one])!;
  }
  return out;
}

/** Everything under one section, its pages outside admin included. */
export function sectionMark(section: AdminSection, attention: Attention): Mark | null {
  if (!section.items.length) return attention[section.href] ?? null;
  return join([...section.items, ...section.elsewhere].flatMap((i) => attention[i.href] ?? []));
}

/** The whole of admin, for the way in to the overview, where all of it is listed. */
export const totalMark = (attention: Attention): Mark | null => join(Object.values(attention));

/** Pages outside admin that want looking at. Without these a lit section could have no lit tab. */
export const litElsewhere = (section: AdminSection, attention: Attention): AdminNavItem[] =>
  section.elsewhere.filter((i) => attention[i.href]);

/** What the mark says aloud, and on hover. */
export function sayMark(m: Mark): string {
  if (!m.count) return 'worth a look';
  return `${m.count} ${m.count === 1 ? 'thing needs' : 'things need'} you${m.tone === 'urgent' ? ', one or more urgent' : ''}`;
}

