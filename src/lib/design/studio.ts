/**
 * The design studio: the owner's live overrides of the grid system, the
 * colours, the type and the finish, kept in `app_settings` ('design.studio')
 * and applied by the root layout as one <style> (see `studioCss`). Edited at
 * /admin/estate/design-system/studio.
 *
 * Everything is set in LAYERS: the whole site is one, and any section or
 * single page can carry its own over it (`scopes`), most specific winning.
 *
 * Client-safe: no server imports. Every value that reaches CSS passes a
 * validator here first, because the root layout writes it into a <style>.
 */
import { LAYOUTS, LAYOUT_NAMES, type LayoutName } from '$lib/layout/layouts';
import { PALETTE_KEYS, SCHEMES, STOCK_ACCENT, STOCK_PALETTE, STOCK_SECOND, fontById, type Ground, type Palette } from './themes';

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
  {
    name: '--page-max-wide',
    kind: 'length',
    initial: '1500px',
    sheet: 'infra',
    kinds: [],
    allLayouts: true,
    group: 'Space',
    label: 'Page width',
    help: 'The widest a page’s content gets on a big screen.',
    unit: 'px', min: 960, max: 2200, step: 20,
    outline: '.sr-layout, .sr-page .inner',
    picture: 'panels',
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
export function scaleDecls(scales: ThemeLayer['scales'] | undefined): string[] {
  const out: string[] = [];
  for (const s of SCALES as readonly ScaleDef[]) {
    const k = scales?.[s.id as ScaleId];
    if (k === undefined || k === 1 || !isScale(s.id, k)) continue;
    for (const [name, stock] of Object.entries(s.tokens)) out.push(`${name}: ${scaleValue(stock, k)}`);
  }
  return out;
}

// ——— the settings ————————————————————————————————————————————————————————

export type DayNight = { day?: string; night?: string };

/** How the type is set: faces by role, headline weight and tracking, text size. */
export interface TypeSettings {
  display?: string;
  body?: string;
  mono?: string;
  /** Headline weight, 300 to 900. */
  weight?: number;
  /** Headline letter spacing in em, -0.06 to 0.12. */
  tracking?: number;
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
  /** Text size and room, as multiples of the stock sizes (see SCALES). */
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
}

/** A layer for part of the site: a section (the route and everything under it) or one page. */
export interface Scope extends ThemeLayer {
  /** A route id ('/blog/[slug]') or a path ('/blog/a-post'). */
  route: string;
  /** One page only; otherwise the route and every page under it. */
  exact: boolean;
}

export interface StudioSettings extends ThemeLayer {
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

/** Does a page's grid key (`tiles`, `split/aside`) read a token listed for these kinds? */
export function kindReads(kinds: readonly string[], key: string): boolean {
  return kinds.some((k) => (k.endsWith('*') ? key.split('/')[0] === k.slice(0, -1) : k === key));
}

export function emptyLayer(): ThemeLayer {
  return { tokens: {}, scales: {}, accent: {}, second: {}, palette: {}, type: {} };
}
export const EMPTY_STUDIO: StudioSettings = { ...emptyLayer(), scopes: [], layoutTokens: {}, pageLayouts: {} };

// ——— validation ——————————————————————————————————————————————————————————

const HEX = /^#[0-9a-f]{6}$/i;
/** Numbers, units, and the CSS functions a length needs. No ; { } < > : quotes or url(). */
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
  return out;
}

/** Scales, dropped at 1 sitewide (nothing to say); a section or page keeps 1 to undo the site's. */
function cleanScales(raw: unknown, keepOne: boolean): ThemeLayer['scales'] {
  const r = obj(raw);
  const out: ThemeLayer['scales'] = {};
  for (const id of SCALE_IDS) {
    const v = r[id];
    if (!isScale(id, v)) continue;
    const k = Math.round(v * 100) / 100;
    if (k !== 1 || keepOne) out[id] = k;
  }
  return out;
}

function cleanLayer(raw: unknown, scope = false): ThemeLayer {
  const r = obj(raw);
  const pal = obj(r.palette);
  const palette: ThemeLayer['palette'] = {};
  const day = cleanPalette(pal.day);
  const night = cleanPalette(pal.night);
  if (day) palette.day = day;
  if (night) palette.night = night;
  const layer: ThemeLayer = {
    tokens: cleanTokens(r.tokens),
    scales: cleanScales(r.scales, scope),
    accent: cleanPair(r.accent),
    second: cleanPair(r.second),
    palette,
    type: cleanType(r.type),
  };
  if (typeof r.scheme === 'string' && SCHEMES.some((s) => s.id === r.scheme)) layer.scheme = r.scheme;
  if (isHex(r.highlight)) layer.highlight = r.highlight.toLowerCase();
  const tints = num(r.tints, 0.4, 2);
  if (tints !== undefined) layer.tints = tints;
  const grain = num(r.grain, 0, 1);
  if (grain !== undefined) layer.grain = grain;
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
    l.highlight === undefined &&
    l.tints === undefined &&
    l.grain === undefined
  );
}

/** Whatever came from the database or a form, reduced to valid settings. */
export function normaliseStudio(raw: unknown): StudioSettings {
  const r = obj(raw);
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
      if (isRoute(o.route)) add(o.route, o.exact === true, cleanLayer(o, true));
    }
  }
  // Saved before scopes: per-section accents were their own list.
  if (Array.isArray(r.pageAccents)) {
    for (const pa of r.pageAccents.slice(0, 100)) {
      const o = obj(pa);
      if (isRoute(o.route)) add(o.route, false, { ...emptyLayer(), accent: cleanPair(o) });
    }
  }

  const out: StudioSettings = { ...cleanLayer(r), scopes, layoutTokens, pageLayouts };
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
  };
}

/** The design in force on a page: the sitewide layer, then each scope over it. */
export function resolveLayer(s: StudioSettings, routeId: string, pathname = routeId): ThemeLayer {
  return scopesFor(s, routeId, pathname).reduce<ThemeLayer>((acc, sc) => mergeLayers(acc, sc), s);
}

/** The accent in force on a route: the most specific scope's, else the sitewide one. */
export function accentFor(s: StudioSettings, routeId: string, pathname = routeId): DayNight {
  const { day, night } = resolveLayer(s, routeId, pathname).accent;
  return { day, night };
}

// ——— applying ————————————————————————————————————————————————————————————

export const DAY_TINTS = [4, 8, 14, 20, 25, 35, 50];
export const NIGHT_TINTS = [5, 10, 17, 24, 30, 42, 58];
export const TINT_NAMES = ['04', '08', '14', '20', '25', '35', '50'];
const pct = (n: number) => `${Math.round(Math.min(95, n) * 10) / 10}%`;
const mixT = (hex: string, n: number) => `color-mix(in srgb, ${hex} ${pct(n)}, transparent)`;

function accentVars(hex: string, theme: Ground, k = 1): string[] {
  const tints = theme === 'day' ? DAY_TINTS : NIGHT_TINTS;
  return [
    `--accent: ${hex}`,
    `--accent-hover: color-mix(in oklab, ${hex} ${theme === 'day' ? '82%, black' : '80%, white'})`,
    ...TINT_NAMES.map((n, i) => `--accent-tint-${n}: ${mixT(hex, tints[i] * k)}`),
    `--accent-glow: 0 0 6px ${mixT(hex, 50)}`,
    `--status-run: ${hex}`,
  ];
}
function onDarkVars(hex: string): string[] {
  return [`--accent-on-dark: ${hex}`, `--accent-on-dark-09: ${mixT(hex, 9)}`, `--accent-on-dark-40: ${mixT(hex, 40)}`, `--glow-live: 0 0 6px ${mixT(hex, 55)}`];
}
function secondVars(hex: string, theme: Ground, k = 1): string[] {
  const t = theme === 'day' ? [6, 12, 22, 35] : [8, 14, 24, 38];
  return [
    `--accent-ink: ${hex}`,
    `--accent-ink-hover: color-mix(in oklab, ${hex} ${theme === 'day' ? '82%, black' : '80%, white'})`,
    ...['06', '12', '22', '35'].map((n, i) => `--accent-ink-tint-${n}: ${mixT(hex, t[i] * k)}`),
    `--info: ${hex}`,
    `--status-ok: ${hex}`,
  ];
}

/** Ground, surface and ink, and every tone the site mixes from them. */
function paletteVars(pal: Palette, theme: Ground): string[] {
  const out: string[] = [];
  if (pal.ground || pal.ink || pal.surface) {
    const stock = STOCK_PALETTE[theme];
    const g = pal.ground ?? stock.ground;
    const i = pal.ink ?? stock.ink;
    const surface = pal.surface ?? (pal.ground ? `color-mix(in oklab, ${g}, ${theme === 'day' ? 'white 35%' : `${i} 7%`})` : stock.surface);
    const mix = (n: number) => `color-mix(in oklab, ${g}, ${i} ${pct(n)})`;
    out.push(
      `--bg: ${g}`,
      `--bg-base: ${g}`,
      `--surface-card: ${surface}`,
      `--surface-elevated: ${mix(theme === 'day' ? 4 : 5)}`,
      `--surface-shell: ${mix(theme === 'day' ? 2.5 : 1.5)}`,
      `--surface-rail: ${mix(theme === 'day' ? 6 : 4)}`,
      `--surface-rail-deep: ${mix(theme === 'day' ? 8 : 5)}`,
      `--surface-sunken: ${mixT(i, 3.5)}`,
      `--surface-overlay: ${mixT(i, 5)}`,
      `--bg-section: ${mixT(i, 4)}`,
      `--card-bg: ${mixT(i, theme === 'day' ? 7 : 6)}`,
      `--card-border: ${mixT(i, 18)}`,
      `--divider: ${mixT(i, theme === 'day' ? 8 : 10)}`,
      `--text-primary: ${i}`,
      `--text-secondary: color-mix(in oklab, ${i}, ${g} 20%)`,
      `--text-muted: ${mixT(i, theme === 'day' ? 65 : 62)}`,
      `--text-ghost: ${mixT(i, theme === 'day' ? 45 : 40)}`,
      `--line-hair: ${mixT(i, 10)}`,
      `--line: ${mixT(i, 14)}`,
      `--line-strong: ${mixT(i, theme === 'day' ? 16 : 20)}`,
      `--chart-reference: ${mixT(i, 35)}`,
    );
  }
  if (pal.chrome || pal.chromeInk) {
    const stock = STOCK_PALETTE[theme];
    const c = pal.chrome ?? stock.chrome;
    const ci = pal.chromeInk ?? stock.chromeInk;
    out.push(`--chrome-bg: ${c}`, `--chrome-ink: ${ci}`, `--code-bg: ${c}`, `--code-text: ${ci}`);
    for (const n of [5, 8, 12, 14, 16, 30, 45, 55, 70, 80]) out.push(`--on-ink-${String(n).padStart(2, '0')}: ${mixT(ci, n)}`);
  }
  return out;
}

function typeVars(t: TypeSettings): string[] {
  const out: string[] = [];
  const d = fontById(t.display);
  const b = fontById(t.body);
  const m = fontById(t.mono);
  if (d) out.push(`--font-display: ${d.stack}`);
  if (b) out.push(`--font-body: ${b.stack}`, `--font-sans: ${b.stack}`);
  if (m) out.push(`--font-mono: ${m.stack}`, `--font-code: ${m.stack}`, `--font-brand: ${m.stack}`);
  if (t.weight) out.push(`--font-display-weight: ${t.weight}`);
  if (t.tracking !== undefined) out.push(`--tracking-display: ${t.tracking}em`);
  return out;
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
/** The paper ground, leaving the blog's sepia reading theme alone. Loses to DARK. */
const DAY = ":root:not([data-reading-theme='sepia'])";

/**
 * The CSS the root layout writes for a page. Empty when nothing is set. Every
 * value has been through a validator above (hex, number, font id or length).
 */
export function studioCss(s: StudioSettings, routeId: string, pathname = routeId): string {
  const L = resolveLayer(s, routeId, pathname);
  const k = L.tints ?? 1;
  const rootVars: string[] = [];
  for (const name of GRID_TOKEN_NAMES) {
    const v = L.tokens[name];
    if (v && isTokenValue(name, v)) rootVars.push(`${name}: ${v}`);
  }
  rootVars.push(...scaleDecls(L.scales));
  rootVars.push(...typeVars(L.type));
  // A tint strength alone still needs an accent to tint: the stock one.
  const day = L.accent.day ?? (L.tints !== undefined ? STOCK_ACCENT.day : undefined);
  const night = L.accent.night ?? (L.tints !== undefined ? STOCK_ACCENT.night : undefined);
  if (day) rootVars.push(...accentVars(day, 'day', k));
  // The night pop is also the accent on any ink band of a paper page.
  if (night) rootVars.push(...onDarkVars(night));
  const secondDay = L.second.day ?? (L.tints !== undefined && L.second.night ? STOCK_SECOND.day : undefined);
  if (secondDay) rootVars.push(...secondVars(secondDay, 'day', k));
  if (L.second.night) rootVars.push(`--accent-ink-on-dark: ${L.second.night}`);

  const rules: string[] = [];
  if (rootVars.length) rules.push(`:root:root {\n  ${rootVars.join(';\n  ')};\n}`);
  const dayPal = L.palette.day ? paletteVars(L.palette.day, 'day') : [];
  if (dayPal.length) rules.push(`${DAY} {\n  ${dayPal.join(';\n  ')};\n}`);
  const darkVars = [
    ...(night ? [...accentVars(night, 'night', k), ...onDarkVars(night)] : []),
    ...(L.second.night ? secondVars(L.second.night, 'night', k) : []),
    ...(L.palette.night ? paletteVars(L.palette.night, 'night') : []),
  ];
  if (darkVars.length) rules.push(`${DARK} {\n  ${darkVars.join(';\n  ')};\n}`);
  if (L.palette.night?.ground) {
    // jkai paints its canvas with a literal night ground; follow the palette.
    rules.push(`html[data-jkai-theme='night']:root, html[data-jkai-theme='night']:root body { background: ${L.palette.night.ground}; }`);
  }
  if (L.highlight) {
    rules.push(`:root ::selection { background: ${mixT(L.highlight, 40)}; color: inherit; }`);
    rules.push(`:root mark { background: ${mixT(L.highlight, 45)}; color: inherit; }`);
  }
  if (L.grain !== undefined) rules.push(`html:root:root body::after { opacity: ${Math.round(L.grain * 0.4 * 100) / 100}; }`);
  return rules.join('\n').replace(/</g, '');
}

/** The Google Fonts stylesheet for the faces a page's design needs, if any. */
export function fontsHref(L: Pick<ThemeLayer, 'type'>): string | null {
  const families = [L.type.display, L.type.body, L.type.mono]
    .map((id) => fontById(id)?.google)
    .filter((g, i, all): g is string => !!g && all.indexOf(g) === i);
  return families.length ? `https://fonts.googleapis.com/css2?${families.map((f) => `family=${f}`).join('&')}&display=swap` : null;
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

/** What a layer changes, in plain words ("colours, type and 2 spacing settings"). */
export function describeLayer(l: ThemeLayer): string[] {
  const parts: string[] = [];
  const scheme = l.scheme ? SCHEMES.find((s) => s.id === l.scheme)?.name : null;
  if (l.palette.day || l.palette.night) parts.push(scheme ? `${scheme} colours` : 'page colours');
  if (l.accent.day || l.accent.night) parts.push('highlight colour');
  if (l.second.day || l.second.night) parts.push('second colour');
  if (l.highlight || l.tints !== undefined) parts.push('highlights');
  if (Object.keys(l.type).length) parts.push('type');
  if (l.scales.text || l.scales.headings) parts.push('text size');
  if (l.scales.room) parts.push('room around sections');
  if (l.grain !== undefined) parts.push('texture');
  const t = Object.keys(l.tokens).length;
  if (t) parts.push(`${t} spacing setting${t > 1 ? 's' : ''}`);
  return parts;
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
export const GROUNDS = { day: STOCK_PALETTE.day.ground, night: STOCK_PALETTE.night.ground } as const;

/** The stock accents (SR-Infra tokens.json: color.accent light / dark), declared in themes.ts. */
export { STOCK_ACCENT };
