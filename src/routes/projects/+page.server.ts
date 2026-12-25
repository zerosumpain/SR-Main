import { db } from '$lib/db';
import { jkaiBuilds, projectVisibility } from '$lib/db/schema';
import { isNotNull, or, desc } from 'drizzle-orm';
import { resolveVisibilityMap, isProjectPublic, isProjectSlug } from '$lib/projects/visibility';
import { isOwnerEmail } from '$lib/server/access';
import { SMALL_APPS } from '$lib/projects/small-apps.server';
import { OWNER_ONLY_CARDS } from '$lib/projects/owner-cards.server';
import { PROJECT_CARDS } from '$lib/projects/cards';
import { OLD_VIEW_COOKIE, chooseProjectsView } from '$lib/projects/view-choice';
import { getProjectsView } from '$lib/projects/view-setting.server';
import { HEALTH_TIMEZONE } from '$lib/constants/health-day';
import { mostUsed } from '$lib/nav/usage.server';
import { placeKey, shortName } from '$lib/nav/owner-places';
import { popularProjects } from '$lib/now/now.server';
import type { PageServerLoad } from './$types';

const MOST = 6;

const CARD_AT = new Map([...PROJECT_CARDS, ...OWNER_ONLY_CARDS].map((c) => [placeKey(c.href), c]));
/** A link in the top row. An app of its own needs a full page load, as its card does. */
const doorTo = (href: string, label: string) => ({ label, href, external: CARD_AT.get(placeKey(href))?.separateApp === true || href.startsWith('/wildmind') });

async function ownerFavourites() {
  return (await mostUsed([...CARD_AT.keys()], MOST)).map((key) => doorTo(CARD_AT.get(key)!.href, shortName(CARD_AT.get(key)!.title)));
}

export const load: PageServerLoad = async (event) => {
  const session = await event.locals.auth();
  // The HTML depends on who is signed in, so keep it out of every shared
  // cache, as the home page does.
  if (event.cookies.get(OLD_VIEW_COOKIE)) event.cookies.delete(OLD_VIEW_COOKIE, { path: '/' });
  event.setHeaders({ 'cache-control': 'private, no-cache' });
  // "Sun 11 Oct", in the owner's day, for a view's dateline or date stamp.
  const dateline = new Date()
    .toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: HEALTH_TIMEZONE })
    .replace(',', '');
  // Only the owner sees private projects + the visibility/remove controls; a
  // signed-in guest (non-owner) sees the same public listing as the public.
  const authenticated = isOwnerEmail(session?.user?.email);

  const [savedView, published, visRows] = await Promise.all([
    getProjectsView(),
    db
      .select({
        id: jkaiBuilds.id,
        title: jkaiBuilds.title,
        prompt: jkaiBuilds.prompt,
        publishedSlug: jkaiBuilds.publishedSlug,
        // The page a change request added to the repo. See schema.ts — a build
        // can carry an address in either column, never the same one in both.
        projectSlug: jkaiBuilds.projectSlug,
        // Curated card copy, written when the build was promoted. Null on
        // anything published before promotion existed — resolveProjectCard
        // falls those back to the title and prompt, exactly as before.
        cardTitle: jkaiBuilds.cardTitle,
        cardBlurb: jkaiBuilds.cardBlurb,
        cardTag: jkaiBuilds.cardTag,
        iterationsCompleted: jkaiBuilds.iterationsCompleted,
        createdAt: jkaiBuilds.createdAt,
        updatedAt: jkaiBuilds.updatedAt,
      })
      .from(jkaiBuilds)
      .where(or(isNotNull(jkaiBuilds.publishedSlug), isNotNull(jkaiBuilds.projectSlug)))
      .orderBy(desc(jkaiBuilds.updatedAt)),
    db
      .select({ projectKey: projectVisibility.projectKey, isPublic: projectVisibility.isPublic })
      .from(projectVisibility),
  ]);

  // One look for everyone, from /admin/content/hero; the owner's ?view= link shows him another.
  const view = chooseProjectsView({ saved: savedView, query: event.url.searchParams.get('view'), owner: authenticated });
  const visibility = resolveVisibilityMap(visRows);

  // A git-target build parks its PR URL / branch ref in `publishedSlug`, so
  // "has a publishedSlug" is not the same as "is a project". Those rendered
  // cards linking at /projects/https://github.com/... — drop them here rather
  // than relying on someone hiding each one by hand after it appears.
  //
  // `projectSlug` is the other way a build gets an address: a change request
  // that added a page to the repo and had a card flipped on from the build
  // menu. Collapse both into one `slug` so nothing downstream has to know
  // which column a card came from — the old code passed `publishedSlug!`
  // around, and that non-null assertion is exactly what would break here.
  const projectPublishes = published
    .map((p) => {
      // `source` tells the card which kind of thing it is looking at, so the
      // Remove button can pick the right call: a repo page has no published
      // files to delete, only a card to withdraw.
      const fromRepo = isProjectSlug(p.projectSlug);
      return {
        ...p,
        slug: fromRepo ? p.projectSlug : p.publishedSlug,
        source: fromRepo ? ('repo' as const) : ('build' as const),
      };
    })
    .filter((p) => isProjectSlug(p.slug));

  // The one-page apps in the repository, as the same kind of card. An old build
  // of the same name gives way: the route serves the app.
  const apps = SMALL_APPS.map((a) => ({
    id: `app:${a.slug}`, title: a.title, prompt: a.blurb, publishedSlug: null, projectSlug: a.slug, cardTitle: a.title, cardBlurb: a.blurb || null, cardTag: 'One page',
    iterationsCompleted: 0, createdAt: null, updatedAt: null, slug: a.slug, source: 'app' as const,
  }));
  const listed = [...apps, ...projectPublishes.filter((p) => !apps.some((a) => a.slug === p.slug))];

  // Attach each build's resolved visibility; hide private builds from the
  // public. A build with no visibility row is PRIVATE (see $lib/projects/
  // visibility) — publishing does not put it on the index, the toggle does.
  const withVis = listed.map((p) => ({
    ...p,
    isPublic: isProjectPublic(visibility, p.slug!),
  }));
  // The public sees a build marked private as a LOCKED card: it exists, but
  // opening it gets the rambler, not the page. Only a build with an explicit
  // private row — one never promoted has no row, is not on the index, and
  // stays unseen. Its prompt is blanked: a card without curated copy falls
  // back to the prompt for its blurb, and a prompt is working notes.
  const markedPrivate = new Set(visRows.filter((r) => !r.isPublic).map((r) => r.projectKey));
  const projects = authenticated
    ? withVis
    : withVis
        .filter((p) => p.isPublic || markedPrivate.has(p.slug!))
        .map((p) => (p.isPublic ? p : { ...p, prompt: '', locked: true as const }));

  // The hand-built cards are filtered HERE, against the real visibility map.
  // The client must not decide: the public is sent an empty map (it names every
  // private slug), and reading an empty map client-side resolves every static
  // key to its default — public — so every private card rendered for anonymous
  // visitors. A private card now goes to the public LOCKED — the card shows, and
  // opening it gets the rambler instead of the page — so `locked` is decided
  // here too, never from the browser's empty map.
  const cards = authenticated
    ? PROJECT_CARDS
    : PROJECT_CARDS.map((c) => (isProjectPublic(visibility, c.key) ? c : { ...c, locked: true as const }))
        // What a visitor can open comes first; the order is otherwise editorial.
        .sort((a, b) => Number('locked' in a) - Number('locked' in b));

  // The row at the top: his own habit for the owner, other people's for anyone
  // else. `popularProjects` only ever names projects that are open to all.
  const most = await (authenticated ? ownerFavourites() : popularProjects(MOST).then((ps) => ps.map((p) => doorTo(p.href, p.label)))).catch(() => []);

  // The visibility map names every private project's slug: the owner's toggles
  // only, never the public's.
  return { most, view, dateline, projects, cards, authenticated, visibility: authenticated ? visibility : {}, ownerCards: authenticated ? OWNER_ONLY_CARDS : [] };
};
