/**
 * The design studio: the owner's live overrides of the grid system and the
 * accent, kept in `app_settings` ('design.studio') and applied sitewide by the
 * root layout as one <style> (see `studioCss`). Edited at
 * /admin/estate/design-system/studio.
 *
 * Client-safe: no server imports. Every value that reaches CSS passes a
 * validator here first, because the root layout writes it into a <style>.
 */
import { LAYOUTS, LAYOUT_NAMES, type LayoutName } from '$lib/layout/layouts';

export const STUDIO_KEY = 'design.studio';

/** Where a token's stock value is declared, for "Make permanent". */
export const SHEETS = {
  layouts: 'src/lib/styles/sr-layouts.css',
  /** sr-tokens.css is generated from SR-Infra: its source is design/tokens.json there. */
  infra: 'SR-Infra design/tokens.json',
} as const;

/**
 * The grid tokens the studio can change: ONE entry per token, holding both
 * what the code needs (the stock value, what reads it) and the slider the
 * studio draws for it, in plain words.
 *
 *  - `initial`   the value declared in `sheet` today (studio.test.ts reads the
 *                sheet and fails if they part company);
 *  - `kinds`     the .sr-grid kinds that read it (`split/aside` one variant,
 *                `split*` every split); `allLayouts`: every page layout's
 *                region gap reads it;
 *  - `unit`      px: the slider is a length in pixels; pct: the share of the
 *                width the first of two columns takes;
 *  - `at`        where the slider sits while the stock value is in force, for
 *                a stock value that is not one number (a clamp(), a var());
 *                otherwise it is read from `initial` (`defaultAt`);
 *  - `outline`   what to outline in the preview: a selector, or `probe`, found
 *                by what the grid computes to ('tile': a tile size; 'track':
 *                a column width).
 */
export const GRID_TOKENS = [
  {
    name: '--layout-gap',
    kind: 'length',
    initial: 'clamp(24px, 3vw, 48px)',
    sheet: 'layouts',
    kinds: ['split*', 'pairs'],
    allLayouts: true,
    group: 'Space',
    label: 'Space between parts of a page',
    help: 'The breathing room between a page’s columns and big blocks.',
    unit: 'px', min: 8, max: 96, step: 2, at: 36,
    defaultLabel: 'Grows with the screen',
    outline: ".sr-layout [data-region='main'], .sr-layout [data-region='nav'], .sr-layout [data-region='aside'], .sr-grid[data-kind='split'], .sr-grid[data-kind='pairs']",
    picture: 'gap',
  },
  {
    name: '--tile-gap',
    kind: 'length',
    initial: 'var(--sp-14)',
    sheet: 'infra',
    kinds: ['tiles', 'cols', 'media', 'deck'],
    allLayouts: false,
    group: 'Space',
    label: 'Space between cards',
    help: 'The gap between cards, figures and tiles laid out in a grid.',
    unit: 'px', min: 0, max: 48, step: 1, at: 14,
    outline: ".sr-grid[data-kind='tiles'], .sr-grid[data-kind='cols'], .sr-grid[data-kind='media'], .sr-grid[data-kind='deck'], .grid",
    picture: 'cardgap',
  },
  // Section types: what a grid of tiles holds sets how narrow a tile may get.
  {
    name: '--layout-card-min',
    kind: 'length',
    initial: '280px',
    sheet: 'layouts',
    kinds: ['tiles', 'cards'],
    allLayouts: false,
    group: 'What sections hold',
    label: 'Cards',
    help: 'Project, post and trip cards, and panels. Smaller cards fit more to a row.',
    unit: 'px', min: 160, max: 480, step: 10,
    probe: 'tile',
    picture: 'cards',
  },
  {
    name: '--layout-figure-min',
    kind: 'length',
    initial: '160px',
    sheet: 'layouts',
    kinds: ['figures', 'deck'],
    allLayouts: false,
    group: 'What sections hold',
    label: 'Figures',
    help: 'Stat tiles and short facts: a number with a label.',
    unit: 'px', min: 100, max: 320, step: 5,
    probe: 'tile',
    picture: 'cards',
  },
  {
    name: '--layout-chip-min',
    kind: 'length',
    initial: '150px',
    sheet: 'layouts',
    kinds: ['chips'],
    allLayouts: false,
    group: 'What sections hold',
    label: 'Small tiles',
    help: 'Tags, keys and steps.',
    unit: 'px', min: 60, max: 260, step: 5,
    probe: 'tile',
    picture: 'cards',
  },
  {
    name: '--layout-picture-min',
    kind: 'length',
    initial: '168px',
    sheet: 'layouts',
    kinds: ['pictures', 'media'],
    allLayouts: false,
    group: 'What sections hold',
    label: 'Pictures',
    help: 'Thumbnails in galleries and image grids.',
    unit: 'px', min: 80, max: 400, step: 4,
    probe: 'tile',
    picture: 'cards',
  },
  {
    name: '--layout-label',
    kind: 'length',
    initial: '180px',
    sheet: 'layouts',
    kinds: ['labelled'],
    allLayouts: false,
    group: 'What sections hold',
    label: 'Labels beside text',
    help: 'The label column of rows like “Started: Tuesday”, settings and a story’s details.',
    unit: 'px', min: 80, max: 320, step: 4,
    probe: 'track',
    picture: 'rail',
  },
  {
    name: '--layout-trio-start',
    kind: 'length',
    initial: '220px',
    sheet: 'layouts',
    kinds: ['trio'],
    allLayouts: false,
    group: 'What sections hold',
    label: 'Three panes: first pane',
    help: 'The list or details pane where a section has three side by side.',
    unit: 'px', min: 120, max: 400, step: 4,
    probe: 'track',
    picture: 'rail',
  },
  {
    name: '--layout-trio-end',
    kind: 'length',
    initial: '300px',
    sheet: 'layouts',
    kinds: ['trio'],
    allLayouts: false,
    group: 'What sections hold',
    label: 'Three panes: last pane',
    help: 'The side pane where a section has three side by side.',
    unit: 'px', min: 160, max: 480, step: 4,
    probe: 'track',
    picture: 'aside',
  },
  {
    name: '--layout-rail',
    kind: 'length',
    initial: '248px',
    sheet: 'layouts',
    kinds: ['split/rail'],
    allLayouts: false,
    group: 'Columns',
    label: 'Left column width',
    help: 'The contents or list down the left of pages that have one.',
    unit: 'px', min: 160, max: 420, step: 4,
    outline: ".sr-layout [data-region='nav'], .sr-grid[data-kind='split'][data-ratio='rail'] > :first-child",
    picture: 'rail',
  },
  {
    name: '--layout-aside',
    kind: 'length',
    initial: '340px',
    sheet: 'layouts',
    kinds: ['split/aside'],
    allLayouts: false,
    group: 'Columns',
    label: 'Right column width',
    help: 'The notes or details down the right of pages that have them.',
    unit: 'px', min: 200, max: 520, step: 4,
    outline: ".sr-layout [data-region='aside'], .sr-grid[data-kind='split'][data-ratio='aside'] > :last-child",
    picture: 'aside',
  },
  {
    name: '--layout-split-lead',
    kind: 'ratio',
    initial: 'minmax(0, 3fr) minmax(0, 2fr)',
    sheet: 'layouts',
    kinds: ['split'],
    allLayouts: false,
    group: 'Columns',
    label: 'Two-column balance',
    help: 'How much of the width the first of two columns takes.',
    unit: 'pct', min: 50, max: 80, step: 1,
    outline: ".sr-grid[data-kind='split']:not([data-ratio])",
    picture: 'balance',
  },
  {
    name: '--layout-split-side',
    kind: 'ratio',
    initial: 'minmax(0, 2fr) minmax(0, 3fr)',
    sheet: 'layouts',
    kinds: ['split/side'],
    allLayouts: false,
    group: 'Columns',
    label: 'Two columns, narrow first',
    help: 'The same, where the narrow column comes first.',
    unit: 'pct', min: 20, max: 50, step: 1,
    outline: ".sr-grid[data-kind='split'][data-ratio='side']",
    picture: 'balance',
  },
  {
    name: '--layout-side-head',
    kind: 'ratio',
    initial: 'minmax(0, 1fr) minmax(0, 2.4fr)',
    sheet: 'layouts',
    kinds: [],
    allLayouts: false,
    group: 'Columns',
    label: 'Headings beside text',
    help: 'On settings pages, how wide the column of headings is.',
    unit: 'pct', min: 15, max: 45, step: 1,
    outline: ".sr-layout[data-sections='side'] [data-region='main'] > *",
    picture: 'heading',
  },
  {
    name: '--layout-panel-min',
    kind: 'length',
    initial: '520px',
    sheet: 'layouts',
    kinds: [],
    allLayouts: false,
    group: 'Columns',
    label: 'Dashboard panel size',
    help: 'On dashboard pages, how narrow a panel may get before panels stack.',
    unit: 'px', min: 320, max: 800, step: 10,
    outline: ".sr-layout[data-layout='dashboard'] [data-region='main'] > *",
    picture: 'panels',
  },
] as const satisfies readonly GridTokenDef[];

export interface GridTokenDef {
  name: `--${string}`;
  kind: 'length' | 'ratio';
  initial: string;
  sheet: keyof typeof SHEETS;
  kinds: readonly string[];
  allLayouts: boolean;
  /** Which heading the slider sits under. */
  group: (typeof TOKEN_GROUPS)[number];
  label: string;
  help: string;
  unit: 'px' | 'pct';
  min: number;
  max: number;
  step: number;
  at?: number;
  /** What the stock value is called when it is not one number. */
  defaultLabel?: string;
  outline?: string;
  probe?: 'tile' | 'track';
  /** The little drawing beside the slider. */
  picture: 'gap' | 'cards' | 'cardgap' | 'rail' | 'aside' | 'balance' | 'heading' | 'panels';
}

export const TOKEN_GROUPS = ['Space', 'What sections hold', 'Columns'] as const;

export type GridToken = (typeof GRID_TOKENS)[number]['name'];
export const GRID_TOKEN_NAMES = GRID_TOKENS.map((t) => t.name) as readonly GridToken[];

/** A token's definition by name. */
export function tokenDef(name: string): GridTokenDef | undefined {
  return (GRID_TOKENS as readonly GridTokenDef[]).find((t) => t.name === name);
}

/** Where a token's slider sits while the stock value is in force. */
export function defaultAt(t: GridTokenDef): number {
  if (t.at !== undefined) return t.at;
  if (t.unit === 'px') {
    const m = t.initial.match(/^([\d.]+)px$/);
    return m ? Number(m[1]) : t.min;
  }
  const r = tracksToRatio(t.initial);
  return r ? Math.round((r[0] / (r[0] + r[1])) * 100) : t.min;
}

/** A token value as its slider reads it, or null if the slider cannot show it. */
export function sliderValue(t: GridTokenDef, v: string | undefined): number | null {
  if (!v) return null;
  if (t.unit === 'px') {
    const m = v.match(/^([\d.]+)px$/);
    return m ? Number(m[1]) : null;
  }
  const r = tracksToRatio(v);
  return r ? Math.round((r[0] / (r[0] + r[1])) * 100) : null;
}

/** A slider position as the token value it stands for. */
export function sliderToken(t: GridTokenDef, v: number): string | null {
  if (t.unit === 'px') return `${v}px`;
  return ratioToTracks(v / 10, (100 - v) / 10);
}

/** How a slider value reads: "24 px", "60 : 40". */
export function formatSlider(t: GridTokenDef, v: number): string {
  return t.unit === 'px' ? `${v} px` : `${v} : ${100 - v}`;
}

// ——— scales: text size and room ——————————————————————————————————————————
//
// Three levers that are one number each, multiplying a family of tokens
// rather than adding eighteen sliders. A scale of 1 writes nothing, so the
// site's CSS is what it was. The stock values are the token sheet's
// (sr-tokens.css, from SR-Infra; studio.test.ts reads it), scaled as written
// (`clamp(28px, 3.6vw, 46px)` at 1.1 is `clamp(30.8px, 3.96vw, 50.6px)`), so
// what the studio applies is what "Make permanent" would write.
//
// Left out on purpose: the raw spacing scale (--sp-*), which six declarations
// read, so a slider for it would move almost nothing; and corner radius, which
// the house rules fix at 0, 2px and 100px.

export const SCALES = [
  {
    id: 'text',
    group: 'Text',
    label: 'Body text',
    help: 'Paragraphs, labels, buttons and menus. It only goes larger: smaller would take labels under the 12 px floor and make phones zoom into forms.',
    min: 1,
    max: 1.3,
    step: 0.05,
    reach: 'Text on every page',
    tokens: {
      '--fs-body-lg': '1.125rem',
      '--fs-body': '1rem',
      '--fs-body-sm': '0.9375rem',
      '--fs-nav': '0.875rem',
      '--fs-label': '0.8125rem',
      '--fs-label-xs': '0.75rem',
    },
  },
  {
    id: 'headings',
    group: 'Text',
    label: 'Headings and big numbers',
    help: 'Page and section titles, and the large figures on stat tiles.',
    min: 0.8,
    max: 1.25,
    step: 0.05,
    reach: 'Headings on every page',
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
    id: 'room',
    group: 'Space',
    label: 'Room around sections',
    help: 'The space above, below and either side of each band of a page, under its heading, and inside tiles and panels.',
    min: 0.7,
    max: 1.3,
    step: 0.05,
    reach: 'Pages built from bands: most of the site',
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
] as const satisfies readonly ScaleDef[];

export interface ScaleDef {
  id: string;
  group: (typeof TOKEN_GROUPS)[number] | 'Text';
  label: string;
  help: string;
  min: number;
  max: number;
  step: number;
  /** What it reaches, in words: which pages cannot be listed. */
  reach: string;
  /** Token -> its stock value in the sheet. */
  tokens: Record<string, string>;
}
export type ScaleId = (typeof SCALES)[number]['id'];
export const SCALE_IDS = SCALES.map((s) => s.id) as readonly ScaleId[];

/** A scale is a bounded number, kept to two places. */
export function isScale(id: string, v: unknown): v is number {
  const def = (SCALES as readonly ScaleDef[]).find((s) => s.id === id);
  return !!def && typeof v === 'number' && Number.isFinite(v) && v >= def.min && v <= def.max;
}

/**
 * A stock value multiplied by a scale: every length in it (px, rem, em, vw),
 * a spacing step `var(--sp-N)` read as its N px.
 */
export function scaleValue(stock: string, k: number): string {
  const n = (x: number) => String(Math.round(x * 10000) / 10000);
  return stock
    .replace(/var\(--sp-(\d+)\)/g, '$1px')
    .replace(/(\d*\.?\d+)(px|rem|em|vw)\b/g, (_, x: string, u: string) => `${n(Number(x) * k)}${u}`);
}

/** The declarations a set of scales comes to (none at 1). */
export function scaleDecls(scales: StudioSettings['scales']): string[] {
  const out: string[] = [];
  for (const s of SCALES as readonly ScaleDef[]) {
    const k = scales?.[s.id as ScaleId];
    if (k === undefined || k === 1 || !isScale(s.id, k)) continue;
    for (const [name, stock] of Object.entries(s.tokens)) out.push(`${name}: ${scaleValue(stock, k)}`);
  }
  return out;
}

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
  /** Text size and room, as multiples of the stock sizes (see SCALES). */
  scales: Partial<Record<ScaleId, number>>;
  updatedAt?: string;
}

/** Does a page's grid key (`tiles`, `split/aside`) read a token listed for these kinds? */
export function kindReads(kinds: readonly string[], key: string): boolean {
  return kinds.some((k) => (k.endsWith('*') ? key.split('/')[0] === k.slice(0, -1) : k === key));
}

export const EMPTY_STUDIO: StudioSettings = { tokens: {}, layoutTokens: {}, pageLayouts: {}, accent: {}, pageAccents: [], scales: {} };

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
  const scales: StudioSettings['scales'] = {};
  if (r.scales && typeof r.scales === 'object') {
    for (const id of SCALE_IDS) {
      const v = (r.scales as Record<string, unknown>)[id];
      if (!isScale(id, v)) continue;
      const k = Math.round(v * 100) / 100;
      if (k !== 1) scales[id] = k;
    }
  }
  return {
    tokens: cleanTokens(r.tokens),
    layoutTokens,
    pageLayouts,
    accent,
    pageAccents,
    scales,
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

export const DAY_TINTS = [4, 8, 14, 20, 25, 35, 50];
export const NIGHT_TINTS = [5, 10, 17, 24, 30, 42, 58];
export const TINT_NAMES = ['04', '08', '14', '20', '25', '35', '50'];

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
  rootVars.push(...scaleDecls(s.scales));
  const { day, night } = accentFor(s, routeId);
  if (day && isHex(day)) rootVars.push(...accentVars(day, 'day'));
  // The night pop is also the accent on any ink band of a paper page.
  if (night && isHex(night)) rootVars.push(...onDarkVars(night));
  const rules: string[] = [];
  if (rootVars.length) rules.push(`:root:root {\n  ${rootVars.join(';\n  ')};\n}`);
  if (night && isHex(night)) rules.push(`${DARK} {\n  ${[...accentVars(night, 'night'), ...onDarkVars(night)].join(';\n  ')};\n}`);
  return rules.join('\n').replace(/</g, '');
}

/**
 * The declarations that put token overrides on one page layout's element.
 * `--layout-tile-min` is declared on :root as `var(--layout-card-min)`, and a
 * custom property resolves where it is declared: an element below inherits
 * the root's 280px, not the formula. So a cards size given to one layout has
 * to restate the formula there too, unless the layout picks its own tile size
 * (the gallery's pictures).
 */
export function layoutScopeDecls(layout: LayoutName, tokens: Partial<Record<GridToken, string>> | undefined): string[] {
  const out = Object.entries(tokens ?? {})
    .filter(([k, v]) => isTokenValue(k as GridToken, v))
    .map(([k, v]) => `${k}: ${v}`);
  if (out.length && tokens?.['--layout-card-min'] && !LAYOUTS[layout]?.tokens?.['--layout-tile-min']) {
    out.push('--layout-tile-min: var(--layout-card-min)');
  }
  return out;
}

/** CSS for draft layout tokens in the preview (saved ones are merged by <Layout>). */
export function layoutTokensCss(s: StudioSettings): string {
  const rules: string[] = [];
  for (const [layout, tokens] of Object.entries(s.layoutTokens)) {
    const vars = layoutScopeDecls(layout as LayoutName, tokens).map((d) => `${d} !important`);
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

/** The stock accents (SR-Infra tokens.json: color.accent light / dark). */
export const STOCK_ACCENT = { day: '#c4570a', night: '#e07b2a' } as const;
