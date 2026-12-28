import type { CapabilityEntry } from '../types';

// What chat deliberately does NOT do, and what each surface of the site is
// covered by (workflow knit 2026-11-11, slice 6).
//
// A surface is a phone route family (the first path segment under
// `/api/native/`), a notification category, a platform event type or a family
// of pages on the site. Each one
// is either covered by a LIVE capability row (its `native` screen, its id, or
// the row or tool named in COVERED_BY; a row that is only `planned` covers
// nothing) or listed in PAGE_ONLY with the reason it
// has no tool. `surface-guard.test.ts` fails when a surface has neither, so a
// new feature cannot ship without somebody deciding which it is.
//
// PURE, like the rest of `$lib/capabilities`. Neither list is part of the
// manifest: they are not in `capabilities.generated.json` and never reach the
// catalogue or the prompt. They exist for the guard, for the next person asking
// "why can't chat do that?", and, where an entry carries `ask`, for John asking
// it: `tool_search` then names the page (`pageOnlyFor`). Without that, jkai
// told him nothing could check his security advisories (2026-12-27) when a page
// had been doing it for a fortnight.

export interface PageOnlyEntry {
  /** `native:<family>`, `notify:<category>`, `event:<type>`, `page:<family>` or `action:<what>`. */
  key: string;
  /** One plain sentence: why this has no tool. */
  reason: string;
  /** Set when it is something John might ask jkai for: what it is, where it is done, and the words that mean it. */
  ask?: { title: string; page: string; keywords: string };
}

export const PAGE_ONLY: readonly PageOnlyEntry[] = [
  // Decided: these stay on their page (spec decision log, workflow knit).
  { key: 'action:pull-merge', reason: 'Merging, closing or reverting a pull request deploys to production; it is pressed on the release desk, where the diff and the checks are in view.', ask: { title: 'Merging, closing or reverting a pull request', page: '/releases/pulls', keywords: String.raw`\b(?:merg(?:e|ing)|clos(?:e|ing)|revert(?:ing)?|roll(?:ing)?\s*back)\b.*\b(?:pull\s+requests?|prs?|releases?|deploy(?:ment)?s?)\b` } },
  { key: 'action:app-release', reason: 'Releasing an app build pushes it to the family\'s phones; the owner tests it first and presses release himself.', ask: { title: 'Releasing an app build to the family', page: '/admin/access/app', keywords: String.raw`\b(?:releas(?:e|ing)|send(?:ing)?|push(?:ing)?)\b.*\b(?:app|phone)\s+(?:build|version|update)\b` } },
  { key: 'action:alarm-raise', reason: 'Raising or holding the family alarm reaches every family phone; it is only ever pressed by a person in the app.' },
  { key: 'action:share-link-write', reason: 'Making or revoking a share link, or setting its password, publishes private project pages; it is done on the project page.', ask: { title: 'Making or revoking a share link', page: '/projects', keywords: String.raw`\b(?:mak(?:e|ing)|creat(?:e|ing)|new|revok(?:e|ing)|delet(?:e|ing)|password)\b.*\bshare\s+links?\b|\bshare\s+link\s+password\b` } },
  { key: 'action:daydream-send', reason: 'Sending a daydream to someone and changing the autonomy level change what leaves the site unattended; both stay on the daydream pages.', ask: { title: 'Sending a daydream or changing its autonomy', page: '/jkai/daydreams', keywords: String.raw`\bsend(?:ing)?\b.*\bdaydreams?\b|\bdaydreams?\b.*\bautonomy\b|\bautonomy\b.*\bdaydreams?\b` } },
  { key: 'action:bank-reconnect', reason: 'Reconnecting a bank or an OAuth account is a consent screen in a browser; chat cannot and should not hold it.', ask: { title: 'Reconnecting a bank or an account', page: '/admin/connections', keywords: String.raw`\b(?:reconnect(?:ing)?|re-?link(?:ing)?|re-?authori[sz](?:e|ing))\b` } },
  { key: 'action:trip-decision', reason: 'Deciding a trip proposal is made on the trip page, beside the plan it changes.', ask: { title: 'Deciding a trip proposal', page: '/trips', keywords: String.raw`\b(?:accept|approv|reject|declin|decid)\w*\b.*\btrip\s+(?:proposals?|suggestions?|changes?)\b` } },

  // Phone plumbing: the app's own sign-in, pairing and delivery. Nothing here is a thing to ask jkai for.
  { key: 'native:account', reason: 'Deleting an account erases a person; it is done by that person on their own phone.' },
  { key: 'native:app-release', reason: 'Releasing an app build to the family stays with the owner on the page or his phone (see action:app-release).' },
  { key: 'native:app-update', reason: 'The installed app asking whether a newer copy exists; there is nothing to read or do from chat.' },
  { key: 'native:chat', reason: 'The transport that carries jkai turns to and from the phone, not a feature jkai acts on.' },
  { key: 'native:companion-pair', reason: 'Pairing a phone with the companion server mints a credential; credentials are never handled by a tool.' },
  { key: 'native:companion-policy', reason: 'A service-to-service read of the household policy for the companion server; not a person-facing feature.' },
  { key: 'native:keynote', reason: 'A remote for a talk being given live in Casebook: Next and Back belong under the speaker\'s thumb, not in a chat turn.' },
  { key: 'native:keys', reason: 'The private form where the owner types a key or password; jkai opens that form (`request_credential`) and never sees what goes in it.' },
  { key: 'native:me', reason: 'The phone checking its own token; not a person-facing feature.' },
  { key: 'native:notifications', reason: 'The phone collecting its notification inbox and routing settings; routing is changed on the phone, per person.' },
  { key: 'native:pair', reason: 'Pairing a phone mints a credential; credentials are never handled by a tool.' },
  { key: 'native:presence', reason: 'The phone handing over the public half of the key its Face ID opens; what proves the owner said yes is never handled by a tool.' },
  { key: 'native:push', reason: 'The phone registering its push token; not a person-facing feature.' },
  { key: 'native:register', reason: 'A person asking to join, and taking the request back; approving access changes who can sign in and stays on the access page.' },
  { key: 'native:review-demo', reason: 'The store reviewer\'s demo switch; not a person-facing feature.' },
  { key: 'native:route-gifts', reason: 'Sending a recorded route to a family member shares a trail of where someone went; trails stay out of chat.' },
  { key: 'native:route-session', reason: 'Live route sharing is somebody\'s exact live position on a map; chat gives a named place at most (`household_now`).' },
  { key: 'native:session', reason: 'The phone signing in and out; credentials are never handled by a tool.' },
  { key: 'native:waiting', reason: 'The phone\'s list of what wants his answer, and his answers. jkai has the same list through `needs_me`, and ticks off, puts off and adds with `needs_me_update`. Answers that build, merge or run something are his alone.' },

  { key: 'notify:access', reason: 'Somebody asking to join the site; approving changes who can sign in and stays on the access page.', ask: { title: 'Approving somebody who asked to join', page: '/admin/access', keywords: String.raw`\b(?:approv|reject|declin|accept)\w*\b.*\b(?:access|join|sign[\s-]?ups?|members?)\b` } },
  { key: 'notify:chat', reason: 'jkai\'s own reply-ready notifications; the thread is the feature, and it is already where the owner is.' },

  // Pages (2026-12-28). `page:<family>`: the first part of a site path, or the first two under
  // /admin, /home, /jkai and /projects. A live row naming a page of the family covers it.
  { key: 'page:/', reason: 'The front page: a way in to everything else, with nothing of its own that a tool does not already give.' },
  { key: 'page:/admin/ai', reason: 'Which model each job uses, and the switches on tools, decide what everything costs and what jkai itself may do; he sets them on the page.', ask: { title: 'Changing which model does a job, or switching a tool on or off', page: '/admin/ai/models', keywords: String.raw`\b(?:switch|change|set|use|pick|choose)\w*\b.*\b(?:model|llm)\b|\bturn\w*\s+(?:on|off)\b.*\btools?\b` } },
  { key: 'page:/app', reason: 'Where the family installs the phone app; it only works opened on that phone.' },
  { key: 'page:/deepdive', reason: 'Old share links to a research report, kept working for whoever was sent one; the reports themselves are in the research tools.' },
  { key: 'page:/design', reason: 'The design system laid out to look at; there is nothing on it to ask for or change.' },
  { key: 'page:/follow', reason: 'Somebody\'s live walk, open only to whoever holds the link; exact positions stay out of chat.' },
  { key: 'page:/install', reason: 'A one-time install link for a phone; it only works opened on that phone.' },
  { key: 'page:/jkai/settings', reason: 'What jkai is allowed to see and do is set by him, never by jkai.', ask: { title: 'Changing what jkai may see', page: '/jkai/settings', keywords: String.raw`\b(?:change|set|limit|stop|give)\b.*\b(?:your|jkai(?:'s)?)\s+(?:settings|access|permissions?)\b` } },
  { key: 'page:/login', reason: 'Signing in is done by a person, in their own browser.' },
  { key: 'page:/auth-error', reason: 'What a failed sign-in shows; there is nothing on it to ask for.' },
  { key: 'page:/privacy', reason: 'The privacy notice: fixed words, changed as code.' },
  { key: 'page:/tos', reason: 'The terms: fixed words, changed as code.' },
  { key: 'page:/projects/engine-room', reason: 'An explainer of how the site is built, drawn to be looked at; what it explains is live in the releases, daydream and estate tools.' },
  { key: 'page:/projects/hex', reason: 'The door to an app that is switched off.' },
  { key: 'page:/projects/jkai', reason: 'An old address that goes to the projects page.' },
  { key: 'page:/rambler', reason: 'How the walking figure on the front page works, with the bands it is drawn from; the health tools have the real figures.' },
  { key: 'page:/welcome', reason: 'Where an invited person joins; it is used by them, once, in their own browser.' },
];

/**
 * A surface → the live capability row id, or the tool of a live row, that covers it,
 * where the row's `native` screen or id does not already say so.
 */
export const COVERED_BY: Readonly<Record<string, string>> = {
  'native:connections': 'estate',
  'native:drive': 'files',
  'native:news': 'news',

  'notify:build': 'builds',
  'notify:deploy': 'releases',
  'notify:uptime': 'estate_status',
  'notify:connections': 'connector_status',
  'notify:security': 'security_advisories',
  'notify:reminder': 'followups',
  'notify:drive': 'files',
  'notify:system': 'event_monitor_list',
  'notify:wildmind': 'project_read',

  'page:/admin/content': 'blog',
  'page:/home/backlog': 'develop',
  'page:/home/devices': 'home',
  'page:/home/echoes': 'alexa',
  'page:/jkai/activity': 'diagnostics',
  'page:/jkai/develop': 'develop',

  'event:workflow.completed': 'workflows',
  'event:notification.raised': 'event_monitor_create',
  'event:whatsapp.inbound': 'whatsapp',
  'event:news.item': 'news',
  'event:health.summary_changed': 'health',
  'event:connector.broken': 'connector_status',
  'event:connector.recovered': 'connector_status',
  'event:alexa.utterance': 'alexa',
  'event:family.alert': 'family_alarm_status',
  'event:wishlist.offer': 'wishlist_offers',
  'event:trip.needs_you': 'trip_open_items',
  'event:share.opened': 'share_links',
  'event:capture.ready': 'captures',
  'event:release.live': 'releases_status',
  'event:pull.opened': 'pulls_list',
  'event:game.finished': 'games',
  'event:daydream.acted': 'solutions_register',
};

/** The page-only things a question is asking for, by their own words only: a loose match would wave him off a tool that exists. */
export function pageOnlyFor(query: string, entries: readonly PageOnlyEntry[] = PAGE_ONLY) {
  return entries.flatMap((e) =>
    e.ask && new RegExp(e.ask.keywords, 'i').test(query) ? [{ title: e.ask.title, page: e.ask.page, why: e.reason }] : [],
  );
}

const SURFACE_KINDS = ['native', 'notify', 'event', 'page'] as const;

/** The sections whose second part is what tells two pages apart. */
const SECTIONS = new Set(['admin', 'home', 'jkai', 'projects']);

/** `/admin/access/security?tab=x` → `/admin/access`; `/trips/abc` → `/trips`. PURE. */
export function pageFamily(path: string): string {
  const parts = path.split(/[?#]/)[0].split('/').filter(Boolean);
  return `/${parts.slice(0, SECTIONS.has(parts[0]) ? 2 : 1).join('/')}`;
}

/**
 * The guard, as a PURE function so the test can prove it bites. Returns one
 * sentence per problem; empty means every surface is decided.
 */
export function surfaceProblems(
  surfaces: readonly string[],
  rows: readonly CapabilityEntry[],
  pageOnly: readonly PageOnlyEntry[] = PAGE_ONLY,
  coveredBy: Readonly<Record<string, string>> = COVERED_BY,
): string[] {
  const problems: string[] = [];
  const known = new Set(surfaces);
  // Only a LIVE row covers a surface. A row with status 'planned' is a note
  // that nothing exists yet: counting it let a surface pass as decided when it
  // had no tool and no stated reason for having none.
  const live = rows.filter((r) => r.status !== 'planned');
  const rowIds = new Set(live.map((r) => r.id));
  const liveTools = new Set(live.flatMap((r) => r.tools));
  const held = new Map<string, string>();
  for (const e of pageOnly) {
    if (held.has(e.key)) problems.push(`${e.key}: listed page-only twice`);
    held.set(e.key, e.reason);
    if (e.reason.trim().length < 30) problems.push(`${e.key}: a page-only entry states its reason in a sentence`);
    const kind = e.key.split(':')[0];
    if (kind !== 'action' && !(SURFACE_KINDS as readonly string[]).includes(kind)) problems.push(`${e.key}: unknown kind of page-only key`);
    if (kind !== 'action' && !known.has(e.key)) problems.push(`${e.key}: page-only, but there is no such surface any more`);
  }
  for (const [key, target] of Object.entries(coveredBy)) {
    if (!known.has(key)) problems.push(`${key}: covered by ${target}, but there is no such surface any more`);
    if (!rowIds.has(target) && !liveTools.has(target)) problems.push(`${key}: covered by ${target}, which is neither a live capability row nor a tool of a live row`);
    if (held.has(key)) problems.push(`${key}: both covered by ${target} and page-only`);
  }
  for (const key of surfaces) {
    if (held.has(key) || key in coveredBy) continue;
    const name = key.slice(key.indexOf(':') + 1);
    const direct = key.startsWith('native:')
      ? live.some((r) => r.native === name || r.id === name)
      : key.startsWith('page:')
        ? live.some((r) => r.pages.some((p) => pageFamily(p) === name))
        : rowIds.has(name);
    if (!direct) problems.push(`${key}: has neither a live capability row nor a page-only entry — give it a tool and a row, or say in page-only.ts why it has none`);
  }
  return problems;
}
