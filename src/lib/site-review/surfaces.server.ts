// src/lib/site-review/surfaces.server.ts
//
// Every surface of the site, as one list. Server only: it names the owner's
// private projects.
//
// The site reviewer can only find an opportunity somewhere it looks, so the
// list is DERIVED from the five that already have to be right: the navigation,
// the project cards, the capability manifest, the app registry and the
// dependency catalogue. A new page, project, app or integration joins the review
// by existing. By hand: the front page, which no list names, and the repository
// of a project served from home, which no list records.

import { CAPABILITIES } from '$lib/capabilities/manifest';
import { DEPENDENCIES } from '$lib/dependencies/catalog';
import registry from '$lib/estate/registry/apps.generated.json';
import { routeOwner } from '$lib/jkai/development-brief';
import { shortName } from '$lib/nav/owner-places';
import { SITE_ITEMS } from '$lib/nav/site-nav';
import { PROJECT_CARDS } from '$lib/projects/cards';
import { OWNER_ONLY_CARDS } from '$lib/projects/owner-cards.server';

export type SurfaceKind = 'page' | 'project' | 'phone' | 'integration';

export interface Surface {
  /** Stable: the path, `phone:<screen>` or `integration:<id>`. */
  id: string;
  title: string;
  kind: SurfaceKind;
  /** The repository its code lives in, `SR-Main` style. */
  repo: string;
  /** Path prefixes it owns; the longest match wins. Empty for an integration. */
  paths: string[];
  /** What it does, in the manifest's words. */
  does: string[];
}

export const PHONE_REPO = 'SR-AppleApp';
const MAIN_REPO = 'SR-Main';

const bare = (href: string): string => {
  const p = href.split(/[?#]/)[0];
  return p.length > 1 ? p.replace(/\/+$/, '') : p;
};
const shortRepo = (repo: string): string => repo.split('/').pop() ?? repo;
const under = (prefix: string, path: string): boolean => path === prefix || (prefix !== '/' && path.startsWith(`${prefix}/`));
const words = (key: string): string => key.charAt(0).toUpperCase() + key.slice(1).replace(/-/g, ' ');

const APPS = registry.apps
  .filter((a) => a.status === 'live' && a.key !== 'main')
  .map((a) => ({ key: a.key, pages: a.paths.filter((p) => !p.startsWith('/api/')) }));

/** Projects served from home, by path. The app registry covers only the VPS. */
export const HOME_REPOS: Record<string, string> = {
  '/projects/national-curriculum': 'SR-Curriculum',
  '/projects/airspace': 'SR-Airspace',
  '/projects/jkai-3d': 'SR-JKai-3D',
  '/projects/casebook': 'casebook',
  '/projects/linework': 'SR-Linework',
  '/projects/scribe-bridge': 'scribe-bridge',
  '/projects/mentor': 'SR-Mentor',
  '/projects/marbler': 'marbler',
  '/projects/warm-little-pond': 'warm-little-pond',
  '/projects/spend': 'SR-Spend',
  '/projects/flipper': 'SR-Flipper',
  '/projects/policy-red-team': 'policy-lab',
};

/** The repository that serves a path. */
export function repoOf(path: string): string {
  const owner = routeOwner(path);
  if (owner) return shortRepo(owner.repo);
  for (const [p, repo] of Object.entries(HOME_REPOS)) if (under(p, path)) return repo;
  return MAIN_REPO;
}

function build(): Surface[] {
  const pages = new Map<string, Surface>();
  const page = (path: string, title: string, does?: string | null, kind: SurfaceKind = 'page'): void => {
    const at = pages.get(path);
    if (at) {
      if (does && !at.does.includes(does)) at.does.push(does);
      return;
    }
    pages.set(path, { id: path, title, kind, repo: repoOf(path), paths: [path], does: does ? [does] : [] });
  };

  page('/', 'Front page', 'Live posters for visitors, and his own desk above them.');
  for (const i of SITE_ITEMS) page(bare(i.href), i.label, i.meta);
  for (const c of [...PROJECT_CARDS, ...OWNER_ONLY_CARDS]) if (c.href.startsWith('/')) page(bare(c.href), shortName(c.title), c.blurb, 'project');
  for (const a of APPS) for (const p of a.pages) page(p, words(a.key));

  const phone = new Map<string, Surface>();
  for (const c of CAPABILITIES) {
    if (c.status === 'planned') continue;
    if (c.pages[0]) page(bare(c.pages[0]), c.title, c.blurb);
    if (c.native) {
      const id = `phone:${c.native}`;
      const at = phone.get(id) ?? { id, title: `iPhone: ${words(c.native)}`, kind: 'phone' as const, repo: PHONE_REPO, paths: [], does: [] };
      at.does.push(c.blurb);
      phone.set(id, at);
    }
  }
  const integrations = DEPENDENCIES.map((d): Surface => ({ id: `integration:${d.id}`, title: d.label, kind: 'integration', repo: MAIN_REPO, paths: [], does: [d.affects] }));
  return [...pages.values(), ...phone.values(), ...integrations];
}

let all: Surface[] | null = null;
export function surfaces(): readonly Surface[] {
  return (all ??= build());
}

export function surfaceById(id: string): Surface | undefined {
  return surfaces().find((s) => s.id === id);
}

/** The surface a visited path belongs to: the longest prefix, or null when no surface owns it. */
export function surfaceForPath(path: string): Surface | null {
  const p = bare(path);
  let best: Surface | null = null;
  let length = 0;
  for (const s of surfaces()) for (const own of s.paths) if (under(own, p) && own.length > length) ((best = s), (length = own.length));
  return best;
}

/** Projects in their own repository that the site has a card for, for the drift test. */
export const separateProjectPaths = (): string[] => [...PROJECT_CARDS, ...OWNER_ONLY_CARDS].filter((c) => c.separateApp).map((c) => bare(c.href));

/** The page path a route file serves, or null for a file that is not a page. */
export function pathOfRouteFile(file: string): string | null {
  const m = /^src\/routes(\/.*)?\/\+(?:page|layout)(?:\.server)?\.(?:svelte|ts)$/.exec(file);
  if (!m) return null;
  const parts = (m[1] ?? '').split('/').filter((s) => s && !/^\(.*\)$/.test(s));
  const stop = parts.findIndex((s) => s.startsWith('['));
  return `/${(stop < 0 ? parts : parts.slice(0, stop)).join('/')}`;
}
