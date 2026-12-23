/**
 * What the studio's parts share: the draft, the page in the preview, which
 * part of the site a change goes to, and what is showing. One per visit, made
 * by the route and handed down in context.
 */
import { invalidateAll } from '$app/navigation';
import { getContext, setContext, tick } from 'svelte';
import { GRID_TOKENS, kindReads } from '$lib/design/controls';
import { diffStudio, type Names } from '$lib/design/diff';
import { importDesign } from '$lib/design/exchange';
import { faintParts, sayFaint, type Faint } from '$lib/design/legible';
import {
  emptyLayer,
  layerIsEmpty,
  mergeLayers,
  normaliseStudio,
  routeCovers,
  scopeCovers,
  scopeSpecificity,
  scopesFor,
  type GridToken,
  type Scope,
  type StudioSettings,
  type ThemeLayer,
} from '$lib/design/model';
import { share, type FamilyId, type Measured } from '$lib/design/score';
import { settingById, type SectionId, type Setting } from '$lib/design/settings';
import { routeFor } from '$lib/design/studio-filter';
import { LAYOUT_LABELS } from '$lib/design/studio-permanent';
import type { LayoutName } from '$lib/layout/layouts';
import type { ProjectsView } from '$lib/projects/view-choice';
import type { PageData } from '../../../../routes/admin/estate/design-system/studio/$types';
import { act } from './actions';
import { Draft } from './draft.svelte';
import { copyText } from './files';

export type StudioData = Pick<PageData, 'settings' | 'history' | 'versions' | 'trying' | 'opened' | 'scores' | 'layouts' | 'sections' | 'requested' | 'frameTicket' | 'picker' | 'notListed' | 'pages'>;
export type StudioPage = StudioData['pages'][number];
export type Target = Pick<Scope, 'route' | 'exact'>;
export const sameTarget = (a: Target, b: Target) => a.route === b.route && a.exact === b.exact;

/** What the stage shows: the draft once, or two or three frames side by side. */
export type View = 'one' | 'both' | 'widths' | 'designs';
/** A design to put in a frame: `draft`, `live`, `original`, or a version's id. */
export type DesignRef = string;

export const DEVICES = [
  { id: 'computer', label: 'Computer', w: 1440, h: 900 },
  { id: 'tablet', label: 'Tablet', w: 820, h: 1180 },
  { id: 'phone', label: 'Phone', w: 390, h: 844 },
] as const;
export const WIDTH = { min: 320, max: 1920 };

/** What the studio last said, and one thing to do about it. */
interface Message {
  text: string;
  bad?: boolean;
  act?: { label: string; run: () => void };
}
/** What the server answers about what is on the site. */
type OnSite = Pick<StudioData, 'settings' | 'history' | 'versions' | 'trying'>;

/** The two things every other part is worked out from, made first. */
class Base {
  data = $state.raw<StudioData>()!;
  draft: Draft;
  constructor(data: StudioData) {
    this.data = data;
    this.draft = new Draft(data.settings);
  }
}

export class Studio extends Base {
  // ——— the page in the preview ———
  path = $state('/');
  view = $state<View>('one');
  width = $state(1440);
  ground = $state<'page' | 'night' | 'day'>('page');
  zoom = $state<'fit' | number>('fit');
  /** How big the page is drawn, once fitted. */
  shownAt = $state(1);
  /** The two designs compared. */
  left = $state<DesignRef>('live');
  right = $state<DesignRef>('draft');
  /** Held down: what is on the site, in place of the draft. */
  peek = $state(false);
  /** Clicking the page picks a part of it, rather than following its links. */
  picking = $state(true);
  picked = $state.raw<Element | null>(null);
  /** Goes up each time the draft is drawn, so what was read off the page is read again. */
  painted = $state(0);
  /** A way to draw /projects, looked at in the preview; null for the one it has. */
  projectsView = $state<ProjectsView | null>(null);
  /** A spacing setting whose parts are outlined. */
  highlight = $state.raw<(typeof GRID_TOKENS)[number] | null>(null);
  /** Parts outlined by the Check section. */
  marked = $state.raw<Element[]>([]);

  /** Goes up at each press inside a frame, which this page never hears: open menus close on it. */
  touched = $state(0);

  // ——— the panels ———
  section = $state<SectionId | null>('looks');
  finding = $state(false);
  message = $state.raw<Message | null>(null);
  /** The page in the preview's main frame. */
  doc = $state.raw<Document | null>(null);
  /** A file is being dragged over the studio, or over a page in it. */
  dropping = $state(false);
  /** What the last file brought in had that the studio did not take. */
  leftOut = $state.raw<string[]>([]);
  /** Text the browser would not copy, shown to be copied by hand. */
  copying = $state('');

  // ——— what the page answers to ———
  /** Settings that do something on this page, by section, once a section has been tried. */
  tried = $state.raw<Partial<Record<SectionId, Set<string>>>>({});
  moves = $derived(this.section ? (this.tried[this.section] ?? null) : null);
  score = $state.raw<Measured | null>(null);

  constructor(data: StudioData) {
    super(data);
    const asked = data.requested;
    if (asked && 'path' in asked) this.path = asked.path;
    if (asked && 'error' in asked) this.message = { text: asked.error };
  }

  routes = $derived(this.data.pages.map((p) => p.route));
  pageByRoute = $derived(new Map(this.data.pages.map((p) => [p.route, p])));
  layoutByName = $derived(Object.fromEntries(this.data.layouts.map((l) => [l.name, l])) as Record<string, StudioData['layouts'][number]>);
  /** The page in the preview, by its report route (a followed link may be `/blog/[slug]`). */
  current = $derived.by<StudioPage | null>(() => this.pageByRoute.get(routeFor(this.path, this.routes) ?? '') ?? null);
  routeId = $derived(this.current?.route ?? this.path);
  pageName = $derived(this.current?.name ?? this.path);

  /** What the preview loads for a route: itself, or the real item the picker has for it. */
  pathFor = (route: string): string | null => this.data.picker.find((e) => e.route === route)?.path ?? null;
  show = (route: string) => {
    const p = this.pathFor(route);
    if (p) this.path = p;
  };
  layoutOf = (p: StudioPage): string => this.draft.now.pageLayouts[p.route] ?? p.layout ?? (p.route.startsWith('/admin') ? 'column' : 'stream');
  /** The layout of the page in the preview, if it is on one. */
  pageLayout = $derived(this.current?.onLayout ? (this.layoutOf(this.current) as LayoutName) : null);

  // ——— where a change goes: every page, a section, or one page ———

  /** 'site', 'route', 'page', or `section:<route>` for a part of the site the page is in. */
  kind = $state('site');
  /** A part chosen from the list, kept while the preview stays inside it. */
  pinned = $state.raw<Target | null>(null);
  /** "Only pages laid out like this", for the spacing settings, while changes go to every page. */
  onlyLayout = $state(false);

  options = $derived.by(() => {
    const o: { kind: string; label: string; target: Target | null; sub: string }[] = [{ kind: 'site', label: 'Every page', target: null, sub: 'The whole site.' }];
    const areas = this.data.sections.filter((a) => routeCovers(a.route, this.path)).sort((a, b) => a.route.length - b.route.length);
    for (const a of areas) o.push({ kind: `section:${a.route}`, label: `All of ${a.label}`, target: { route: a.route, exact: false }, sub: `${a.route} and the pages under it.` });
    if (this.routeId !== this.path) o.push({ kind: 'route', label: `Every ${this.pageName}`, target: { route: this.routeId, exact: true }, sub: 'Every page of this kind.' });
    o.push({ kind: 'page', label: 'Only this page', target: { route: this.path, exact: true }, sub: this.path === '/' ? 'The home page.' : this.path });
    return o;
  });
  target = $derived.by<Target | null>(() => {
    if (this.pinned && scopeCovers(this.pinned, this.routeId, this.path)) return this.pinned;
    const hit = this.options.find((o) => o.kind === this.kind);
    if (hit) return hit.target;
    // The preview moved out of what was chosen: never widen to every page by
    // surprise; take the same kind of choice here, else this page.
    if (this.kind === 'site') return null;
    return (this.kind.startsWith('section:') ? this.options.find((o) => o.kind.startsWith('section:')) : undefined)?.target ?? this.options.at(-1)!.target;
  });
  targetName = $derived(this.target ? this.scopeName(this.target) : 'Every page');
  site = $derived(this.target === null);

  /** What the chosen part sets itself (read it here; change it with `edit`). */
  layer = $derived<ThemeLayer>(this.target ? (this.draft.now.scopes.find((sc) => sameTarget(sc, this.target!)) ?? emptyLayer()) : this.draft.now);
  /** What it would wear without that. */
  inherited = $derived.by<ThemeLayer>(() => {
    const target = this.target;
    if (!target) return emptyLayer();
    const s = this.draft.clean;
    const rank = scopeSpecificity(target);
    return scopesFor(s, this.routeId, this.path)
      .filter((sc) => !sameTarget(sc, target) && scopeSpecificity(sc) < rank)
      .reduce<ThemeLayer>((acc, sc) => mergeLayers(acc, sc), s);
  });
  /** Change the chosen part, making its layer if this is its first change. */
  edit = (fn: (l: ThemeLayer) => void, record = true) => this.#change(this.target, fn, record);
  #change(target: Target | null, fn: (l: ThemeLayer) => void, record: boolean) {
    const d = this.draft.now;
    if (!target) fn(d);
    else {
      let i = d.scopes.findIndex((sc) => sameTarget(sc, target));
      if (i < 0) {
        d.scopes.push({ ...emptyLayer(), ...target });
        i = d.scopes.length - 1;
      }
      fn(d.scopes[i]);
      if (record && layerIsEmpty(d.scopes[i])) d.scopes.splice(i, 1);
    }
    if (record) this.draft.commit();
  }
  /** What a part of the site has of its own, if anything. */
  scopeAt = (at: Target): Scope | undefined => this.draft.now.scopes.find((sc) => sameTarget(sc, at));
  /** The colour a part of the site opens in; none is the one it was given ($lib/design/grounds). */
  openIn = (at: Target, ground: ThemeLayer['ground']) =>
    this.#change(at, (l) => {
      if (ground) l.ground = ground;
      else delete l.ground;
    }, true);
  /** Show a part of the site, and send changes to all of it. */
  goToPart = (route: string) => {
    this.show(route);
    this.pinned = null;
    this.kind = this.options.some((o) => o.kind === `section:${route}`) ? `section:${route}` : 'page';
  };
  aim = (kind: string) => {
    this.pinned = null;
    this.kind = kind;
  };
  /** A part of the site in a word or two, for a small poster. */
  shortName = (route: string): string => this.data.sections.find((x) => x.route === route)?.label ?? this.pageByRoute.get(route)?.name.split(' · ').at(-1) ?? route;
  scopeName(sc: Target): string {
    const named = this.pageByRoute.get(sc.route)?.name;
    if (!sc.exact) return `All of ${this.data.sections.find((x) => x.route === sc.route)?.label ?? named ?? sc.route}`;
    return `${sc.route.includes('[') ? 'Every' : 'Only'} ${named ?? sc.route}`;
  }
  /** Go to a part of the site that has a design of its own, and change that. */
  editScope = (sc: Scope) => {
    if (!scopeCovers(sc, this.routeId, this.path)) {
      const to = this.pathFor(sc.route) ?? (sc.route.includes('[') ? null : sc.route);
      if (to) this.path = to;
    }
    this.pinned = { route: sc.route, exact: sc.exact };
  };
  removeScope = (sc: Target) => {
    this.draft.now.scopes = this.draft.now.scopes.filter((x) => !sameTarget(x, sc));
    this.pinned = null;
    this.draft.commit();
  };

  // ——— designs by name ———

  /** What the owner's own pages wear now: the version being tried, else what is published. */
  worn = $derived<StudioSettings>(this.data.versions.find((v) => v.id === this.data.trying)?.settings ?? this.draft.saved);
  designOf = (ref: DesignRef): StudioSettings => {
    if (ref === 'draft') return this.peek ? this.draft.saved : this.draft.clean;
    if (ref === 'original') return ORIGINAL;
    return this.data.versions.find((v) => v.id === ref)?.settings ?? this.draft.saved;
  };
  nameOfDesign = (ref: DesignRef): string =>
    ref === 'draft' ? 'Your draft' : ref === 'live' ? 'On the site now' : ref === 'original' ? 'The original' : (this.data.versions.find((v) => v.id === ref)?.name ?? 'On the site now');

  names: Names = {
    scope: (sc) => this.scopeName(sc),
    page: (route) => this.pageByRoute.get(route)?.name ?? route,
    layout: (name) => LAYOUT_LABELS[name] ?? name,
  };
  /** What publishing would change, line by line. */
  changes = $derived(diffStudio(this.draft.saved, this.draft.clean, this.names));
  /** Words in the draft that are hard to read, worst first. */
  faint = $derived(faintParts(this.draft.clean));
  sayFaint = (f: Faint) => `${f.scope ? `${this.scopeName(f.scope)}: ` : ''}${sayFaint(f)}`;

  // ——— on to the site ———

  /** Send a design to the site, over the one it was made from. True when the site took it. */
  async #send(settings: string): Promise<StudioSettings | null> {
    const r = await act<{ saved: StudioSettings; history: StudioData['history'] }>('save', { settings, base: this.draft.base });
    if (r.ok) {
      this.data = { ...this.data, history: r.data.history, trying: null };
      return r.data.saved;
    }
    const there = r.data?.onSite as Pick<OnSite, 'settings' | 'history'> | undefined;
    if (there) {
      this.data = { ...this.data, history: there.history };
      this.draft.siteMoved(there.settings, true);
    }
    this.say(r.error, true);
    return null;
  }
  publish = async (): Promise<boolean> => {
    const before = $state.snapshot(this.draft.saved) as StudioSettings;
    const sent = this.draft.key;
    const saved = await this.#send(sent);
    if (!saved) return false;
    this.draft.published(saved, sent);
    this.message = { text: 'Published. The site now looks like the preview.', act: { label: 'Undo this publish', run: () => void this.unpublish(before) } };
    await invalidateAll();
    return true;
  };
  /** Put back the design that was on the site before. What was published stays as the draft, to put right. */
  unpublish = async (before: StudioSettings): Promise<void> => {
    const saved = await this.#send(JSON.stringify(before));
    if (!saved) return;
    const mine = this.draft.dirty ? null : this.draft.clean;
    this.draft.siteMoved(saved);
    if (mine) this.draft.replace(mine);
    this.say('The site is back as it was. What you had published is still here as your draft.');
    await invalidateAll();
  };
  #asked = 0;
  /** Look again at what is on the site: another tab or device may have published. */
  refresh = async (): Promise<void> => {
    if (Date.now() - this.#asked < 4000) return;
    this.#asked = Date.now();
    const r = await act<OnSite>('onSite');
    if (!r.ok) return;
    const { settings, ...rest } = r.data;
    this.data = { ...this.data, ...rest };
    if (!this.draft.siteMoved(settings)) return;
    this.say(this.draft.dirty ? 'Another tab or device has published since. Your changes are still here, and Publish now lists them against what is on the site.' : 'Another tab or device has published since. This is that design.');
  };
  /** Bring a design in from text: a studio file, a design-token file. */
  bringIn = (text: string): string | null => {
    const r = importDesign(text, this.draft.clean);
    this.leftOut = [];
    if (!r.ok) return r.error;
    this.draft.replace(r.settings);
    this.leftOut = r.ignored;
    const n = this.changes.length;
    const what = r.what === 'design tokens' ? `${r.used} token${r.used === 1 ? ' is' : 's are'}` : 'That design is';
    const left = r.ignored.length ? ` ${r.ignored.length} value${r.ignored.length === 1 ? ' was' : 's were'} left out: All, Import lists ${r.ignored.length === 1 ? 'it' : 'them'}.` : '';
    this.say(`${what} now in your draft, with ${n} change${n === 1 ? '' : 's'} from the site. Undo takes ${r.what === 'design tokens' && r.used !== 1 ? 'them' : 'it'} out again.${left}`);
    return null;
  };
  bringFile = async (f: File | null | undefined): Promise<string | null> => {
    if (!f) return null;
    return f.size > 1_000_000 ? 'That file is too big to be a design.' : this.bringIn(await f.text());
  };
  /** Copy it, or show it to be copied by hand where the browser refuses. */
  copy = async (text: string, done = 'Copied.'): Promise<boolean> => {
    const ok = await copyText(text);
    if (!ok) this.copying = text;
    else if (done) this.say(done);
    return ok;
  };

  // ——— a control that cannot show ———

  /**
   * A narrower design on the page in the preview that sets the same thing, so
   * a change made where changes go now would not show here.
   */
  overruled = (settingId: string): { say: string; change: () => void; remove: () => void } | null => {
    const s = settingById(settingId);
    if (!s) return null;
    const d = this.draft.now;
    const name = settingId as GridToken;
    const layout = settingId.startsWith('--') && !(this.onlyLayout && this.site) ? this.pageLayout : null;
    const token = layout && d.layoutTokens[layout]?.[name];
    if (layout && token) {
      const probe = { ...emptyLayer(), tokens: { [name]: token } };
      return {
        say: `Pages laid out as ${LAYOUT_LABELS[layout]} have their own: ${s.say(s.read(probe) ?? token)}.`,
        change: () => {
          this.aim('site');
          this.onlyLayout = true;
        },
        remove: () => {
          const { [name]: _gone, ...rest } = d.layoutTokens[layout] ?? {};
          if (Object.keys(rest).length) d.layoutTokens[layout] = rest;
          else delete d.layoutTokens[layout];
          this.draft.commit();
        },
      };
    }
    const rank = this.target ? scopeSpecificity(this.target) : -1;
    const sc = scopesFor(d, this.routeId, this.path).filter((x) => scopeSpecificity(x) > rank && s.read(x) !== undefined).at(-1);
    if (!sc) return null;
    const who = !sc.exact ? this.scopeName(sc) : sc.route.includes('[') ? 'This kind of page' : 'This page';
    return {
      say: `${who} has its own: ${s.say(s.read(sc)!)}.`,
      change: () => this.editScope(sc),
      remove: () => {
        s.write(sc, undefined);
        if (layerIsEmpty(sc)) d.scopes = d.scopes.filter((x) => !sameTarget(x, sc));
        this.draft.commit();
      },
    };
  };
  /** How much of this page, and of the pages changes go to, follows a family of settings, from the last measuring. */
  follows = (f: FamilyId): { here: number | null; all: number | null } => {
    const { scores, pages } = this.data;
    const target = this.target;
    const sum: [number, number] = [0, 0];
    for (const p of pages) {
      const c = scores[p.route]?.counts[f];
      if (!c || (target && !scopeCovers(target, p.route))) continue;
      sum[0] += c[0];
      sum[1] += c[1];
    }
    const here = scores[this.routeId]?.counts[f];
    return { here: here ? share(here) : null, all: share(sum) };
  };

  // ——— which pages a spacing setting reaches ———

  reach = (c: (typeof GRID_TOKENS)[number]): StudioPage[] => {
    const all = this.data.pages.filter(
      (p) => (p.onLayout && this.layoutByName[this.layoutOf(p)]?.reads.includes(c.name as GridToken)) || Object.keys(p.grids).some((k) => kindReads(c.kinds, k)),
    );
    const target = this.target;
    if (target) return all.filter((p) => scopeCovers(target, p.route));
    return this.onlyLayout && this.pageLayout ? all.filter((p) => p.onLayout && this.layoutOf(p) === this.pageLayout) : all;
  };

  // ——— going to a control ———

  /** Open the section a setting is in, and bring its control into view. */
  goTo = async (s: Setting) => {
    this.section = s.section;
    await tick();
    const el = document.getElementById(s.ctl);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    el?.querySelector<HTMLElement>('input, select, button')?.focus({ preventScroll: true });
    el?.animate([{ backgroundColor: 'var(--accent-tint-25)' }, { backgroundColor: 'transparent' }], { duration: 1800 });
  };
  say = (text: string, bad = false, act?: Message['act']) => {
    this.message = { text, bad, act };
  };
}

const ORIGINAL = normaliseStudio({});

const KEY = Symbol('design-studio');
export const provideStudio = (s: Studio) => setContext(KEY, s);
export const useStudio = () => getContext<Studio>(KEY);
