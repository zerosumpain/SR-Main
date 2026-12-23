/**
 * "Make permanent" for the design studio: published settings, which are a
 * runtime override, as the edits that would put them in the code instead.
 * `scripts/studio-make-permanent.mjs` applies an export of them to a checkout.
 * Once that release is live those settings are redundant, and `withoutMoved`
 * clears them from the draft, leaving everything the code has no place for.
 *
 * The studio page alone loads it. Knobs, faces and the rest have no place in
 * the code to go to yet, so they are listed as staying in the studio.
 */
import { LAYOUTS, LAYOUT_NAMES, type LayoutName } from '$lib/layout/layouts';
import { PAGE_LAYOUTS } from '$lib/layout/page-layouts';
import {
  DAY_TINTS,
  GRID_TOKENS,
  NIGHT_TINTS,
  SCALES,
  SHEETS,
  STOCK_ACCENT,
  TINT_NAMES,
  defaultAt,
  defaultLabel,
  describeLayer,
  formatSlider,
  normaliseStudio,
  scaleValue,
  sliderValue,
  type GridToken,
  type GridTokenDef,
  type ScaleId,
  type StudioSettings,
} from './studio';

/** Plain names for the layouts, for someone who has never seen the code. */
export const LAYOUT_LABELS: Record<LayoutName, string> = {
  stream: 'Full width',
  column: 'Single column',
  companion: 'Main with notes',
  index: 'Contents and text',
  reader: 'Contents, text and notes',
  dashboard: 'Dashboard',
  ledger: 'List or table',
  'master-detail': 'List and detail',
  workspace: 'Three panes',
  gallery: 'Picture grid',
  magazine: 'Front page',
  board: 'Board of columns',
  timeline: 'Timeline',
  compare: 'Side by side',
  story: 'Story',
};

/** One edit to the code. `from` is what the file holds today (null: nothing, or not checked). */
interface EditBase {
  say: string;
  /** Goes with the edit before it (an accent's shades, the rest of a scale): one setting, one line to read. */
  follows?: true;
}
export type PermanentEdit = EditBase &
  (
    | { kind: 'css-token'; repo: 'SR-Main'; file: string; selector: string; token: string; from: string | null; to: string }
    | {
        kind: 'json-token';
        repo: 'SR-Infra';
        file: string;
        path: string[];
        from: string | null;
        to: string;
        /** The same token as the studio's SCALE_BASE table writes it, to move with it. */
        css?: { token: string; from: string };
      }
    | { kind: 'layout-token'; repo: 'SR-Main'; file: string; layout: LayoutName; token: string; from: string | null; to: string }
    | { kind: 'page-layout'; repo: 'SR-Main'; file: string; route: string; from: LayoutName | null; to: LayoutName }
  );

export interface PermanentChanges {
  edits: PermanentEdit[];
  /** Settings the code has no place for yet: they stay studio settings. */
  stays: string[];
}

export interface PermanentExport extends PermanentChanges {
  kind: 'sr-design-studio/permanent';
  version: 1;
  /** When the settings were published (the studio's updatedAt). */
  publishedAt: string | null;
  settings: StudioSettings;
}

const INFRA_TOKENS = 'design/tokens.json';
const LAYOUTS_FILE = 'src/lib/layout/layouts.ts';
const REGISTRY_FILE = 'src/lib/layout/page-layouts.ts';
/** The night accent is also declared for the reading and jkai night themes. */
const NIGHT_BLOCK = { file: 'src/app.css', selector: "html[data-reading-theme='night']" } as const;
/** The stock values SR-Infra holds for the tokens it owns. */
const INFRA_PATHS: Partial<Record<GridToken, { path: string[]; from: string }>> = {
  '--tile-gap': { path: ['space', 'tile-gap'], from: '{sp-14}' },
  '--page-max-wide': { path: ['layout', 'page-max-wide', 'css'], from: '1500px' },
};

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}
/** `rgba(r, g, b, a)` written the way tokens.json writes it. */
export function rgbaOf(hex: string, pct: number): string {
  return `rgba(${rgb(hex).join(', ')}, ${Math.round(pct) / 100})`;
}

// sRGB <-> OKLab (Björn Ottosson's matrices), for color-mix(in oklab, …).
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
export function toOklab(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map((x) => lin(x / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
export function fromOklab([L, A, B]: [number, number, number]): string {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const out = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return `#${out.map((c) => Math.round(Math.min(1, Math.max(0, gam(c))) * 255).toString(16).padStart(2, '0')).join('')}`;
}
/** `color-mix(in oklab, a pct%, b)` as a hex colour. */
export function mixOklab(a: string, b: string, pct: number): string {
  const x = toOklab(a);
  const y = toOklab(b);
  const t = pct / 100;
  return fromOklab([0, 1, 2].map((i) => x[i] * t + y[i] * (1 - t)) as [number, number, number]);
}

/** The literal values the studio's accent formulas come to (accentVars, onDarkVars). */
function accentEdits(hex: string, theme: 'day' | 'night'): PermanentEdit[] {
  const side = theme === 'day' ? 'light' : 'dark';
  const name = theme === 'day' ? 'Highlight colour on light pages' : 'Highlight colour on dark pages';
  const hover = theme === 'day' ? mixOklab(hex, '#000000', 82) : mixOklab(hex, '#ffffff', 80);
  const words = theme === 'day' ? mixOklab(hex, '#000000', 78) : hex;
  const tints = theme === 'day' ? DAY_TINTS : NIGHT_TINTS;
  const json = (path: string[], to: string, from: string | null = null): PermanentEdit => ({
    kind: 'json-token',
    repo: 'SR-Infra',
    file: INFRA_TOKENS,
    path,
    from,
    to,
    say: `${name}: ${path.join('.')} ${to}`,
    follows: true,
  });
  const edits: PermanentEdit[] = [
    {
      kind: 'json-token',
      repo: 'SR-Infra',
      file: INFRA_TOKENS,
      path: ['color', 'accent', side],
      from: STOCK_ACCENT[theme],
      to: hex,
      say: `${name}: ${STOCK_ACCENT[theme]} → ${hex}, with the shades that go with it`,
    },
    json(['color', 'accent-text', side], words),
    json(['color', 'accent-hover', side], hover),
    ...TINT_NAMES.map((n, i) => json(['color', `accent-tint-${n}`, side], rgbaOf(hex, tints[i]))),
  ];
  if (theme === 'day') {
    edits.push(json(['shadow', 'accent-glow', 'css'], `0 0 6px ${rgbaOf(hex, 50)}`));
  } else {
    // The night pop is also the accent on ink bands of a paper page, and the
    // reading and jkai night themes declare their own copy in app.css.
    edits.push(
      json(['color', 'accent-on-dark', 'light'], hex),
      json(['color', 'accent-on-dark-09', 'light'], rgbaOf(hex, 9)),
      json(['color', 'accent-on-dark-40', 'light'], rgbaOf(hex, 40)),
      { kind: 'css-token', repo: 'SR-Main', ...NIGHT_BLOCK, token: '--accent', from: STOCK_ACCENT.night, to: hex, say: `${name}, reading and jkai night: ${STOCK_ACCENT.night} → ${hex}`, follows: true },
      { kind: 'css-token', repo: 'SR-Main', ...NIGHT_BLOCK, token: '--accent-text', from: null, to: hex, say: `${name}, reading and jkai night: words ${hex}`, follows: true },
      { kind: 'css-token', repo: 'SR-Main', ...NIGHT_BLOCK, token: '--accent-hover', from: null, to: hover, say: `${name}, reading and jkai night: hover ${hover}`, follows: true },
    );
  }
  return edits;
}

function tokenSay(t: GridTokenDef, from: string | null, to: string, where = ''): string {
  const read = (v: string | null) => {
    if (v === null) return defaultLabel(t)?.toLowerCase() ?? formatSlider(t, defaultAt(t));
    const n = sliderValue(t, v);
    return n === null ? v : formatSlider(t, n);
  };
  return `${t.label}${where}: ${read(from)} → ${read(to)}`;
}

/** The edits that would make these settings the code's own. */
export function permanentChanges(raw: StudioSettings): PermanentChanges {
  const s = normaliseStudio(raw);
  const edits: PermanentEdit[] = [];
  for (const t of GRID_TOKENS) {
    const to = s.tokens[t.name as GridToken];
    if (!to) continue;
    const infra = INFRA_PATHS[t.name as GridToken];
    if (t.sheet === 'infra' && infra) {
      edits.push({ kind: 'json-token', repo: 'SR-Infra', file: INFRA_TOKENS, path: infra.path, from: infra.from, to, say: tokenSay(t, null, to) });
    } else {
      edits.push({ kind: 'css-token', repo: 'SR-Main', file: SHEETS.layouts, selector: ':root', token: t.name, from: t.initial, to, say: tokenSay(t, null, to) });
    }
  }
  for (const layout of LAYOUT_NAMES) {
    const tokens = s.layoutTokens[layout];
    if (!tokens) continue;
    for (const t of GRID_TOKENS) {
      const to = tokens[t.name as GridToken];
      if (!to) continue;
      const from = LAYOUTS[layout].tokens?.[t.name] ?? null;
      edits.push({
        kind: 'layout-token',
        repo: 'SR-Main',
        file: LAYOUTS_FILE,
        layout,
        token: t.name,
        from,
        to,
        say: tokenSay(t, from, to, ` on pages laid out as ${LAYOUT_LABELS[layout]}`),
      });
    }
  }
  for (const [route, to] of Object.entries(s.pageLayouts).sort(([a], [b]) => a.localeCompare(b))) {
    const from = PAGE_LAYOUTS[route]?.layout ?? null;
    if (from === to) continue;
    edits.push({
      kind: 'page-layout',
      repo: 'SR-Main',
      file: REGISTRY_FILE,
      route,
      from,
      to,
      say: `${route}: ${from ? LAYOUT_LABELS[from] : 'its frame’s usual layout'} → ${LAYOUT_LABELS[to]}`,
    });
  }
  if (s.accent.day && s.accent.day !== STOCK_ACCENT.day) edits.push(...accentEdits(s.accent.day, 'day'));
  if (s.accent.night && s.accent.night !== STOCK_ACCENT.night) edits.push(...accentEdits(s.accent.night, 'night'));
  for (const def of SCALES) {
    const k = s.scales[def.id as ScaleId];
    if (k === undefined || k === 1) continue;
    Object.entries(def.tokens).forEach(([token, stock], i) => {
      const to = scaleValue(stock, k);
      edits.push({
        kind: 'json-token',
        repo: 'SR-Infra',
        file: INFRA_TOKENS,
        // A fluid size is { css, swift } in tokens.json: the web value moves, the app's stays.
        path: [token.startsWith('--fs-') ? 'fontSize' : 'space', token.slice(2), ...(stock.includes('clamp(') ? ['css'] : [])],
        from: stock.replace(/^var\(--(sp-\d+)\)$/, '{$1}'),
        to,
        css: { token, from: stock },
        say: i === 0 ? `${def.label}: ${Math.round(k * 100)}% of the original, every size that goes with it` : `${def.label}: ${token} ${to}`,
        ...(i === 0 ? {} : { follows: true as const }),
      });
    });
  }
  // What the code has no place for yet stays a studio setting.
  const stays: string[] = [];
  const site = describeLayer({ ...s, tokens: {}, scales: {}, accent: {} });
  if (site.length) stays.push(`Every page’s ${site.join(', ')}: the code has no setting for ${site.length > 1 ? 'these' : 'this'} yet, so ${site.length > 1 ? 'they stay' : 'it stays'} in the studio.`);
  if (s.mode === 'day') stays.push('Light for first-time visitors: it stays in the studio.');
  for (const sc of s.scopes) {
    const what = describeLayer(sc);
    if (what.length) stays.push(`${sc.route}${sc.exact ? '' : ' and the pages under it'}: its own ${what.join(', ')}. The code has no design per page yet, so it stays in the studio.`);
  }
  return { edits, stays };
}

/**
 * A draft without the settings that went into the code with `published`. Only
 * a value still the same as the published one goes: anything changed since is
 * new, and the code does not have it.
 */
export function withoutMoved(draft: StudioSettings, published: StudioSettings): StudioSettings {
  const s = normaliseStudio(draft);
  const was = normaliseStudio(published);
  const clear = <T extends object>(from: T, same: T) => {
    for (const k of Object.keys(same) as (keyof T)[]) if (from[k] === same[k]) delete from[k];
  };
  clear(s.tokens, was.tokens);
  clear(s.scales, was.scales);
  clear(s.accent, was.accent);
  clear(s.pageLayouts, was.pageLayouts);
  for (const [layout, tokens] of Object.entries(was.layoutTokens) as [LayoutName, Partial<Record<GridToken, string>>][]) if (s.layoutTokens[layout]) clear(s.layoutTokens[layout], tokens);
  return normaliseStudio(s);
}

/** The file "Make permanent" downloads: the settings and the edits they make. */
export function permanentExport(s: StudioSettings): PermanentExport {
  const settings = normaliseStudio(s);
  return { kind: 'sr-design-studio/permanent', version: 1, publishedAt: settings.updatedAt ?? null, settings, ...permanentChanges(settings) };
}
