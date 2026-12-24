// The admin menu, in one place: the top bar, the tabs under it, the overview at
// /admin and the search box in the site map are all drawn from ADMIN_SECTIONS.
//
// Sections are how pages are FILED, not where they live. Change a label or a
// section freely. Change an address only when two pages merge, and then add a
// 308 to ADMIN_ROUTE_REDIRECTS below: connector fix links, jkai's tool messages,
// old WhatsApp summaries, SR-Health and SR-Jkai-Core all hold admin addresses.

export type AdminNavItem = {
  /** The page's one name: its tab, its heading and its browser title. */
  label: string;
  href: string;
  /** What the page is for, in one plain sentence. Read on the overview. */
  blurb: string;
  /** Its tabs that were pages once, so typing the old name still finds them. */
  tabs?: { label: string; href: string }[];
};

export type AdminSection = {
  id: string;
  label: string;
  /** The first item's address, so the section and its first tab agree. */
  href: string;
  /** The tabs. Empty for the overview, which is a page of its own. */
  items: AdminNavItem[];
  /**
   * Pages on the same subject that live outside /admin. On the overview and in
   * search, never in the tabs: those pages wear a different bar.
   */
  elsewhere: AdminNavItem[];
};

const section = (id: string, label: string, items: AdminNavItem[], elsewhere: AdminNavItem[] = []): AdminSection => ({
  id,
  label,
  href: items[0].href,
  items,
  elsewhere,
});

export const ADMIN_SECTIONS: AdminSection[] = [
  { id: 'overview', label: 'Overview', href: '/admin', items: [], elsewhere: [] },
  section(
    'design',
    'Design',
    [
      { label: 'Studio', href: '/admin/estate/design-system/studio', blurb: 'Change how one page, or every page, looks.' },
      { label: 'Progress', href: '/admin/estate/design-system', blurb: 'Which pages are not on the design system yet.' },
    ],
    [
      { label: 'Parts', href: '/design', blurb: 'Every part of the design system, day and night.' },
      { label: 'Layouts', href: '/design/layouts', blurb: 'The page layouts to choose from.' },
    ],
  ),
  section(
    'content',
    'Content',
    [
      { label: 'Posts', href: '/admin/content/blog', blurb: 'Write, edit and publish.' },
      { label: 'Responses', href: '/admin/content/comments', blurb: 'What readers wrote, held until you publish it.' },
      { label: 'Front page', href: '/admin/content/hero', blurb: 'The tagline under the title, and how the projects page looks.' },
      { label: 'Writing voice', href: '/admin/content/voice', blurb: 'What every automated writer is told about how you write.' },
      { label: 'Quiz packs', href: '/admin/content/quiz-packs', blurb: 'Questions for quiz night on the TV.' },
    ],
    [
      { label: 'Drive', href: '/drive', blurb: 'Files and pictures.' },
    ],
  ),
  section(
    'connections',
    'Connections',
    [
      { label: 'Status', href: '/admin/connections', blurb: 'Gmail, Whoop and every other account and service, checked while you wait.' },
      // The address is the one Status, the calendar tool and the canvas link to
      // with `?replace=`, and its per-credential endpoints live below it.
      { label: 'Keys', href: '/admin/connections/credentials', blurb: 'Every key and sign-in: OpenRouter, ElevenLabs, search, workflows and other APIs.' },
      { label: 'Scraper', href: '/admin/connections/scraper', blurb: 'The browser that signs in to sites for you.' },
    ],
    [
      { label: 'WhatsApp', href: '/whatsapp/connection', blurb: 'Pair the phone again.' },
      { label: 'Personal data', href: '/jkai/sources', blurb: 'The feeds about you, what each brings in, and their switches.' },
      { label: 'Evidence', href: '/jkai/activity', blurb: 'What the site believes you did, and why.' },
    ],
  ),
  section(
    'engines',
    'Engines',
    [
      { label: 'Running now', href: '/admin/ops/live', blurb: 'Background jobs, schedules and what each did last.' },
      { label: 'Models', href: '/admin/ai/models', blurb: 'The model everything uses, the ones to pick from, and routing: which answers which kind of question.', tabs: [{ label: 'Routing', href: '/admin/ai/models?tab=routing' }] },
      { label: 'Tools', href: '/admin/ai/tools', blurb: 'What jkai and the workflows can do, the APIs they can call, what gets called and what fails, and approvals.', tabs: [{ label: 'APIs', href: '/admin/ai/tools?tab=apis' }, { label: 'Tool usage', href: '/admin/ai/tools?tab=calls' }, { label: 'Approvals', href: '/admin/ai/tools?tab=approvals' }] },
      { label: 'Datastore', href: '/admin/ai/datastore', blurb: 'The collections that jkai and workflows keep.' },
    ],
    [
      { label: 'jkai', href: '/jkai', blurb: 'Ask, plan and get things done.' },
      { label: 'Workflows', href: '/jkai/canvas', blurb: 'Jobs that run themselves.' },
      { label: 'Daydreams', href: '/jkai/daydreams', blurb: 'What the site noticed while idle.' },
      { label: 'Improvement', href: '/jkai/develop/improvement', blurb: 'What the nightly run made, and whether it is used.' },
      { label: 'Workflow doctor', href: '/jkai/develop/doctor', blurb: 'What broke overnight, and what was done about it.' },
      { label: 'Prompts', href: '/jkai/prompts', blurb: 'What each part of jkai is told.' },
      { label: 'Data access', href: '/jkai/settings/data-access', blurb: 'What jkai may read about you.' },
      { label: 'Codegraph', href: '/jkai/codegraph', blurb: 'What the agents have learned about the code.' },
    ],
  ),
  section('usage', 'Usage', [
    { label: 'Spend', href: '/admin/ops/costs', blurb: 'What the models cost, by job, model and day, and the run log: every call, under what caused it.', tabs: [{ label: 'Run log', href: '/admin/ops/costs?tab=runs' }] },
    { label: 'Web search', href: '/admin/ops/tavily', blurb: 'What was searched for, by which job, and what is left.' },
  ]),
  section(
    'estate',
    'Estate',
    [
      // /admin/estate keeps its address: HostStatusStrip and the estate's own
      // inventory both name it.
      { label: 'Estate map', href: '/admin/estate', blurb: 'Every machine, app and address, and what guards it.' },
      { label: 'Security', href: '/admin/access/security', blurb: 'What each machine blocks and allows, and advisories: the known holes in what is running.', tabs: [{ label: 'Advisories', href: '/admin/access/security?tab=advisories' }] },
    ],
    [
      { label: 'On the way', href: '/releases/work', blurb: 'Ask for a change, and follow it until it is live.' },
      { label: 'Ideas', href: '/releases/ideas', blurb: 'What might be done to the site, waiting for your yes or no.' },
      { label: 'Shipped', href: '/releases', blurb: 'Every release, and what was in it.' },
      { label: 'What it cost', href: '/releases/cost', blurb: 'What the work behind the releases would have cost.' },
      { label: 'Repositories', href: '/releases/repositories', blurb: 'Every repository, its size and its spend.' },
    ],
  ),
  section('people', 'People', [
    { label: 'People', href: '/admin/access', blurb: 'Who can sign in, and what each of them may do.' },
    // The app's notices and the phone itself hold this address; /admin/access/devices redirects here.
    { label: 'Devices', href: '/admin/access/app', blurb: 'Every phone with the app and the build it runs, and the TVs for a games night.', tabs: [{ label: 'TVs', href: '/admin/access/app?tab=tvs' }] },
    { label: 'Share links', href: '/admin/access/shares', blurb: 'Every link you have handed out, and who opened it.' },
  ]),
];

const clean = (path: string): string => (path.length > 1 ? path.replace(/\/+$/, '') : path);

/**
 * The menu page a path belongs to, and its section: the longest item address
 * that is the path or a parent of it. So one tab lights, always, and a section
 * can hold pages at any address.
 */
export function placeOf(
  path: string,
  sections: readonly AdminSection[] = ADMIN_SECTIONS,
): { section: AdminSection; item: AdminNavItem | null } | null {
  const at = clean(path);
  let best: { section: AdminSection; item: AdminNavItem } | null = null;
  for (const s of sections) {
    for (const item of s.items) {
      if (at !== item.href && !at.startsWith(`${item.href}/`)) continue;
      if (!best || item.href.length > best.item.href.length) best = { section: s, item };
    }
  }
  if (best) return best;
  const own = sections.find((s) => s.items.length === 0 && s.href === at);
  return own ? { section: own, item: null } : null;
}

export function activeSection(path: string, sections?: readonly AdminSection[]): AdminSection | undefined {
  return placeOf(path, sections)?.section;
}

/**
 * The sections a visitor may open. `reach` is null for the owner (everything);
 * for an admin-showcase visitor it is the pages their grants open
 * (`reachablePages`), so the strip offers exactly those, each section leading
 * to its first reachable page, and a section with none is not offered at all.
 */
export function reachableSections(reach: readonly string[] | null): AdminSection[] {
  if (!reach) return ADMIN_SECTIONS;
  const can = new Set(reach);
  const out: AdminSection[] = [];
  for (const s of ADMIN_SECTIONS) {
    const items = s.items.filter((i) => can.has(i.href));
    const elsewhere = s.elsewhere.filter((i) => can.has(i.href));
    if (items.length > 0) out.push({ ...s, href: items[0].href, items, elsewhere });
    else if (s.items.length === 0 && can.has(s.href)) out.push(s);
  }
  return out;
}

/** Every page the menu knows, with the section it is filed under. */
export function adminPages(sections: readonly AdminSection[] = ADMIN_SECTIONS): (AdminNavItem & { section: string; inAdmin: boolean })[] {
  return sections.flatMap((s) => [
    ...s.items.map((i) => ({ ...i, section: s.label, inAdmin: true })),
    ...s.elsewhere.map((i) => ({ ...i, section: s.label, inAdmin: false })),
  ]);
}

/** The pages a typed line finds: every word begins a word of the name, the section, the blurb or the address. */
export function findPages(sections: readonly AdminSection[], query: string): AdminSection[] {
  const typed = words(query);
  if (!typed.length) return [...sections];
  const hit = (s: AdminSection) => (i: AdminNavItem) => {
    const all = words(`${s.label} ${i.label} ${i.blurb} ${i.href}`);
    return typed.every((t) => all.some((w) => w.startsWith(t)));
  };
  return sections
    .map((s) => ({ ...s, items: s.items.filter(hit(s)), elsewhere: s.elsewhere.filter(hit(s)) }))
    .filter((s) => s.items.length + s.elsewhere.length > 0);
}
const words = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// Old → new page URLs. Longest keys are matched first in hooks.server.ts so that
// e.g. /admin/agent/config (→ ai/config) wins over /admin/agent (→ ops/agent).
export const ADMIN_ROUTE_REDIRECTS: Record<string, string> = {
  '/admin/blog': '/admin/content/blog',
  '/admin/hero': '/admin/content/hero',
  // Connections folded from eight pages to three (2026-12-24). Three pages of
  // keys became Keys; Gmail and Health sync became rows that open on Status;
  // the source switches went to the sources themselves. What the API register
  // said about services and operations is on Tools, at ?tab=apis: this map can
  // only send an address to one place, and most links to it were about a key.
  '/admin/ai/keys': '/admin/connections/credentials',
  '/admin/ai/apis': '/admin/connections/credentials',
  '/admin/connections/gmail': '/admin/connections',
  '/admin/connections/health': '/admin/connections',
  '/admin/connections/catalog': '/jkai/sources',
  '/admin/health': '/admin/connections',
  '/admin/files': '/drive',
  '/admin/connections/files': '/drive',
  '/admin/gmail': '/admin/connections',
  '/admin/scraper': '/admin/connections/scraper',
  '/admin/integrations': '/admin/connections/credentials',
  '/admin/keys': '/admin/connections/credentials',
  '/admin/models': '/admin/ai/models',
  '/admin/tools': '/admin/ai/tools',
  // Engines folded from seven tabs to four (2026-12-24): each of these is a tab
  // on the page that took it, and the hook adds an old query after the `?`.
  '/admin/ops/tool-usage': '/admin/ai/tools?tab=calls',
  '/admin/ai/approvals': '/admin/ai/tools?tab=approvals',
  '/admin/jkai-approvals': '/admin/ai/tools?tab=approvals',
  '/admin/ai/model-routing': '/admin/ai/models?tab=routing',
  // The assistant config page is gone (2026-09-17). It wrote agent_settings
  // 'system_prompt' and 'memory', and NOTHING in the codebase ever read either
  // key — a settings page for a setting that did not exist. The live jkai prompt
  // stack is assembled in $lib/jkai/prompt.ts and never consulted this table.
  // The two rows are left in place, and the table stays declared in schema.ts:
  // removing a declaration makes drizzle-kit want to DROP the table, and a drop
  // paired with any future CREATE is read as a rename, which needs a TTY that CI
  // does not have.
  '/admin/agent/config': '/admin/connections/credentials',
  '/admin/ai/config': '/admin/connections/credentials',
  // Usage, Estate and People each lost a tab (2026-12-24) to the page beside it.
  '/admin/agent/actions': '/admin/ops/costs?tab=runs',
  '/admin/ops/actions': '/admin/ops/costs?tab=runs',
  '/admin/ops/advisories': '/admin/access/security?tab=advisories',
  // Printed on every unlinked TV, so this one is typed by hand.
  '/admin/access/tvs': '/admin/access/app?tab=tvs',
  '/admin/agent/costs': '/admin/ops/costs',
  // The agent console and its task board are gone (2026-09-17). They read
  // agent_tasks and agent_activity, and after the external-agent API under
  // /api/agent was deleted neither table had a writer left anywhere in the
  // codebase — both have held zero rows in production for their whole life.
  // These four keys point straight at Live rather than through the dead URLs,
  // so an old bookmark costs one 308 and not two.
  '/admin/agent/tasks': '/admin/ops/live',
  '/admin/agent': '/admin/ops/live',
  '/admin/ops/agent': '/admin/ops/live',
  '/admin/ops/tasks': '/admin/ops/live',
  '/admin/pulse': '/admin/ops/live',
  // The release console folded into /releases (2026-09-07), the same way the
  // admin files page folded into /drive: one page serving the owner the full
  // log and an anonymous reader the public record, rather than two pages two
  // redesigns apart at different addresses.
  '/admin/ops/releases': '/releases',
  // The changelog followed the release console into /releases (2026-09-17), the
  // fourth page to make this move after /health, /drive and the console itself.
  // Its session timeline and its grouping of related changes are band D there,
  // joined to releases on PULL-REQUEST NUMBER — the only key that survives the
  // data (branch is latched at session start so every session says 'master';
  // transcript SHAs are pre-squash and matched master 0 times in 105; the
  // Claude-Session trailer spans up to 107 commits).
  //
  // The ingest pipeline is untouched: the homeserv cron and the SessionEnd hook
  // still POST to /api/claude-changelog/ingest, which now also stores the PR
  // numbers the parser extracts.
  '/admin/ops/claude-changelog': '/releases',
  // The architecture map folded into /admin/estate. topology.ts — 107 hand-written lines describing 16 nodes, none
  // of them an extracted app, against a VPS running 30 containers — is gone; the
  // map draws the generated model instead.
  '/admin/ops/architecture': '/admin/estate',
  // The self-improvement and workflow-doctor control pages folded into their
  // ledgers on /jkai/develop (2026-10-02), as owner-only controls. Past
  // WhatsApp summaries link the old addresses; a `#run-<id>` fragment survives
  // the 308 and opens that run on the ledger.
  '/admin/ai/improvement': '/jkai/develop/improvement',
  '/admin/ai/doctor': '/jkai/develop/doctor',
  // WhatsApp left admin for its own place in the Life room (2026-12-21).
  '/admin/connections/whatsapp/contacts': '/whatsapp',
  '/admin/connections/whatsapp': '/whatsapp/connection',
  '/admin/deepdive': '/admin/connections/credentials',
  '/admin/login': '/login?callbackUrl=/admin',
};

/** Resolve an old admin path to its new home, preserving any sub-path + query. Longest prefix wins. */
export function resolveAdminRedirect(pathname: string): string | null {
  const keys = Object.keys(ADMIN_ROUTE_REDIRECTS).sort((a, b) => b.length - a.length);
  for (const old of keys) {
    if (pathname === old) return ADMIN_ROUTE_REDIRECTS[old];
    if (pathname.startsWith(old + '/')) {
      // A page that became a tab has nothing below it; a trailing slash would end up inside the query.
      if (ADMIN_ROUTE_REDIRECTS[old].includes('?')) return ADMIN_ROUTE_REDIRECTS[old];
      return ADMIN_ROUTE_REDIRECTS[old] + pathname.slice(old.length);
    }
  }
  return null;
}
