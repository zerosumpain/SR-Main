/**
 * The design studio's settings as CSS: what the root layout writes for a page,
 * what the preview draws while a design is being made, and what the other
 * apps link (/api/design/studio.css). Client-safe and in every page's bundle.
 *
 * Every value has been through a validator in ./model or ./knobs: a hex, a
 * number in range, a font id or a CSS length. Nothing here copies free text.
 */
import { LAYOUTS, type LayoutName } from '$lib/layout/layouts';
import { knobCss } from './knobs';
import {
  GRID_TOKEN_NAMES,
  LEADINGS,
  SCALE_BASE,
  isScale,
  isTokenValue,
  resolveLayer,
  type GridToken,
  type ScaleBase,
  type ScaleId,
  type StudioSettings,
  type ThemeLayer,
  type TypeSettings,
} from './model';
import { paintDecls } from './paints';
import { STOCK_ACCENT, STOCK_FONTS, STOCK_PALETTE, STOCK_SECOND, fontById, type Ground, type Palette, type StatusId } from './themes';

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
  for (const s of SCALE_BASE as readonly ScaleBase[]) {
    const k = scales?.[s.id as ScaleId];
    if (k === undefined || k === 1 || !isScale(s.id, k)) continue;
    for (const [name, stock] of Object.entries(s.tokens)) out.push(`${name}: ${scaleValue(stock, k)}`);
  }
  return out;
}

export const DAY_TINTS = [4, 8, 14, 20, 25, 35, 50];
export const NIGHT_TINTS = [5, 10, 17, 24, 30, 42, 58];
export const TINT_NAMES = ['04', '08', '14', '20', '25', '35', '50'];
/** `--tracking-display` in sr-tokens.css, in em. */
const STOCK_TRACKING = -0.02;
const pct = (n: number) => `${Math.round(Math.min(95, n) * 10) / 10}%`;
const mixT = (hex: string, n: number) => `color-mix(in srgb, ${hex} ${pct(n)}, transparent)`;

/** Ink strengths of the site's quiet text and its lines, in percent: sr-tokens.css, read back by the tests. */
export const INK_ALPHAS: Record<Ground, Record<string, number>> = {
  day: { '--text-muted': 74, '--text-ghost': 62 },
  night: { '--text-muted': 74, '--text-ghost': 58 },
};
export const LINE_ALPHAS: Record<Ground, Record<string, number>> = {
  day: { '--card-border': 18, '--divider': 8, '--line-hair': 10, '--line': 14, '--line-strong': 16 },
  night: { '--card-border': 18, '--divider': 10, '--line-hair': 10, '--line': 14, '--line-strong': 20 },
};
const inkVars = (table: Record<string, number>, ink: string, k = 1) => Object.entries(table).map(([name, a]) => `${name}: ${mixT(ink, a * k)}`);

function accentVars(hex: string, theme: Ground, k = 1): string[] {
  const tints = theme === 'day' ? DAY_TINTS : NIGHT_TINTS;
  return [
    `--accent: ${hex}`,
    // Orange as words: the shade that passes on paper; at night the accent itself does.
    `--accent-text: ${theme === 'day' ? `color-mix(in oklab, ${hex} 78%, black)` : hex}`,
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

/** Good, warning and error, with their washes and borders. */
function statusVars(id: StatusId, hex: string, theme: Ground): string[] {
  const wash = theme === 'day' ? 7 : 10;
  const lead = {
    good: [`--good: ${hex}`, `--good-line: ${mixT(hex, 60)}`],
    warn: [],
    error: [`--error-hover: color-mix(in oklab, ${hex} ${theme === 'day' ? '82%, black' : '80%, white'})`, `--status-fail: ${hex}`],
  }[id];
  const name = id === 'good' ? 'success' : id;
  return [...lead, `--${name}: ${hex}`, `--${name}-bg: ${mixT(hex, wash)}`, `--${name}-border: ${mixT(hex, 50)}`];
}

/** Ground, surface and ink, and every tone the site mixes from them. */
export function paletteVars(pal: Palette, theme: Ground, lines = 1): string[] {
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
      `--text-primary: ${i}`,
      `--text-secondary: color-mix(in oklab, ${i}, ${g} 20%)`,
      ...inkVars(INK_ALPHAS[theme], i),
      ...inkVars(LINE_ALPHAS[theme], i, lines),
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

/**
 * How much wider a line of capitals is than the stock headline (Inter at 800,
 * at the stock spacing). A title that is set to fill its column is measured in
 * that (./word-width), so another face, more space between letters or a heavier
 * weight has to be allowed for, or the line breaks in the wrong place.
 */
export function displayFit(t: TypeSettings): number {
  const face = fontById(t.display)?.wide ?? 1;
  // A capital is about 0.6em; the narrow ones feel a change in spacing most.
  const spacing = ((t.tracking ?? STOCK_TRACKING) - STOCK_TRACKING) / 0.55;
  const heavy = (t.weight ?? 800) > 800 ? 0.04 : 0;
  return Math.max(0.6, Math.round((face + spacing + heavy) * 1000) / 1000);
}

function typeVars(t: TypeSettings): string[] {
  const out: string[] = [];
  const d = fontById(t.display);
  const b = fontById(t.body);
  const m = fontById(t.mono);
  if (d) out.push(`--font-display: ${d.stack}`);
  const fit = displayFit(t);
  if (fit !== 1) out.push(`--display-fit: ${fit}`);
  if (b) out.push(`--font-body: ${b.stack}`, `--font-sans: ${b.stack}`);
  if (m) out.push(`--font-mono: ${m.stack}`, `--font-code: ${m.stack}`, `--font-brand: ${m.stack}`);
  if (t.weight) out.push(`--font-display-weight: ${t.weight}`);
  if (t.tracking !== undefined) out.push(`--tracking-display: ${t.tracking}em`);
  if (t.bodyWeight !== undefined) out.push(`--font-body-weight: ${t.bodyWeight}`);
  if (t.bodyTracking !== undefined) out.push(`--tracking-body: ${t.bodyTracking}em`);
  if (t.leading !== undefined && t.leading !== 1) {
    for (const [name, stock] of Object.entries(LEADINGS)) out.push(`${name}: ${Math.round(stock * t.leading * 1000) / 1000}`);
  }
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
/** Where sr-grounds.css mixes its paints, and one step stronger. The bar and the menu are painted from the same pots. */
const PAINTED = ':root :is(.sr-page, .sr-portal, .posters, .site-nav-bar, .nav-map)';
/** The paper ground, leaving the blog's sepia reading theme alone. Loses to DARK. */
const DAY = ":root:not([data-reading-theme='sepia'])";

/**
 * The CSS the root layout writes for a page. Empty when nothing is set. Every
 * value has been through a validator (hex, number, font id, choice or length).
 */
export function studioCss(s: StudioSettings, routeId: string, pathname = routeId): string {
  const L = resolveLayer(s, routeId, pathname);
  const k = L.tints ?? 1;
  const knobs = knobCss(L.knobs);
  const lines = typeof L.knobs.lineStrength === 'number' ? L.knobs.lineStrength : 1;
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
  const status = (g: Ground) => (Object.entries(L.status) as [StatusId, { day?: string; night?: string }][]).flatMap(([id, p]) => (p[g] ? statusVars(id, p[g], g) : []));
  rootVars.push(...status('day'));
  // On an ink band of a paper page, good is the night one.
  if (L.status.good?.night) rootVars.push(`--good-on-dark: ${L.status.good.night}`);
  rootVars.push(...knobs.root, ...knobs.themed);
  // A palette brings its own lines; a line strength alone redraws the stock ones.
  const ownLines = (g: Ground, painted: string[]) => (lines !== 1 && !painted.some((d) => d.startsWith('--line:')) ? inkVars(LINE_ALPHAS[g], STOCK_PALETTE[g].ink, lines) : []);

  const rules: string[] = [];
  if (rootVars.length) rules.push(`:root:root {\n  ${rootVars.join(';\n  ')};\n}`);
  const dayPal = L.palette.day ? paletteVars(L.palette.day, 'day', lines) : [];
  dayPal.push(...ownLines('day', dayPal));
  if (dayPal.length) rules.push(`${DAY} {\n  ${dayPal.join(';\n  ')};\n}`);
  const nightPal = L.palette.night ? paletteVars(L.palette.night, 'night', lines) : [];
  const darkVars = [
    ...(night ? [...accentVars(night, 'night', k), ...onDarkVars(night)] : []),
    ...(L.second.night ? secondVars(L.second.night, 'night', k) : []),
    ...nightPal,
    ...ownLines('night', nightPal),
    ...status('night'),
    ...knobs.themed,
  ];
  if (darkVars.length) rules.push(`${DARK} {\n  ${darkVars.join(';\n  ')};\n}`);
  const paints = paintDecls(L.paints);
  if (paints.length) rules.push(`${PAINTED} {\n  ${paints.join(';\n  ')};\n}`);
  if (L.palette.night?.ground) {
    // jkai paints its canvas with a literal night ground; follow the palette.
    rules.push(`html[data-jkai-theme='night']:root, html[data-jkai-theme='night']:root body { background: ${L.palette.night.ground}; }`);
  }
  if (L.highlight) {
    rules.push(`:root ::selection { background: ${mixT(L.highlight, 40)}; color: inherit; }`);
    rules.push(`:root mark { background: ${mixT(L.highlight, 45)}; color: inherit; }`);
  }
  if (L.grain !== undefined) rules.push(`html:root:root body::after { opacity: ${Math.round(L.grain * 0.4 * 100) / 100}; }`);
  rules.push(...knobs.rules);
  return rules.join('\n').replace(/</g, '');
}

/**
 * The Google Fonts stylesheet for the faces a page's design needs, if any.
 * app.html already loads the stock faces, but the stock headline face at one
 * weight only: a headline weight on its own still needs the rest of it.
 */
export function fontsHref(L: Pick<ThemeLayer, 'type'>): string | null {
  const { display = L.type.weight ? STOCK_FONTS.display : undefined, body, mono } = L.type;
  const families = [display, body === STOCK_FONTS.body ? undefined : body, mono === STOCK_FONTS.mono ? undefined : mono]
    .map((id) => fontById(id)?.google)
    .filter((g, i, all): g is string => !!g && all.indexOf(g) === i);
  return families.length ? `https://fonts.googleapis.com/css2?${families.map((f) => `family=${f}`).join('&')}&display=swap` : null;
}

/** One page's design as a whole stylesheet, faces included, for an app that links it. */
export function studioSheet(s: StudioSettings, routeId: string, pathname = routeId): string {
  const fonts = fontsHref(resolveLayer(s, routeId, pathname));
  return [fonts ? `@import url("${fonts}");` : '', studioCss(s, routeId, pathname)].filter(Boolean).join('\n');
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
