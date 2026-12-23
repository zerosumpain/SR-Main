/**
 * Single source of truth for the site's top navigation.
 *
 * Modelled on `$lib/components/admin/admin-nav.ts`, which solved this for
 * /admin and is the only nav in the repo that was ever coherent. The site had
 * five other dialects — `.site-nav-bar`, HealthShell, HubHeader, the field
 * study mastheads, and ~65 pages with no chrome at all — each with its own idea
 * of what "up" meant. This file is the one place that answers, for any path:
 *
 *   which section am I in · what are its siblings · what is my parent
 *   · may an anonymous visitor see this · does this route wear chrome at all
 *
 * It is PURE and has no Svelte imports, so it is unit-testable and safe to
 * import from a `+layout.server.ts`. `SiteHeader.svelte` is its only renderer.
 *
 * Two hard rules, both learned from the survey that produced this file:
 *
 *  1. NOTHING here may be derived from the route tree or from
 *     `.github/public-routes.txt`. `/projects` is a public PREFIX, so
 *     `/projects/landgrab` and `/projects/family-life360-history` are
 *     anonymously reachable at the routing layer and gated only inside their
 *     own loads. Both are deliberately absent from every index. A generated nav
 *     resurrects them as visible destinations on a page share-token holders
 *     reach.
 *  2. `ownerOnly` must be derived from BOTH `$lib/auth.ts` PUBLIC_PATHS and
 *     `$lib/server/gate-bypasses.ts` HOOK_EXACT_BYPASSES. `/health` is public
 *     as an exact match only; every `/health/*` child is owner-gated.
 */

export type NavItem = {
  label: string;
  href: string;
  /** Hidden from signed-out visitors. Every cell they see must be reachable. */
  ownerOnly?: boolean;
  /** Custom active test; defaults to exact-or-prefix on href. */
  match?: (path: string) => boolean;
  /**
   * A cell that opens a menu. The cell itself still links to `href`; hovering
   * it (or its caret, on a touch screen) offers these as well — the jkai family
   * that has no section strip of its own on a site page.
   */
  children?: NavItem[];
  /** A short line under the label in a menu ("Plan the days away"). */
  meta?: string;
  /** Served by another app behind the same host: a full page load, not a client route. */
  external?: boolean;
};

export type NavSection = {
  id: string;
  /** The name that sits in the header's section cell. */
  label: string;
  /** Where the section cell — and every child's back link — points. */
  rootHref: string;
  match: (path: string) => boolean;
  /** Sub-nav cells. Empty = the section renders no second strip. */
  items: NavItem[];
  ownerOnly?: boolean;
  /**
   * The family ABOVE this one, for sections that are themselves a sub-section.
   * `/jkai/intel` is a section in its own right (three surfaces of its own) but
   * its way out is `/jkai`, not the home icon. Omitted on a top-level section,
   * where the home icon IS the answer and a second back cell is noise.
   */
  parent?: string;
};

/** Prefix helper — exact match, or a genuine path segment beneath it. */
function under(prefix: string, path: string): boolean {
  return path === prefix || path.startsWith(prefix + '/');
}

/**
 * Routes that deliberately wear no shared header, each with the reason it
 * cannot. Checked by `wearsSharedChrome()`; a route added here must carry a
 * comment saying WHY, because the default is that every page gets the bar.
 */
export const CHROME_EXCLUSIONS: { prefix: string; exact?: boolean; why: string }[] = [
  {
    prefix: '/jkai/run',
    why: 'A `+page@.svelte` that resets to the ROOT layout on purpose — an 820px utility window beside the chat. It is the one route that exists to have no chrome.',
  },
  {
    prefix: '/capture',
    why: 'A separate installable PWA with its own service worker and manifest, on a Tailwind gray shell rather than SR tokens. A site strip would be SW-cached and advertise routes unreachable offline.',
  },
  {
    prefix: '/login',
    why: 'The auth gate’s own destination. Every owner-only cell on it bounces straight back here.',
  },
  { prefix: '/auth-error', why: 'The auth gate’s failure page — same reason as /login.' },
  {
    prefix: '/games',
    why: 'TV boards for family games (`/games/<game>`), cast to a television across the room: a full-viewport 16:9 stage with no pointer and no login, so every cell on a nav bar would be a dead end.',
  },
  {
    prefix: '/deepdive/share',
    why: 'A full-viewport research desk — `position: fixed; inset: 0` declared on both the host and ResearchDesk’s own shell — already wearing CommandBar.',
  },
];

/*
 * `/jkai/shared/[token]` used to be carved out here: it is the one anonymous
 * surface under /jkai, and it inherited the hub masthead, which showed whoever
 * held the share link the day's token spend, the OpenRouter credit balance and
 * the Codex quota. That is fixed at the source instead — the page is now a
 * `+page@.svelte` that resets to the root layout, the way /jkai/run does — so
 * it wears the ordinary bar like everything else.
 */

/** Suffix-matched carve-outs: full-viewport surfaces. */
const EXCLUDED_SUFFIXES = [
  '/desk', // research desk — fixed inset:0, already wears CommandBar
];

export function wearsSharedChrome(path: string): boolean {
  if (EXCLUDED_SUFFIXES.some((s) => path.endsWith(s))) return false;
  return !CHROME_EXCLUSIONS.some((x) => (x.exact ? path === x.prefix : under(x.prefix, path)));
}

/**
 * The jkai cell: the assistant, one tap from every bar. It used to carry a
 * menu (Daydreams, Trips, Wish list) because those had no cell of their own on
 * a site page; they are filed in ROOMS now, so the cell is a plain link again.
 * Every nav bar renders it through `JkaiMenu.svelte`.
 */
export const JKAI_ITEM: NavItem = {
  label: 'jkai',
  href: '/jkai',
  ownerOnly: true,
  match: (p) => under('/jkai', p),
};

/**
 * The WildMind cell: the valley simulation, open to anyone, on the main bar.
 *
 * WildMind is a separate app behind `/wildmind`, so none of this is a route
 * here and every link is `external`. Both rows carry `?watch=1`, which that
 * app serves as an observer's page whoever is signed in — the owner included.
 * A link on a public bar must not be a way to steer the simulation, or to read
 * what only the owner may; the app enforces that, the mark asks for it.
 */
export const WILDMIND_ITEM: NavItem = {
  label: 'WildMind',
  href: '/wildmind/brain?watch=1',
  external: true,
  match: () => false,
  children: [
    {
      label: 'WildMind Engine',
      href: '/wildmind/brain?watch=1',
      meta: 'The game brain, working live',
      external: true,
      match: () => false,
    },
    {
      label: 'WildMind Watcher',
      href: '/wildmind/?watch=1',
      meta: 'Watch the valley and its figures',
      external: true,
      match: () => false,
    },
  ],
};

/**
 * The rooms — every destination on the site, filed by what you came to do.
 *
 * The strip this replaces (`SITE_ITEMS` as a hand-kept list) was in arrival
 * order: Projects, Writing, Health, Shipped, Home, News, Research, Drive, with
 * Trips and the Wish list parked under the jkai cell and Admin on no bar at
 * all. A room is not a page and has no URL; it is a cell that opens a menu.
 *
 * Both orders are FIXED — rooms run from the most public to the most internal,
 * and a room's items never reorder — so a position can be learned.
 *
 * A path belongs to the FIRST room with an item that matches it, so an item
 * whose prefix holds another room's item says so in its `match` (House is
 * /home without the wish list; Admin is /admin without the editor).
 */
export type NavRoom = {
  id: string;
  /** Four letters: five of them, the home icon and jkai fit a phone. */
  label: string;
  /** The line that heads the room's menu. */
  blurb: string;
  /** The poster colour its tile in the menu is painted (sr-grounds.css). */
  ground: 'orange' | 'olive' | 'pale' | 'cream' | 'petrol';
  items: NavItem[];
};

export const ROOMS: NavRoom[] = [
  {
    id: 'show',
    label: 'Show',
    blurb: 'What the world sees',
    ground: 'orange',
    items: [
      { label: 'Projects', href: '/projects', meta: 'Studies and builds' },
      { label: 'Writing', href: '/blog', meta: 'The blog' },
      { label: 'Now', href: '/now', meta: 'Live figures from the site and me' },
      {
        label: 'Editor',
        href: '/admin/content/blog',
        ownerOnly: true,
        meta: 'Drafts, hero, voice',
        match: (p) => under('/admin/content', p),
      },
    ],
  },
  {
    id: 'life',
    label: 'Life',
    blurb: 'Body, house, plans',
    ground: 'olive',
    items: [
      { label: 'Health', href: '/health', meta: 'Training and recovery' },
      {
        label: 'House',
        href: '/home',
        ownerOnly: true,
        meta: 'Who is in, what the house heard',
        match: (p) => under('/home', p) && !under('/home/wishlist', p),
      },
      { label: 'Trips', href: '/trips', ownerOnly: true, meta: 'Plan the days away' },
      { label: 'Wish list', href: '/home/wishlist', ownerOnly: true, meta: 'Things to buy, watched for a price' },
      { label: 'WhatsApp', href: '/whatsapp', ownerOnly: true, meta: 'jkai in your group chats' },
    ],
  },
  {
    id: 'know',
    label: 'Know',
    blurb: 'What came in, what is known',
    ground: 'pale',
    items: [
      { label: 'News', href: '/news', ownerOnly: true, meta: 'The feed' },
      { label: 'Daydreams', href: '/jkai/daydreams', ownerOnly: true, meta: 'What it noticed while idle' },
      {
        label: 'Research',
        href: '/research',
        ownerOnly: true,
        meta: 'Ask a long question',
        match: (p) => under('/research', p) || under('/deepdive', p),
      },
      { label: 'Intel', href: '/jkai/intel', ownerOnly: true, meta: 'Search people and mail' },
      { label: 'Notes', href: '/jkai/notes', ownerOnly: true, meta: 'Your own' },
    ],
  },
  {
    id: 'make',
    label: 'Make',
    blurb: 'Where things get built',
    ground: 'cream',
    items: [
      {
        label: 'Design',
        href: '/admin/estate/design-system/studio',
        ownerOnly: true,
        meta: 'How every page looks',
        match: (p) => under('/admin/estate/design-system', p) || under('/design', p),
      },
      { label: 'Workflows', href: '/jkai/canvas', ownerOnly: true, meta: 'Jobs that run themselves' },
      {
        label: 'Develop',
        href: '/jkai/develop',
        ownerOnly: true,
        meta: 'Builds and backlog',
        match: (p) => under('/jkai/develop', p) || under('/jkai/builds', p),
      },
      { label: 'Codegraph', href: '/jkai/codegraph', ownerOnly: true, meta: 'Build history' },
      { label: 'Prompts', href: '/jkai/prompts', ownerOnly: true, meta: 'The prompt library' },
      { label: 'Drive', href: '/drive', ownerOnly: true, meta: 'Files' },
    ],
  },
  {
    id: 'run',
    label: 'Run',
    blurb: 'The machine underneath',
    ground: 'petrol',
    items: [
      {
        label: 'Admin',
        href: '/admin',
        ownerOnly: true,
        meta: 'Connections, engines, usage, people',
        match: (p) => under('/admin', p) && !under('/admin/content', p) && !under('/admin/estate/design-system', p),
      },
      { label: 'Sources', href: '/jkai/sources', ownerOnly: true, meta: 'Personal data feeds' },
      { label: 'Activity', href: '/jkai/activity', ownerOnly: true, meta: 'Evidence audit' },
      { label: 'Shipped', href: '/releases', ownerOnly: true, meta: 'The release log' },
    ],
  },
];

/**
 * Every room destination in bar order. Home is NOT here: it is the icon cell.
 * Nor is jkai: it is `JKAI_ITEM`, which every bar renders on its own.
 */
export const SITE_ITEMS: NavItem[] = ROOMS.flatMap((r) => r.items);

/**
 * Below this many reachable destinations the rooms dissolve into one flat
 * strip. A signed-out visitor can open five pages; five menus to hold them
 * would be furniture.
 */
const ROOMS_FROM = 7;

/** The rooms this viewer can open something in, each with only those items. */
export function visibleRooms(isOwner: boolean, reach: readonly string[] = []): NavRoom[] {
  if (isOwner) return ROOMS;
  return ROOMS.map((r) => ({ ...r, items: visibleItems(r.items, false, reach) })).filter((r) => r.items.length);
}

/** Whether this viewer's bar is rooms, or the flat strip of everything they reach. */
export function wearsRooms(isOwner: boolean, reach: readonly string[] = []): boolean {
  return visibleRooms(isOwner, reach).reduce((n, r) => n + r.items.length, 0) >= ROOMS_FROM;
}

/** The room a path is filed in. None on `/`, on jkai chat, and on unfiled pages. */
export function roomFor(path: string): NavRoom | undefined {
  return ROOMS.find((r) => r.items.some((i) => isItemActive(i, path)));
}

/**
 * The sections. Order matters only for `activeSection`, which takes the first
 * match — so the deepest prefixes are declared first.
 */
export const SECTIONS: NavSection[] = [
  {
    id: 'jkai-intel',
    parent: '/jkai',
    label: 'Intel',
    rootHref: '/jkai/intel',
    ownerOnly: true,
    match: (p) => under('/jkai/intel', p),
    items: [
      { label: 'Search', href: '/jkai/intel', match: (p) => p === '/jkai/intel' || under('/jkai/intel/entities', p) },
      { label: 'Sources', href: '/jkai/intel/sources', match: (p) => under('/jkai/intel/sources', p) || under('/jkai/intel/notes', p) },
      { label: 'Memory', href: '/jkai/intel/memory' },
    ],
  },
  {
    id: 'jkai-codegraph',
    parent: '/jkai',
    label: 'Codegraph',
    rootHref: '/jkai/codegraph',
    ownerOnly: true,
    match: (p) => under('/jkai/codegraph', p),
    items: [
      { label: 'Ask', href: '/jkai/codegraph/ask' },
      { label: 'Review', href: '/jkai/codegraph/review' },
      { label: 'Relevance', href: '/jkai/codegraph/relevance' },
      { label: 'Serves', href: '/jkai/codegraph/serves' },
    ],
  },
  {
    id: 'jkai-daydreams',
    parent: '/jkai',
    label: 'Daydreams',
    // The family prefix. `/jkai/daydreams` IS the feed of think notes since
    // the 2026-09-25 simplification, so the Inbox cell matches it exactly and
    // every child's back link walks UP into it rather than sideways.
    rootHref: '/jkai/daydreams',
    ownerOnly: true,
    match: (p) => under('/jkai/daydreams', p),
    // Only the pages that still exist. The engine rooms (feed, discoveries,
    // memory, engine, calendar, places, money) are 308 stubs to the feed, and
    // improvement, backlog and doctor moved to /jkai/develop on 2026-09-26.
    items: [
      { label: 'Inbox', href: '/jkai/daydreams', match: (p) => p === '/jkai/daydreams' },
      { label: 'Mail room', href: '/jkai/daydreams/mail' },
      { label: 'Watches', href: '/jkai/daydreams/watches' },
      { label: 'Briefing', href: '/jkai/daydreams/briefing' },
      {
        label: 'What came of it',
        href: '/jkai/daydreams/impact',
        match: (p) => under('/jkai/daydreams/impact', p) || under('/jkai/daydreams/solutions', p),
      },
    ],
  },
  {
    id: 'jkai',
    label: 'jkai',
    rootHref: '/jkai',
    ownerOnly: true,
    match: (p) => under('/jkai', p),
    items: [
      { label: 'Chat', href: '/jkai', match: (p) => p === '/jkai' },
      { label: 'Workflows', href: '/jkai/canvas' },
      { label: 'Intel', href: '/jkai/intel' },
      { label: 'Codegraph', href: '/jkai/codegraph' },
      // One cell for the whole development family — the portfolio, its
      // backlog, improvement and doctor rooms, the /jkai/builds redirect stub and the
      // /jkai/builds/<id> archive console all light it.
      {
        label: 'Develop',
        href: '/jkai/develop',
        match: (p) => under('/jkai/develop', p) || under('/jkai/builds', p),
      },
      { label: 'Daydreams', href: '/jkai/daydreams' },
      { label: 'Notes', href: '/jkai/notes' },
      // Personal data: the source catalogue and the evidence audit. Two cells,
      // not one — `/jkai/activity` is a sibling of `/jkai/sources`, not a child,
      // so the back link from the audit walks to the hub, not to the catalogue.
      { label: 'Sources', href: '/jkai/sources' },
      { label: 'Activity', href: '/jkai/activity' },
      { label: 'Prompts', href: '/jkai/prompts' },
    ],
  },
  {
    // Filed in the Life room. It used to walk up to jkai, when the jkai menu
    // was the only way to reach it.
    id: 'trips',
    label: 'Trips',
    rootHref: '/trips',
    ownerOnly: true,
    match: (p) => under('/trips', p),
    items: [],
  },
  {
    // jkai's WhatsApp, moved out of /admin/connections on 2026-12-21.
    id: 'whatsapp',
    label: 'WhatsApp',
    rootHref: '/whatsapp',
    ownerOnly: true,
    match: (p) => under('/whatsapp', p),
    items: [
      { label: 'Groups and people', href: '/whatsapp', ownerOnly: true, match: (p) => p === '/whatsapp' },
      { label: 'Other Lives', href: '/whatsapp/lives', ownerOnly: true },
      { label: 'Connection', href: '/whatsapp/connection', ownerOnly: true },
    ],
  },
  {
    id: 'health',
    label: 'Health',
    rootHref: '/health',
    match: (p) => under('/health', p),
    items: [
      // The hub itself is the only anonymous page in the family — `/health` is
      // an EXACT bypass, never a prefix. Every child below is owner-gated.
      { label: 'Dashboard', href: '/health', match: (p) => p === '/health' },
      { label: 'Activities', href: '/health/activities', ownerOnly: true },
      { label: 'Analytics', href: '/health/analytics', ownerOnly: true },
      { label: 'Segments', href: '/health/segments', ownerOnly: true },
      { label: 'Routes', href: '/health/routes', ownerOnly: true },
      { label: 'Plan', href: '/health/plan', ownerOnly: true },
      { label: 'Record', href: '/health/record', ownerOnly: true },
    ],
  },
  {
    // The household: who is in (Life360 via Home Assistant), what the Echos
    // heard and sense, and whether the house's integrations are healthy. The
    // whole family's data, so owner-only top to bottom — nothing here is in
    // PUBLIC_PATHS or the hook bypasses. Labelled "House" since the rooms
    // (2026-11-10): "Home" was also the icon cell's name. The URL stays /home.
    id: 'home',
    label: 'House',
    rootHref: '/home',
    ownerOnly: true,
    match: (p) => under('/home', p),
    items: [
      { label: 'Now', href: '/home', ownerOnly: true, match: (p) => p === '/home' },
      { label: 'People', href: '/home/people', ownerOnly: true },
      { label: 'Backlog', href: '/home/backlog', ownerOnly: true },
      { label: 'Voice', href: '/home/voice', ownerOnly: true },
      { label: 'Echoes', href: '/home/echoes', ownerOnly: true },
      { label: 'Devices', href: '/home/devices', ownerOnly: true },
    ],
  },
  {
    id: 'news',
    label: 'News',
    rootHref: '/news',
    ownerOnly: true,
    match: (p) => under('/news', p),
    items: [],
  },
  {
    id: 'research',
    label: 'Research',
    rootHref: '/research',
    ownerOnly: true,
    // Filed in the Know room; `/jkai/research` 308s here.
    match: (p) => under('/research', p) || under('/deepdive', p),
    items: [],
  },
  {
    id: 'blog',
    label: 'Writing',
    rootHref: '/blog',
    match: (p) => under('/blog', p),
    items: [],
  },
  {
    id: 'drive',
    label: 'Drive',
    rootHref: '/drive',
    ownerOnly: true,
    match: (p) => under('/drive', p),
    items: [],
  },
  {
    id: 'releases',
    label: 'Shipped',
    rootHref: '/releases',
    ownerOnly: true,
    match: (p) => under('/releases', p),
    items: [],
  },
  {
    id: 'projects',
    label: 'Projects',
    rootHref: '/projects',
    match: (p) => under('/projects', p),
    items: [],
  },
];

/**
 * Path segments that namespace their children without being a page themselves.
 *
 * `/admin/ops/costs` sits under `/admin/ops`, and there is no `+page` there —
 * only a directory. Walking one level up from a leaf therefore lands on a 404
 * for twenty routes across /admin, /blog, /jkai and /news. A back link that
 * 404s is worse than no back link, so `parentHref` skips these and keeps
 * walking. Every entry here is verified against the real route tree by
 * `tests/lib/nav/nav-parents.test.ts` — if a grouping directory ever gains a
 * page, that test fails and the entry comes out.
 */
const GROUPING_SEGMENTS: (string | RegExp)[] = [
  '/admin/ai',
  '/admin/content',
  '/admin/ops',
  '/blog/preview',
  '/blog/tag',
  '/jkai/shared',
  // A shared, read-only policy assessment lives one level under a namespace with
  // no page of its own — the same shape as /jkai/shared above it.
  '/projects/policy-analysis/shared',
  '/jkai/trace',
  '/jkai/settings',
  // Provider ids and the `connections` namespace have no page of their own.
  /^\/jkai\/sources\/[^/]+$/,
  // /news/<source> is a namespace for article ids, never a page of its own.
  /^\/news\/[^/]+$/,
];

function isGrouping(path: string): boolean {
  return GROUPING_SEGMENTS.some((g) => (typeof g === 'string' ? g === path : g.test(path)));
}

/**
 * A parent you cannot leave is not a parent.
 *
 * A page can sit one level under a route that is carved out of shared chrome —
 * a full-viewport `position: fixed; inset: 0` stage with no bar on it. Walking
 * "up" into it strands the reader with nothing but the browser's own back
 * button. So a step that lands on a chrome-less route is
 * skipped, the same as a grouping directory: both are places the bar cannot
 * follow you to.
 */
function isDeadEnd(path: string): boolean {
  return isGrouping(path) || !wearsSharedChrome(path);
}

export function activeSection(path: string): NavSection | undefined {
  return SECTIONS.find((s) => s.match(path));
}

export function isItemActive(item: NavItem, path: string): boolean {
  if (item.match) return item.match(path);
  return under(item.href, path);
}

/**
 * Drop owner-only cells for anyone but the owner — except the ones in
 * `reach`: the pages a signed-in member's permissions open (computed server-side
 * from the access catalogue; empty for a signed-out visitor and wherever the
 * caller does not pass it). An owner-only cell they can reach links to the
 * first page under it they can: `/jkai` is not theirs, but `/jkai/notes` may be.
 */
export function visibleItems(items: NavItem[], isOwner: boolean, reach: readonly string[] = []): NavItem[] {
  if (isOwner) return items;
  const out: NavItem[] = [];
  for (const i of items) {
    // A menu offers a member only the rows they can open; with none, it is a plain cell.
    // The menu's own root row ("jkai" → /jkai) is never rewritten to a page
    // under it: everything is under it, so it would duplicate another row.
    const kids = i.children
      ? visibleItems(
          i.children.filter((c) => c.href !== i.href || reach.includes(c.href)),
          false,
          reach,
        )
      : undefined;
    const cell = { ...i, children: kids?.length ? kids : undefined };
    if (!i.ownerOnly) out.push(cell);
    else if (reach.includes(i.href)) out.push(cell);
    else {
      const inside = reach.find((r) => under(i.href, r));
      if (inside) out.push({ ...cell, href: inside });
    }
  }
  return out;
}

/**
 * An owner-only SECTION hides its whole item list.
 *
 * `visibleItems` filters per item, and the jkai section's nine items carry no
 * flag of their own because the section above them does — so filtering only by
 * item returned all nine to an anonymous visitor. That is reachable today from
 * `/jkai/shared/<token>`, the one public surface under /jkai, and would offer a
 * share-link recipient nine cells that each bounce off the auth gate.
 */
function sectionItems(section: NavSection, isOwner: boolean, reach: readonly string[] = []): NavItem[] {
  if (section.ownerOnly && !isOwner) {
    // A member sees the cells they can reach. A cell whose own page is not
    // theirs but which holds one that is (jkai's Daydreams, when only Impact is
    // open) links to that page, the same rewrite `visibleItems` makes.
    const out: NavItem[] = [];
    for (const i of section.items) {
      if (reach.includes(i.href)) out.push(i);
      // Never the section's own root cell: everything in the section is under
      // it, so "Chat" would become a link to whatever jkai page came first.
      else if (i.href !== section.rootHref) {
        const inside = reach.find((r) => under(i.href, r));
        if (inside) out.push({ ...i, href: inside });
      }
    }
    return out;
  }
  return visibleItems(section.items, isOwner, reach);
}

/**
 * The sub-nav strip for a path: its section's siblings, owner-filtered. Empty
 * when the section has no children, which is what keeps a second strip off the
 * pages that would only ever show one cell.
 */
export function subnavFor(path: string, isOwner = true, reach: readonly string[] = []): NavItem[] {
  const section = activeSection(path);
  if (!section) return [];
  return sectionItems(section, isOwner, reach);
}

/**
 * What the strip shows.
 *
 * A section with children of its own shows them — the sub-page strip on
 * /health and /jkai/intel. A page without (Trips, News, Writing) shows its
 * ROOM-MATES: the neighbours are the related things, not the whole site. A
 * viewer below `ROOMS_FROM` gets everything they reach, flat, on every such
 * page. Empty only for a rooms viewer on an unfiled page (`/`, jkai chat),
 * where the bar renders the room cells themselves.
 */
export function navCellsFor(path: string, isOwner = true, reach: readonly string[] = []): NavItem[] {
  const own = subnavFor(path, isOwner, reach);
  // One cell is no strip: a visitor to /health may open only its first page.
  if (own.length > 1) return own;
  const rooms = visibleRooms(isOwner, reach);
  if (!wearsRooms(isOwner, reach)) return rooms.flatMap((r) => r.items);
  const id = roomFor(path)?.id;
  return rooms.find((r) => r.id === id)?.items ?? [];
}

/**
 * The "common way back": one level up, never home.
 *
 * `/jkai/intel` → `/jkai`, `/jkai/intel/sources` → `/jkai/intel`,
 * `/blog/some-post` → `/blog`. Returns null on a section root and on `/`,
 * where the home icon is already the answer and a second one would be noise.
 *
 * Deliberately computed from the PATH, not from a table of every route: a table
 * of 200 parents is a table that goes stale. The section's `rootHref` is the
 * floor, so a path can never walk out of its own family.
 */
export function parentHref(path: string): string | null {
  if (path === '/' || path === '') return null;
  const section = activeSection(path);
  const clean = path.replace(/\/+$/, '');

  if (section) {
    if (clean === section.rootHref) return section.parent ?? null;
    let parent = clean.slice(0, clean.lastIndexOf('/')) || '/';
    // Step over namespace directories — /admin/ops/costs must reach /admin,
    // not the /admin/ops that has no page behind it.
    while (isDeadEnd(parent) && under(section.rootHref, parent) && parent !== section.rootHref) {
      parent = parent.slice(0, parent.lastIndexOf('/')) || '/';
    }
    if (isDeadEnd(parent) || !under(section.rootHref, parent)) return section.rootHref;
    return parent === clean ? section.rootHref : parent;
  }

  let parent = clean.slice(0, clean.lastIndexOf('/')) || '/';
  while (isDeadEnd(parent) && parent !== '/') {
    parent = parent.slice(0, parent.lastIndexOf('/')) || '/';
  }
  return parent === clean ? null : parent;
}

/** The label for the back cell — the parent's own section or last segment. */
export function parentLabel(path: string): string | null {
  const href = parentHref(path);
  if (!href) return null;
  if (href === '/') return 'Home';
  const section = SECTIONS.find((s) => s.rootHref === href);
  if (section) return section.label;
  const item = SECTIONS.flatMap((s) => s.items).find((i) => i.href === href);
  if (item) return item.label;
  const last = href.slice(href.lastIndexOf('/') + 1);
  return last.charAt(0).toUpperCase() + last.slice(1).replace(/-/g, ' ');
}
