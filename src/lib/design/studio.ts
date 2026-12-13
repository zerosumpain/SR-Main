/**
 * The design studio: the owner's live overrides of the grid system and the
 * accent, kept in `app_settings` ('design.studio') and applied sitewide by the
 * root layout as one <style> (see `studioCss`). Edited at
 * /admin/estate/design-system/studio.
 *
 * Client-safe: no server imports. Every value that reaches CSS passes a
 * validator here first, because the root layout writes it into a <style>.
 */
import { LAYOUT_NAMES, type LayoutName } from '$lib/layout/layouts';

export const STUDIO_KEY = 'design.studio';

/**
 * The grid tokens the studio can change, with what reads each one: `kinds`
 * are .sr-grid kinds (`split/aside` one variant, `split*` every split),
 * `allLayouts` the page layouts' own region gap.
 */
export const GRID_TOKENS = [
  {
    name: '--layout-gap',
    label: 'Region gap',
    kind: 'length',
    initial: 'clamp(24px, 3vw, 48px)',
    help: 'Between a page layout’s regions (rail, main, aside) and inside split and pairs grids.',
    kinds: ['split*', 'pairs'],
    allLayouts: true,
  },
  {
    name: '--tile-gap',
    label: 'Grid gap',
    kind: 'length',
    initial: '14px',
    help: 'The default gap of every .sr-grid that does not set its own.',
    kinds: ['tiles', 'cols', 'media', 'deck'],
    allLayouts: false,
  },
  // Section types: what a grid of tiles holds sets how narrow a tile may get.
  {
    name: '--layout-card-min',
    label: 'Cards',
    kind: 'length',
    initial: '280px',
    help: 'The narrowest card (projects, posts, trips, panels) before cards wrap.',
    kinds: ['tiles', 'cards'],
    allLayouts: false,
  },
  {
    name: '--layout-figure-min',
    label: 'Figures',
    kind: 'length',
    initial: '160px',
    help: 'The narrowest stat tile or short fact.',
    kinds: ['figures', 'deck'],
    allLayouts: false,
  },
  {
    name: '--layout-chip-min',
    label: 'Small tiles',
    kind: 'length',
    initial: '150px',
    help: 'Tags, keys and steps.',
    kinds: ['chips'],
    allLayouts: false,
  },
  {
    name: '--layout-picture-min',
    label: 'Pictures',
    kind: 'length',
    initial: '168px',
    help: 'A gallery’s thumbnails (galleries, image grids, the media kind).',
    kinds: ['pictures', 'media'],
    allLayouts: false,
  },
  {
    name: '--layout-label',
    label: 'Label column',
    kind: 'length',
    initial: '180px',
    help: 'A label beside its text: definition rows, settings, a reader’s meta column.',
    kinds: ['labelled'],
    allLayouts: false,
  },
  {
    name: '--layout-trio-start',
    label: 'Three panes: first',
    kind: 'length',
    initial: '220px',
    help: 'The list or meta pane of a three-pane section.',
    kinds: ['trio'],
    allLayouts: false,
  },
  {
    name: '--layout-trio-end',
    label: 'Three panes: last',
    kind: 'length',
    initial: '300px',
    help: 'The side pane of a three-pane section.',
    kinds: ['trio'],
    allLayouts: false,
  },
  {
    name: '--layout-rail',
    label: 'Rail width',
    kind: 'length',
    initial: '248px',
    help: 'The contents or list column on the left of index, reader and workspace layouts, and split/rail.',
    kinds: ['split/rail'],
    allLayouts: false,
  },
  {
    name: '--layout-aside',
    label: 'Aside width',
    kind: 'length',
    initial: '340px',
    help: 'The notes or inspector column on the right of companion, reader and workspace layouts, and split/aside.',
    kinds: ['split/aside'],
    allLayouts: false,
  },
  {
    name: '--layout-panel-min',
    label: 'Narrowest panel',
    kind: 'length',
    initial: '520px',
    help: 'The dashboard layout’s narrowest panel before panels wrap.',
    kinds: [],
    allLayouts: false,
  },
  {
    name: '--layout-split-lead',
    label: 'Split ratio (lead)',
    kind: 'ratio',
    initial: 'minmax(0, 3fr) minmax(0, 2fr)',
    help: 'The default split: a wider first column.',
    kinds: ['split'],
    allLayouts: false,
  },
  {
    name: '--layout-split-side',
    label: 'Split ratio (side)',
    kind: 'ratio',
    initial: 'minmax(0, 2fr) minmax(0, 3fr)',
    help: 'split/side: a wider second column.',
    kinds: ['split/side'],
    allLayouts: false,
  },
  {
    name: '--layout-side-head',
    label: 'Side headings ratio',
    kind: 'ratio',
    initial: 'minmax(0, 1fr) minmax(0, 2.4fr)',
    help: 'Pages with side headings (settings pages): heading column to content column.',
    kinds: [],
    allLayouts: false,
  },
] as const;

export type GridToken = (typeof GRID_TOKENS)[number]['name'];
export const GRID_TOKEN_NAMES = GRID_TOKENS.map((t) => t.name) as readonly GridToken[];

export interface PageAccent {
  /** A route id ('/health') or a section: it applies to the route and everything under it. */
  route: string;
  day?: string;
  night?: string;
}

export interface StudioSettings {
  /** Sitewide grid token overrides. */
  tokens: Partial<Record<GridToken, string>>;
  /** Token overrides inside one page layout (on top of the layout's own). */
  layoutTokens: Partial<Record<LayoutName, Partial<Record<GridToken, string>>>>;
  /** Route id -> layout, over the registry in page-layouts.ts. */
  pageLayouts: Record<string, LayoutName>;
  /** The accent per theme: day is the paper ground, night every dark one. */
  accent: { day?: string; night?: string };
  /** Per page or section accents, over the sitewide one. Most specific wins. */
  pageAccents: PageAccent[];
  updatedAt?: string;
}

/** Does a page's grid key (`tiles`, `split/aside`) read a token listed for these kinds? */
export function kindReads(kinds: readonly string[], key: string): boolean {
  return kinds.some((k) => (k.endsWith('*') ? key.split('/')[0] === k.slice(0, -1) : k === key));
}

export const EMPTY_STUDIO: StudioSettings = { tokens: {}, layoutTokens: {}, pageLayouts: {}, accent: {}, pageAccents: [] };

// ——— validation ——————————————————————————————————————————————————————————

const HEX = /^#[0-9a-f]{6}$/i;
/** Numbers, units, and the CSS functions a length needs. No ; { } < > : quotes or url(). */
const LENGTH = /^(?:[\d.]+(?:px|rem|em|vw|vh|%|ch)|0|var\(--[a-z0-9-]+\)|(?:clamp|min|max|calc)\([\d.a-z%(),\s+\-*/]*\))$/i;
const RATIO = /^minmax\(0, [\d.]+fr\) minmax\(0, [\d.]+fr\)$/;
const ROUTE = /^\/[\w\-/[\]().@]*$/;

export function isHex(v: unknown): v is string {
  return typeof v === 'string' && HEX.test(v);
}

export function isTokenValue(name: GridToken, v: unknown): v is string {
  if (typeof v !== 'string' || v.length > 80) return false;
  const def = GRID_TOKENS.find((t) => t.name === name);
  if (!def) return false;
  if (def.kind === 'ratio') return RATIO.test(v);
  if (!LENGTH.test(v)) return false;
  let depth = 0;
  for (const c of v) {
    if (c === '(') depth++;
    if (c === ')' && --depth < 0) return false;
  }
  return depth === 0;
}

/** `3 : 2` <-> `minmax(0, 3fr) minmax(0, 2fr)`. */
export function ratioToTracks(a: number, b: number): string | null {
  if (!(a > 0 && b > 0 && a <= 20 && b <= 20)) return null;
  const n = (x: number) => String(Math.round(x * 100) / 100);
  return `minmax(0, ${n(a)}fr) minmax(0, ${n(b)}fr)`;
}
export function tracksToRatio(v: string): [number, number] | null {
  const m = v.match(/^minmax\(0, ([\d.]+)fr\) minmax\(0, ([\d.]+)fr\)$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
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

/** Whatever came from the database or a form, reduced to valid settings. */
export function normaliseStudio(raw: unknown): StudioSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const layoutTokens: StudioSettings['layoutTokens'] = {};
  if (r.layoutTokens && typeof r.layoutTokens === 'object') {
    for (const name of LAYOUT_NAMES) {
      const t = cleanTokens((r.layoutTokens as Record<string, unknown>)[name]);
      if (Object.keys(t).length) layoutTokens[name] = t;
    }
  }
  const pageLayouts: Record<string, LayoutName> = {};
  if (r.pageLayouts && typeof r.pageLayouts === 'object') {
    for (const [route, name] of Object.entries(r.pageLayouts as Record<string, unknown>)) {
      if (ROUTE.test(route) && (LAYOUT_NAMES as readonly string[]).includes(name as string)) pageLayouts[route] = name as LayoutName;
    }
  }
  const a = (r.accent && typeof r.accent === 'object' ? r.accent : {}) as Record<string, unknown>;
  const accent: StudioSettings['accent'] = {};
  if (isHex(a.day)) accent.day = a.day.toLowerCase();
  if (isHex(a.night)) accent.night = a.night.toLowerCase();
  const pageAccents: PageAccent[] = [];
  if (Array.isArray(r.pageAccents)) {
    for (const p of r.pageAccents.slice(0, 100)) {
      if (!p || typeof p !== 'object' || !ROUTE.test((p as PageAccent).route ?? '')) continue;
      const e: PageAccent = { route: (p as PageAccent).route };
      if (isHex((p as PageAccent).day)) e.day = (p as PageAccent).day!.toLowerCase();
      if (isHex((p as PageAccent).night)) e.night = (p as PageAccent).night!.toLowerCase();
      if (e.day || e.night) pageAccents.push(e);
    }
  }
  return {
    tokens: cleanTokens(r.tokens),
    layoutTokens,
    pageLayouts,
    accent,
    pageAccents,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : undefined,
  };
}

// ——— applying ————————————————————————————————————————————————————————————

/** Does a page accent's route cover this route id? */
export function routeCovers(prefix: string, routeId: string): boolean {
  if (prefix === '/') return routeId === '/';
  return routeId === prefix || routeId.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`);
}

/** The accent in force on a route: the most specific page accent, else the sitewide one. */
export function accentFor(s: StudioSettings, routeId: string): { day?: string; night?: string } {
  const hits = s.pageAccents.filter((p) => routeCovers(p.route, routeId)).sort((a, b) => b.route.length - a.route.length);
  return {
    day: hits.find((h) => h.day)?.day ?? s.accent.day,
    night: hits.find((h) => h.night)?.night ?? s.accent.night,
  };
}

const DAY_TINTS = [4, 8, 14, 20, 25, 35, 50];
const NIGHT_TINTS = [5, 10, 17, 24, 30, 42, 58];
const TINT_NAMES = ['04', '08', '14', '20', '25', '35', '50'];

function accentVars(hex: string, theme: 'day' | 'night'): string[] {
  const tints = theme === 'day' ? DAY_TINTS : NIGHT_TINTS;
  return [
    `--accent: ${hex}`,
    `--accent-hover: color-mix(in oklab, ${hex} ${theme === 'day' ? '82%, black' : '80%, white'})`,
    ...TINT_NAMES.map((n, i) => `--accent-tint-${n}: color-mix(in srgb, ${hex} ${tints[i]}%, transparent)`),
    `--accent-glow: 0 0 6px color-mix(in srgb, ${hex} 50%, transparent)`,
  ];
}
function onDarkVars(hex: string): string[] {
  return [
    `--accent-on-dark: ${hex}`,
    `--accent-on-dark-09: color-mix(in srgb, ${hex} 9%, transparent)`,
    `--accent-on-dark-40: color-mix(in srgb, ${hex} 40%, transparent)`,
  ];
}

/**
 * Every dark ground on the site: the site's night theme, the reading and jkai
 * night themes, and ink bands on a paper page (.sr-dark, .jkai-night). Each
 * selector out-ranks the token sheet's own (an extra type or class), so the
 * order of the stylesheets never matters.
 */
const DARK = [
  "html[data-sr-theme='dark']:root",
  "html[data-reading-theme='night']:root",
  "html[data-jkai-theme='night']:root",
  'html .sr-dark',
  'html .jkai-night',
].join(',\n');

/**
 * The CSS the root layout writes for a route. Empty when nothing is set.
 * `draft` marks the output for the studio's preview (same rules, later in
 * the document, so they win over the saved ones).
 */
export function studioCss(s: StudioSettings, routeId: string): string {
  const rootVars: string[] = [];
  for (const name of GRID_TOKEN_NAMES) {
    const v = s.tokens[name];
    if (v && isTokenValue(name, v)) rootVars.push(`${name}: ${v}`);
  }
  const { day, night } = accentFor(s, routeId);
  if (day && isHex(day)) rootVars.push(...accentVars(day, 'day'));
  // The night pop is also the accent on any ink band of a paper page.
  if (night && isHex(night)) rootVars.push(...onDarkVars(night));
  const rules: string[] = [];
  if (rootVars.length) rules.push(`:root:root {\n  ${rootVars.join(';\n  ')};\n}`);
  if (night && isHex(night)) rules.push(`${DARK} {\n  ${[...accentVars(night, 'night'), ...onDarkVars(night)].join(';\n  ')};\n}`);
  return rules.join('\n').replace(/</g, '');
}

/** CSS for draft layout tokens in the preview (saved ones are merged by <Layout>). */
export function layoutTokensCss(s: StudioSettings): string {
  const rules: string[] = [];
  for (const [layout, tokens] of Object.entries(s.layoutTokens)) {
    const vars = Object.entries(tokens ?? {})
      .filter(([k, v]) => isTokenValue(k as GridToken, v))
      .map(([k, v]) => `${k}: ${v} !important`);
    if (vars.length) rules.push(`.sr-layout[data-layout='${layout}'] { ${vars.join('; ')}; }`);
  }
  return rules.join('\n').replace(/</g, '');
}

// ——— contrast ————————————————————————————————————————————————————————————

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
/** WCAG contrast ratio of two hex colours. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return Math.round(((x + 0.05) / (y + 0.05)) * 10) / 10;
}
/** The grounds the accent sits on: paper and night (sr-tokens.css). */
export const GROUNDS = { day: '#ede4d4', night: '#14100c' } as const;
