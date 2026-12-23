/**
 * The design studio's settings: what they are, what each may hold, and which
 * of them a page wears. The studio keeps the owner's live overrides in
 * `app_settings` ('design.studio'); the root layout applies them as one
 * <style> (./css). Edited at /admin/estate/design-system/studio.
 *
 * Everything is set in LAYERS: the whole site is one, and any section or
 * single page can carry its own over it (`scopes`), most specific winning.
 *
 * Client-safe, and in every page's bundle: words, ranges for sliders and
 * pictures belong in ./controls. Every value that reaches CSS passes a
 * validator here first, because the root layout writes it into a <style>.
 *
 * Adding a field to a layer: emptyLayer, cleanLayer, layerIsEmpty,
 * mergeLayers, then ./css and describeLayer in ./controls. model.test.ts sets
 * every field alone and fails if one is dropped on the way.
 */
import { LAYOUT_NAMES, type LayoutName } from '$lib/layout/layouts';
import { GROUNDS, type Ground as PosterGround } from '$lib/now/palette';
import { cleanKnobs, type KnobValues } from './knobs';
import { PAINT_FAMILY_IDS, PAINT_STRENGTH, type PaintSettings } from './paints';
import { PALETTE_KEYS, SCHEMES, STOCK_STATUS, fontById, type Palette, type StatusId } from './themes';

export const STUDIO_KEY = 'design.studio';
/** Where the studio lives. */
export const STUDIO_ROUTE = '/admin/estate/design-system/studio';
/**
 * Pages that keep the original design whatever is published: the studio, so a
 * design can always be undone, and the sign-in page that leads to it.
 */
export const keepsOriginal = (pathname: string): boolean => pathname === STUDIO_ROUTE || /^\/login(\/|$)/.test(pathname);
/** Names the saved version the owner is trying on the real site. It counts for the owner's own session only. */
export const TRY_COOKIE = 'sr_design_try';

/**
 * The shape of the saved settings. Settings saved before a change to what a
 * field means carry a lower number (or none) and are brought up to date once,
 * in `normaliseStudio`.
 *  2: labels and menus have a size of their own (they followed `scales.text`).
 */
export const STUDIO_VERSION = 2;

/** Where a token's stock value is declared, for "Make permanent". */
export const SHEETS = {
  layouts: 'src/lib/styles/sr-layouts.css',
  /** sr-tokens.css is generated from SR-Infra: its source is design/tokens.json there. */
  infra: 'SR-Infra design/tokens.json',
} as const;

/**
 * The grid tokens the studio can change. `initial` is the value declared in
 * `sheet` today: the tests read the sheet and fail if they part company, and
 * scripts/studio-make-permanent.mjs moves both together. One line each: the
 * script edits them by name. Sliders and words for them are in ./controls.
 */
export const GRID_BASE = [
  { name: '--layout-gap', kind: 'length', initial: 'clamp(24px, 3vw, 48px)', sheet: 'layouts' },
  { name: '--tile-gap', kind: 'length', initial: 'var(--sp-14)', sheet: 'infra' },
  { name: '--page-max-wide', kind: 'length', initial: '1500px', sheet: 'infra' },
  { name: '--layout-card-min', kind: 'length', initial: '280px', sheet: 'layouts' },
  { name: '--layout-figure-min', kind: 'length', initial: '160px', sheet: 'layouts' },
  { name: '--layout-chip-min', kind: 'length', initial: '150px', sheet: 'layouts' },
  { name: '--layout-picture-min', kind: 'length', initial: '168px', sheet: 'layouts' },
  { name: '--layout-label', kind: 'length', initial: '180px', sheet: 'layouts' },
  { name: '--layout-trio-start', kind: 'length', initial: '220px', sheet: 'layouts' },
  { name: '--layout-trio-end', kind: 'length', initial: '300px', sheet: 'layouts' },
  { name: '--layout-rail', kind: 'length', initial: '248px', sheet: 'layouts' },
  { name: '--layout-aside', kind: 'length', initial: '340px', sheet: 'layouts' },
  { name: '--layout-split-lead', kind: 'ratio', initial: 'minmax(0, 3fr) minmax(0, 2fr)', sheet: 'layouts' },
  { name: '--layout-split-side', kind: 'ratio', initial: 'minmax(0, 2fr) minmax(0, 3fr)', sheet: 'layouts' },
  { name: '--layout-side-head', kind: 'ratio', initial: 'minmax(0, 1fr) minmax(0, 2.4fr)', sheet: 'layouts' },
  { name: '--layout-panel-min', kind: 'length', initial: '520px', sheet: 'layouts' },
] as const satisfies readonly { name: `--${string}`; kind: 'length' | 'ratio'; initial: string; sheet: keyof typeof SHEETS }[];

export type GridToken = (typeof GRID_BASE)[number]['name'];
export const GRID_TOKEN_NAMES = GRID_BASE.map((t) => t.name) as readonly GridToken[];

// ——— scales: text size and room ——————————————————————————————————————————
//
// Levers that are one number each, multiplying a family of tokens rather than
// adding twenty sliders. A scale of 1 writes nothing, so the site's CSS is
// what it was. The stock values are the token sheet's (sr-tokens.css, from
// SR-Infra; the tests read it), scaled as written (`clamp(28px, 3.6vw, 46px)`
// at 1.1 is `clamp(30.8px, 3.96vw, 50.6px)`), so what the studio applies is
// what "Make permanent" would write.
//
// Left out on purpose: the raw spacing scale (--sp-*), which six declarations
// read, so a slider for it would move almost nothing.

export const SCALE_BASE = [
  {
    // It only goes larger: smaller would make phones zoom into forms.
    id: 'text', min: 1, max: 1.3,
    tokens: {
      '--fs-body-lg': '1.1875rem',
      '--fs-body': '1.0625rem',
      '--fs-body-sm': '1rem',
    },
  },
  {
    // Smaller would take labels under the 12px floor.
    id: 'labels', min: 1, max: 1.3,
    tokens: {
      '--fs-nav': '0.875rem',
      '--fs-label': '0.875rem',
      '--fs-label-xs': '0.8125rem',
    },
  },
  {
    id: 'headings', min: 0.8, max: 1.25,
    tokens: {
      '--fs-title-hero': 'clamp(38px, 6vw, 84px)',
      '--fs-title-section': 'clamp(28px, 3.6vw, 46px)',
      '--fs-figure': '2.125rem',
      '--fs-display-hero': '6.5rem',
      '--fs-display-xl': '8.25rem',
      '--fs-display-lg': '6.5rem',
      '--fs-display-md': '4.5rem',
      '--fs-display-sm': '2.25rem',
      '--fs-display-xs': '1.375rem',
      '--fs-num-xl': '5.5rem',
      '--fs-num-lg': '3.375rem',
      '--fs-num-md': '1.4375rem',
    },
  },
  {
    id: 'room', min: 0.7, max: 1.3,
    tokens: {
      '--gutter': 'clamp(20px, 3vw, 44px)',
      '--band-y-hero': 'clamp(30px, 3.6vw, 52px)',
      '--band-y-section': 'clamp(44px, 5vw, 76px)',
      '--band-y-detail': 'clamp(30px, 3.6vw, 48px)',
      '--head-gap': 'clamp(28px, 3.5vw, 44px)',
      '--card-gap': 'clamp(18px, 2vw, 28px)',
      '--split-gap': 'clamp(24px, 3vw, 44px)',
      '--tile-pad': 'var(--sp-18)',
      '--tile-pad-paper': 'var(--sp-20)',
      '--panel-pad': 'var(--sp-22)',
      '--panel-gap': 'var(--sp-16)',
    },
  },
] as const satisfies readonly ScaleBase[];

export interface ScaleBase {
  id: string;
  min: number;
  max: number;
  /** Token -> its stock value in the sheet. */
  tokens: Record<string, string>;
}
export type ScaleId = (typeof SCALE_BASE)[number]['id'];
export const SCALE_IDS = SCALE_BASE.map((s) => s.id) as readonly ScaleId[];

/** A scale is a bounded number, kept to two places. */
export function isScale(id: string, v: unknown): v is number {
  const def = (SCALE_BASE as readonly ScaleBase[]).find((s) => s.id === id);
  return !!def && typeof v === 'number' && Number.isFinite(v) && v >= def.min && v <= def.max;
}

/** The line heights "Line spacing" multiplies: `--lh-base` is the page's own (app.css), the rest sr-tokens.css's. */
export const LEADINGS = { '--lh-base': 1.5, '--lh-body': 1.55, '--lh-strap': 1.6, '--lh-note': 1.55 } as const;

// ——— the settings ————————————————————————————————————————————————————————

export type DayNight = { day?: string; night?: string };

/** How the type is set: faces by role, headline weight and tracking, and how ordinary text reads. */
export interface TypeSettings {
  display?: string;
  body?: string;
  mono?: string;
  /** Headline weight, 300 to 900. */
  weight?: number;
  /** Headline letter spacing in em, -0.06 to 0.12. */
  tracking?: number;
  /** Line spacing of ordinary text, as a multiple of the stock, 0.9 to 1.35. */
  leading?: number;
  /** Weight of ordinary text, 350 to 550. */
  bodyWeight?: number;
  /** Letter spacing of ordinary text in em, -0.01 to 0.05. */
  bodyTracking?: number;
}

/**
 * One layer of design: everything the studio can set. The whole site is one
 * layer (the settings themselves); a section or a single page can carry a
 * layer of its own over it (`scopes`). Any field left unset falls through to
 * the layer below, and finally to the stock system.
 */
export interface ThemeLayer {
  /** Grid and page token overrides. */
  tokens: Partial<Record<GridToken, string>>;
  /** Text size and room, as multiples of the stock sizes (see SCALE_BASE). */
  scales: Partial<Record<ScaleId, number>>;
  /** The accent per ground: day is the paper ground, night every dark one. */
  accent: DayNight;
  /** The second colour (--accent-ink): information, "fact", the second chart series. */
  second: DayNight;
  /** The colours the page is painted from, per ground. */
  palette: { day?: Palette; night?: Palette };
  /** The colour scheme this layer's palette came from (a label only). */
  scheme?: string;
  /** The highlighter colour of selected and marked text. */
  highlight?: string;
  /** How strong the accent's washes are, 0.4 to 2 (1 is the stock). */
  tints?: number;
  /** Paper texture strength, 0 to 1 (1 is the stock). */
  grain?: number;
  type: TypeSettings;
  /** Good, warning and error colours, per ground. */
  status: Partial<Record<StatusId, DayNight>>;
  /** Shape, lines, density, buttons, labels, opener and motion (./knobs). */
  knobs: KnobValues;
  /** What the posters are painted from (./paints). Unset, each family follows a colour above. */
  paints: PaintSettings;
  /**
   * The colour these pages open in (./grounds). On a section or a page it wins
   * over the site's own list; sitewide it reaches only pages with none there.
   */
  ground?: PosterGround;
}

/** A layer for part of the site: a section (the route and everything under it) or one page. */
export interface Scope extends ThemeLayer {
  /** A route id ('/blog/[slug]') or a path ('/blog/a-post'). */
  route: string;
  /** One page only; otherwise the route and every page under it. */
  exact: boolean;
}

export interface StudioSettings extends ThemeLayer {
  /** STUDIO_VERSION when these were last tidied. */
  v: number;
  /** Sections and pages with a design of their own, over the sitewide one. */
  scopes: Scope[];
  /** Token overrides inside one page layout (on top of the layout's own). */
  layoutTokens: Partial<Record<LayoutName, Partial<Record<GridToken, string>>>>;
  /** Route id -> layout, over the registry in page-layouts.ts. */
  pageLayouts: Record<string, LayoutName>;
  /** The ground a first-time visitor sees, before they choose one. Night unless set. */
  mode?: 'day' | 'night';
  updatedAt?: string;
}

export function emptyLayer(): ThemeLayer {
  return { tokens: {}, scales: {}, accent: {}, second: {}, palette: {}, type: {}, status: {}, knobs: {}, paints: {} };
}
export const EMPTY_STUDIO: StudioSettings = { v: STUDIO_VERSION, ...emptyLayer(), scopes: [], layoutTokens: {}, pageLayouts: {} };

// ——— validation ——————————————————————————————————————————————————————————

const HEX = /^#[0-9a-f]{6}$/i;
/** The characters a length needs, no ; { } < > : or quotes. `isTokenValue` checks the functions named in it. */
const LENGTH = /^(?:[\d.]+(?:px|rem|em|vw|vh|%|ch)|0|var\(--[a-z0-9-]+\)|(?:clamp|min|max|calc)\([\d.a-z%(),\s+\-*/]*\))$/i;
const RATIO = /^minmax\(0, [\d.]+fr\) minmax\(0, [\d.]+fr\)$/;
const ROUTE = /^\/[\w\-/[\]().@]*$/;

export function isHex(v: unknown): v is string {
  return typeof v === 'string' && HEX.test(v);
}
export function isRoute(v: unknown): v is string {
  return typeof v === 'string' && v.length <= 200 && ROUTE.test(v);
}

export function isTokenValue(name: GridToken, v: unknown): v is string {
  if (typeof v !== 'string' || v.length > 80) return false;
  const def = GRID_BASE.find((t) => t.name === name);
  if (!def) return false;
  if (def.kind === 'ratio') return RATIO.test(v);
  if (!LENGTH.test(v)) return false;
  // A comment would swallow the rest of the sheet, and url() is no length.
  if (/\/\*|\*\//.test(v)) return false;
  if ([...v.matchAll(/([a-z-]*)\(/gi)].some(([, fn]) => fn && !/^(?:clamp|min|max|calc|var)$/i.test(fn))) return false;
  let depth = 0;
  for (const c of v) {
    if (c === '(') depth++;
    if (c === ')' && --depth < 0) return false;
  }
  return depth === 0;
}

function cleanTokens(raw: unknown): Partial<Record<GridToken, string>> {
  const out: Partial<Record<GridToken, string>> = {};
  if (!raw || typeof raw !== 'object') return out;
  // Saved before the section types: the one tile size was the cards'.
  const legacy = raw as Record<string, unknown>;
  if (legacy['--layout-tile-min'] !== undefined && legacy['--layout-card-min'] === undefined) {
    raw = { ...legacy, '--layout-card-min': legacy['--layout-tile-min'] };
  }
  for (const name of GRID_TOKEN_NAMES) {
    const v = (raw as Record<string, unknown>)[name];
    if (isTokenValue(name, v)) out[name] = v.trim();
  }
  return out;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function cleanPair(raw: unknown): DayNight {
  const r = obj(raw);
  const out: DayNight = {};
  if (isHex(r.day)) out.day = r.day.toLowerCase();
  if (isHex(r.night)) out.night = r.night.toLowerCase();
  return out;
}

function cleanPalette(raw: unknown): Palette | undefined {
  const r = obj(raw);
  const out: Palette = {};
  for (const k of PALETTE_KEYS) if (isHex(r[k])) out[k] = (r[k] as string).toLowerCase();
  return Object.keys(out).length ? out : undefined;
}

/** A number in range, rounded to `dp` places, else nothing. */
function num(v: unknown, min: number, max: number, dp = 2): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) return undefined;
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}

function cleanType(raw: unknown): TypeSettings {
  const r = obj(raw);
  const out: TypeSettings = {};
  for (const role of ['display', 'body', 'mono'] as const) {
    const f = fontById(typeof r[role] === 'string' ? (r[role] as string) : undefined);
    if (f && f.roles.includes(role)) out[role] = f.id;
  }
  const w = num(r.weight, 300, 900, 0);
  if (w !== undefined && w % 100 === 0) out.weight = w;
  const tr = num(r.tracking, -0.06, 0.12, 3);
  if (tr !== undefined) out.tracking = tr;
  const leading = num(r.leading, 0.9, 1.35, 2);
  if (leading !== undefined) out.leading = leading;
  const bodyWeight = num(r.bodyWeight, 350, 550, 0);
  if (bodyWeight !== undefined) out.bodyWeight = bodyWeight;
  const bodyTracking = num(r.bodyTracking, -0.01, 0.05, 3);
  if (bodyTracking !== undefined) out.bodyTracking = bodyTracking;
  return out;
}

function cleanStatus(raw: unknown): ThemeLayer['status'] {
  const r = obj(raw);
  const out: ThemeLayer['status'] = {};
  for (const id of Object.keys(STOCK_STATUS) as StatusId[]) {
    const p = cleanPair(r[id]);
    if (p.day || p.night) out[id] = p;
  }
  return out;
}

function cleanPaints(raw: unknown): PaintSettings {
  const r = obj(raw);
  const out: PaintSettings = {};
  for (const f of PAINT_FAMILY_IDS) if (isHex(r[f])) out[f] = r[f].toLowerCase();
  const strength = num(r.strength, PAINT_STRENGTH.min, PAINT_STRENGTH.max);
  if (strength !== undefined) out.strength = strength;
  return out;
}

/** Scales, dropped at 1 sitewide (nothing to say); a section or page keeps 1 to undo the site's. */
function cleanScales(raw: unknown, keepOne: boolean, from: number): ThemeLayer['scales'] {
  let r = obj(raw);
  // Labels and menus grew with the text until they had a size of their own.
  if (from < 2 && r.text !== undefined && r.labels === undefined) r = { ...r, labels: r.text };
  const out: ThemeLayer['scales'] = {};
  for (const id of SCALE_IDS) {
    const v = r[id];
    if (!isScale(id, v)) continue;
    const k = Math.round(v * 100) / 100;
    if (k !== 1 || keepOne) out[id] = k;
  }
  return out;
}

function cleanLayer(raw: unknown, scope: boolean, from: number): ThemeLayer {
  const r = obj(raw);
  const pal = obj(r.palette);
  const palette: ThemeLayer['palette'] = {};
  const day = cleanPalette(pal.day);
  const night = cleanPalette(pal.night);
  if (day) palette.day = day;
  if (night) palette.night = night;
  const layer: ThemeLayer = {
    tokens: cleanTokens(r.tokens),
    scales: cleanScales(r.scales, scope, from),
    accent: cleanPair(r.accent),
    second: cleanPair(r.second),
    palette,
    type: cleanType(r.type),
    status: cleanStatus(r.status),
    knobs: cleanKnobs(r.knobs, scope),
    paints: cleanPaints(r.paints),
  };
  if (typeof r.scheme === 'string' && SCHEMES.some((s) => s.id === r.scheme)) layer.scheme = r.scheme;
  if (isHex(r.highlight)) layer.highlight = r.highlight.toLowerCase();
  const tints = num(r.tints, 0.4, 2);
  if (tints !== undefined) layer.tints = tints;
  const grain = num(r.grain, 0, 1);
  if (grain !== undefined) layer.grain = grain;
  if ((GROUNDS as readonly unknown[]).includes(r.ground)) layer.ground = r.ground as PosterGround;
  return layer;
}

/** Does this layer change nothing? */
export function layerIsEmpty(l: ThemeLayer): boolean {
  return (
    !Object.keys(l.tokens).length &&
    !Object.keys(l.scales).length &&
    !l.accent.day &&
    !l.accent.night &&
    !l.second.day &&
    !l.second.night &&
    !l.palette.day &&
    !l.palette.night &&
    !Object.keys(l.type).length &&
    !Object.keys(l.status).length &&
    !Object.keys(l.knobs).length &&
    !Object.keys(l.paints).length &&
    l.ground === undefined &&
    l.highlight === undefined &&
    l.tints === undefined &&
    l.grain === undefined
  );
}

/** Whatever came from the database or a form, reduced to valid settings. */
export function normaliseStudio(raw: unknown): StudioSettings {
  const r = obj(raw);
  const from = typeof r.v === 'number' ? r.v : 1;
  const layoutTokens: StudioSettings['layoutTokens'] = {};
  for (const name of LAYOUT_NAMES) {
    const t = cleanTokens(obj(r.layoutTokens)[name]);
    if (Object.keys(t).length) layoutTokens[name] = t;
  }
  const pageLayouts: Record<string, LayoutName> = {};
  for (const [route, name] of Object.entries(obj(r.pageLayouts))) {
    if (isRoute(route) && (LAYOUT_NAMES as readonly string[]).includes(name as string)) pageLayouts[route] = name as LayoutName;
  }

  const scopes: Scope[] = [];
  const add = (route: string, exact: boolean, layer: ThemeLayer) => {
    if (layerIsEmpty(layer) || scopes.some((s) => s.route === route && s.exact === exact)) return;
    scopes.push({ route, exact, ...layer });
  };
  if (Array.isArray(r.scopes)) {
    for (const sc of r.scopes.slice(0, 200)) {
      const o = obj(sc);
      if (isRoute(o.route)) add(o.route, o.exact === true, cleanLayer(o, true, from));
    }
  }
  // Saved before scopes: per-section accents were their own list.
  if (Array.isArray(r.pageAccents)) {
    for (const pa of r.pageAccents.slice(0, 100)) {
      const o = obj(pa);
      if (isRoute(o.route)) add(o.route, false, { ...emptyLayer(), accent: cleanPair(o) });
    }
  }

  const out: StudioSettings = { v: STUDIO_VERSION, ...cleanLayer(r, false, from), scopes, layoutTokens, pageLayouts };
  if (r.mode === 'day' || r.mode === 'night') out.mode = r.mode;
  if (typeof r.updatedAt === 'string') out.updatedAt = r.updatedAt;
  return out;
}

// ——— which layers a page wears ———————————————————————————————————————————

/** Does a section's route cover this route id or path? */
export function routeCovers(prefix: string, routeId: string): boolean {
  if (prefix === '/') return routeId === '/';
  return routeId === prefix || routeId.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`);
}

/** Does a scope apply to the page with this route id and path? */
export function scopeCovers(sc: Pick<Scope, 'route' | 'exact'>, routeId: string, pathname = routeId): boolean {
  if (sc.exact) return sc.route === routeId || sc.route === pathname;
  return routeCovers(sc.route, routeId) || routeCovers(sc.route, pathname);
}

/** How specific a scope is: sections by depth, then a route's pages, then one path. */
export function scopeSpecificity(sc: Pick<Scope, 'route' | 'exact'>): number {
  if (!sc.exact) return sc.route.length;
  return 1000 + (sc.route.includes('[') ? 0 : 500);
}

/** The scopes a page wears, least specific first. */
export function scopesFor(s: StudioSettings, routeId: string, pathname = routeId): Scope[] {
  return s.scopes.filter((sc) => scopeCovers(sc, routeId, pathname)).sort((a, b) => scopeSpecificity(a) - scopeSpecificity(b));
}

/** `top` over `base`: every field `top` sets wins. */
export function mergeLayers(base: ThemeLayer, top: ThemeLayer): ThemeLayer {
  const palette: ThemeLayer['palette'] = {};
  for (const g of ['day', 'night'] as const) {
    const m = { ...(base.palette[g] ?? {}), ...(top.palette[g] ?? {}) };
    if (Object.keys(m).length) palette[g] = m;
  }
  const status: ThemeLayer['status'] = {};
  for (const id of Object.keys(STOCK_STATUS) as StatusId[]) {
    const m = { ...(base.status[id] ?? {}), ...(top.status[id] ?? {}) };
    if (Object.keys(m).length) status[id] = m;
  }
  return {
    tokens: { ...base.tokens, ...top.tokens },
    scales: { ...base.scales, ...top.scales },
    accent: { ...base.accent, ...top.accent },
    second: { ...base.second, ...top.second },
    palette,
    scheme: top.scheme ?? base.scheme,
    highlight: top.highlight ?? base.highlight,
    tints: top.tints ?? base.tints,
    grain: top.grain ?? base.grain,
    type: { ...base.type, ...top.type },
    status,
    knobs: { ...base.knobs, ...top.knobs },
    paints: { ...base.paints, ...top.paints },
    ground: top.ground ?? base.ground,
  };
}

/** The design in force on a page: the sitewide layer, then each scope over it. */
export function resolveLayer(s: StudioSettings, routeId: string, pathname = routeId): ThemeLayer {
  if (keepsOriginal(pathname)) return emptyLayer();
  return scopesFor(s, routeId, pathname).reduce<ThemeLayer>((acc, sc) => mergeLayers(acc, sc), s);
}

/** The accent in force on a route: the most specific scope's, else the sitewide one. */
export function accentFor(s: StudioSettings, routeId: string, pathname = routeId): DayNight {
  const { day, night } = resolveLayer(s, routeId, pathname).accent;
  return { day, night };
}
