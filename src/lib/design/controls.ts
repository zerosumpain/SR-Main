/**
 * The design studio's controls: the words, sliders, ready-made settings and
 * small sums the studio itself needs. Nothing a page needs to be drawn is
 * here, so no visitor downloads it: the root layout imports ./css.
 *
 * One entry per setting, and a type error if one is missing. `words` are what
 * someone might type to find it.
 */
import { DAY_TINTS, NIGHT_TINTS, TINT_NAMES } from './css';
import { KNOBS, knobDef, knobTokens, type KnobDef, type KnobId, type KnobValues } from './knobs';
import { GRID_BASE, SCALE_BASE, type GridToken, type ScaleBase, type ScaleId, type SHEETS, type ThemeLayer, type TypeSettings } from './model';
import { LOOKS, PAIRINGS, SCHEMES, STOCK_ACCENT, STOCK_PALETTE, type Look, type Pairing } from './themes';

export { DAY_TINTS, NIGHT_TINTS, TINT_NAMES };

export const TOKEN_GROUPS = ['Space', 'What sections hold', 'Columns'] as const;

/**
 * The slider for each grid token.
 *
 *  - `kinds`     the .sr-grid kinds that read it (`split/aside` one variant,
 *                `split*` every split); `allLayouts`: every page layout's
 *                region gap reads it;
 *  - `unit`      px: the slider is a length in pixels; pct: the share of the
 *                width the first of two columns takes;
 *  - `at`        where the slider sits while the stock value is in force, and
 *                `defaultLabel` what it reads, for a stock value that is not
 *                one number (a clamp(), a var()); a plain length says both;
 *  - `outline`   what to outline in the preview: a selector, or `probe`, found
 *                by what the grid computes to ('tile': a tile size; 'track':
 *                a column width).
 */
interface GridControl {
  name: GridToken;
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
const GRID_CONTROLS: readonly GridControl[] = [
  {
    name: '--layout-gap',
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
    kinds: [],
    allLayouts: true,
    group: 'Space',
    label: 'Page width',
    help: 'The widest a page’s content gets on a big screen.',
    unit: 'px', min: 960, max: 2200, step: 20,
    outline: '.sr-layout, .sr-page .inner',
    picture: 'panels',
  },
  {
    name: '--layout-card-min',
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
    kinds: [],
    allLayouts: false,
    group: 'Columns',
    label: 'Dashboard panel size',
    help: 'On dashboard pages, how narrow a panel may get before panels stack.',
    unit: 'px', min: 320, max: 800, step: 10,
    outline: ".sr-layout[data-layout='dashboard'] [data-region='main'] > *",
    picture: 'panels',
  },
];

export interface GridTokenDef extends GridControl {
  kind: 'length' | 'ratio';
  initial: string;
  sheet: keyof typeof SHEETS;
}

/** Every grid token with its slider. */
export const GRID_TOKENS: readonly GridTokenDef[] = GRID_CONTROLS.map((c) => ({ ...c, ...GRID_BASE.find((b) => b.name === c.name)! }));

/** Does a page's grid key (`tiles`, `split/aside`) read a token listed for these kinds? */
export function kindReads(kinds: readonly string[], key: string): boolean {
  return kinds.some((k) => (k.endsWith('*') ? key.split('/')[0] === k.slice(0, -1) : k === key));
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

/** A token's definition by name. */
export function tokenDef(name: string): GridTokenDef | undefined {
  return GRID_TOKENS.find((t) => t.name === name);
}

/** Where a token's slider sits while the stock value is in force. */
export function defaultAt(t: GridTokenDef): number {
  if (t.unit === 'px') {
    const m = t.initial.match(/^([\d.]+)px$/);
    return m ? Number(m[1]) : (t.at ?? t.min);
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

/** What the stock value reads as: its words, or the number it is. */
export function defaultLabel(t: GridTokenDef): string | undefined {
  return /^[\d.]+px$/.test(t.initial) ? undefined : t.defaultLabel;
}

// ——— scales ——————————————————————————————————————————————————————————————

export interface ScaleDef extends ScaleBase {
  group: (typeof TOKEN_GROUPS)[number] | 'Text';
  label: string;
  help: string;
  step: number;
  /** What it reaches, in words: which pages cannot be listed. */
  reach: string;
}
const SCALE_WORDS: Record<ScaleId, Pick<ScaleDef, 'group' | 'label' | 'help' | 'step' | 'reach'>> = {
  text: {
    group: 'Text',
    label: 'Body text',
    help: 'Paragraphs, cards and form fields. It only goes larger: smaller would make phones zoom into forms.',
    step: 0.02,
    reach: 'Text on every page',
  },
  labels: {
    group: 'Text',
    label: 'Labels and menus',
    help: 'Small capital labels, buttons, menus and notes. It only goes larger: smaller would be hard to read.',
    step: 0.02,
    reach: 'Labels on every page',
  },
  headings: {
    group: 'Text',
    label: 'Headings and big numbers',
    help: 'Page and section titles, and the large figures on stat tiles.',
    step: 0.05,
    reach: 'Shared page and section titles',
  },
  room: {
    group: 'Space',
    label: 'Room around sections',
    help: 'The space above, below and either side of each band of a page, under its heading, and inside tiles and panels.',
    step: 0.05,
    reach: 'Pages built from bands: most of the site',
  },
};
export const SCALES: readonly ScaleDef[] = SCALE_BASE.map((b) => ({ ...b, ...SCALE_WORDS[b.id] }));


// ——— knobs ———————————————————————————————————————————————————————————————

/** The rail sections a knob can sit in, and the headings inside each. */
export const KNOB_GROUPS = {
  shape: ['Corners', 'Cards', 'Lines', 'Buttons'],
  type: ['Titles and labels', 'Links and focus'],
  space: ['Density', 'Page opener'],
  finish: ['Motion', 'Texture'],
} as const;
export type KnobSection = keyof typeof KNOB_GROUPS;
type KnobGroup = (typeof KNOB_GROUPS)[KnobSection][number];

interface KnobWords {
  group: KnobGroup;
  label: string;
  help: string;
  /** Where it shows, in words. */
  reach: string;
  /** Other words for it, for the studio's search. */
  words: string;
  /** How a number reads. */
  format?: (v: number) => string;
  /** The name of each choice. */
  names?: Record<string, string>;
}
const px = (v: number) => (v === 0 ? 'None' : `${v} px`);
const pct = (v: number) => `${Math.round(v * 100)}%`;
const SHARED = 'Shared parts on every page';
const KNOB_WORDS: Record<KnobId, KnobWords> = {
  corners: { group: 'Corners', label: 'Cards and panels', help: 'How round the corners of cards, panels, stat tiles and pictures are.', reach: SHARED, words: 'rounded radius square soft', format: (v) => (v === 0 ? 'Square' : `${v} px`) },
  buttonCorners: { group: 'Corners', label: 'Buttons', help: 'All the way up makes a pill.', reach: SHARED, words: 'rounded radius pill square', format: (v) => (v === 0 ? 'Square' : v >= 20 ? 'Pill' : `${v} px`) },
  fieldCorners: { group: 'Corners', label: 'Boxes you type in', help: 'Text boxes, search boxes and drop-down lists.', reach: 'Forms on every page', words: 'rounded radius input form field', format: (v) => (v === 0 ? 'Square' : `${v} px`) },
  cardStyle: { group: 'Cards', label: 'Card style', help: 'How a card or stat tile is set apart from the page.', reach: SHARED, words: 'shadow border fill flat box panel tile', names: { outlined: 'Outlined', filled: 'Filled', raised: 'Raised', bare: 'Bare' } },
  cardEdge: { group: 'Cards', label: 'Coloured edge', help: 'The stripe down the left of a card that says how urgent it is.', reach: 'Pages with cards', words: 'stripe tone border left', format: px },
  shadow: { group: 'Cards', label: 'Shadow strength', help: 'Raised cards, menus and pop-ups.', reach: 'Menus, and cards when they are raised', words: 'depth elevation', format: (v) => (v === 0 ? 'None' : pct(v)) },
  lineWidth: { group: 'Lines', label: 'Line thickness', help: 'The lines round cards and buttons and between rows. Buttons and boxes keep a thin line at the least, so they can be found.', reach: SHARED, words: 'border weight rule hairline', format: px },
  lineStrength: { group: 'Lines', label: 'Line strength', help: 'How clearly lines show against the page.', reach: 'Every page', words: 'border colour contrast divider', format: pct },
  mainButton: { group: 'Buttons', label: 'Main button', help: 'The one button on a page that does the thing.', reach: SHARED, words: 'cta primary save publish', names: { ink: 'Solid', outline: 'Outline', accent: 'Highlight' } },
  otherButtons: { group: 'Buttons', label: 'Other buttons', help: 'Everything else you can press.', reach: SHARED, words: 'ghost secondary', names: { outline: 'Outline', quiet: 'Quiet', underlined: 'Underlined' } },
  buttonCase: { group: 'Buttons', label: 'Words on buttons', help: 'Capitals, or as they are written.', reach: SHARED, words: 'uppercase lowercase caps', names: { caps: 'CAPITALS', written: 'As written' } },
  titleCase: { group: 'Titles and labels', label: 'Titles', help: 'Page and section titles in capitals, or as they are written.', reach: 'Titles on every page but the front one', words: 'uppercase lowercase caps heading', names: { caps: 'CAPITALS', written: 'As written' } },
  labelStyle: { group: 'Titles and labels', label: 'Small labels', help: 'The little headings over titles, figures and columns. A page that types its own capitals keeps them.', reach: SHARED, words: 'kicker eyebrow uppercase letter spacing tracking', names: { spaced: 'S P A C E D', caps: 'CAPITALS', written: 'As written' } },
  links: { group: 'Links and focus', label: 'Links in text', help: 'Underlined when you point at them, or always.', reach: SHARED, words: 'underline', names: { hover: 'When pointed at', always: 'Always' } },
  focusRing: { group: 'Links and focus', label: 'Keyboard outline', help: 'The outline round whatever the keyboard is on.', reach: 'Every page', words: 'focus ring accessibility tab', format: px },
  density: { group: 'Density', label: 'Density', help: 'The room inside cards, buttons, boxes and table rows. On a touch screen buttons never get smaller than they are now.', reach: SHARED, words: 'compact roomy padding tight spacing', format: pct },
  opener: { group: 'Page opener', label: 'Height', help: 'The dark band with the title at the top of a page.', reach: 'Pages that open with a title band or cover', words: 'cover hero header slim tall', format: pct },
  openerTitle: { group: 'Page opener', label: 'Title size', help: 'The page title in that band, on top of the size of all headings.', reach: 'Pages that open with a title band or cover', words: 'cover hero heading big', format: pct },
  motion: { group: 'Motion', label: 'Movement', help: 'How fast things fade and slide. Off stops them everywhere, except drawings that run by themselves. A visitor whose device asks for less movement always gets less.', reach: 'Every page', words: 'animation transition speed reduce', names: { off: 'Off', quick: 'Quick', normal: 'Normal', slow: 'Slow' } },
  texture: { group: 'Texture', label: 'Pattern', help: 'The faint pattern over every page. How strong it is has its own slider.', reach: 'Every page', words: 'grain paper dots grid lines background', names: { paper: 'Paper', dots: 'Dots', grid: 'Grid', lines: 'Lines' } },
};

export type KnobControl = KnobDef & KnobWords & { id: KnobId; section: KnobSection };
/** Every knob with its words, in the order the studio shows them. */
export const KNOB_CONTROLS: readonly KnobControl[] = (KNOBS as readonly (KnobDef & { id: KnobId })[]).map((k) => {
  const w = KNOB_WORDS[k.id];
  const section = (Object.keys(KNOB_GROUPS) as KnobSection[]).find((s) => (KNOB_GROUPS[s] as readonly string[]).includes(w.group))!;
  return { ...k, ...w, section };
});

/** How a knob's value reads: "Raised", "8 px". */
export function sayKnob(id: KnobId, v: number | string): string {
  const w = KNOB_WORDS[id];
  return typeof v === 'number' ? (w.format?.(v) ?? String(v)) : (w.names?.[v] ?? v);
}

/** One press that sets several knobs. The first of each row is the stock. */
export const KNOB_PRESETS: Partial<Record<KnobGroup, { name: string; knobs: KnobValues }[]>> = {
  Corners: [
    { name: 'Square', knobs: { corners: 0, buttonCorners: 0, fieldCorners: 0 } },
    { name: 'Soft', knobs: { corners: 4, buttonCorners: 4, fieldCorners: 4 } },
    { name: 'Round', knobs: { corners: 12, buttonCorners: 8, fieldCorners: 8 } },
    { name: 'Pills', knobs: { corners: 16, buttonCorners: 24, fieldCorners: 14 } },
  ],
  Lines: [
    { name: 'Hairline', knobs: { lineWidth: 1, lineStrength: 1 } },
    { name: 'Clear', knobs: { lineWidth: 1, lineStrength: 2 } },
    { name: 'Bold', knobs: { lineWidth: 2, lineStrength: 2.5 } },
    { name: 'None', knobs: { lineWidth: 0, lineStrength: 1 } },
  ],
  Density: [
    { name: 'Normal', knobs: { density: 1 } },
    { name: 'Compact', knobs: { density: 0.75 } },
    { name: 'Roomy', knobs: { density: 1.25 } },
  ],
  'Page opener': [
    { name: 'Standard', knobs: { opener: 1, openerTitle: 1 } },
    { name: 'Slim', knobs: { opener: 0.5, openerTitle: 0.75 } },
    { name: 'Tall', knobs: { opener: 1.6, openerTitle: 1.15 } },
  ],
};
/** The knob's value in force: this layer's, else what it wears from below, else the stock. */
export function knobNow(id: KnobId, layer: KnobValues, inherited: KnobValues = {}): number | string {
  return layer[id] ?? inherited[id] ?? knobDef(id)!.stock;
}
/** Set knobs on a layer. One that matches what would show anyway is cleared, not kept. */
export function setKnobs(layer: ThemeLayer, values: KnobValues, inherited: KnobValues = {}): void {
  for (const [id, v] of Object.entries(values) as [KnobId, number | string][]) {
    if (v === (inherited[id] ?? knobDef(id)!.stock)) delete layer.knobs[id];
    else layer.knobs[id] = v;
  }
}

/** Which control moves a token: `{ kind, id }`, or null when the studio has none for it. */
export function controlForToken(token: string): { kind: 'grid' | 'scale' | 'knob'; id: string } | null {
  if (tokenDef(token)) return { kind: 'grid', id: token };
  const scale = SCALES.find((s) => token in s.tokens);
  if (scale) return { kind: 'scale', id: scale.id };
  const knob = KNOBS.find((k) => knobTokens(k.id).includes(token));
  return knob ? { kind: 'knob', id: knob.id } : null;
}

/** Every knob some ready-made look sets, at its stock: a look puts all of these where it wants them. */
const LOOK_STOCK: KnobValues = Object.fromEntries(LOOKS.flatMap((l) => Object.keys(l.knobs ?? {})).map((id) => [id, knobDef(id)!.stock]));
/** All the knobs a look sets. The others (links, keyboard outline, movement) stay as they were. */
export function lookKnobs(look: Look): KnobValues {
  return { ...LOOK_STOCK, ...look.knobs };
}

/** Set a text or room scale. One that matches what would show anyway is cleared. */
export function setScaleOn(layer: ThemeLayer, id: ScaleId, k: number | null, inherited: Pick<ThemeLayer, 'scales'>): void {
  if (k === null || k === (inherited.scales[id] ?? 1)) delete layer.scales[id];
  else layer.scales[id] = k;
}

// ——— reading —————————————————————————————————————————————————————————————

export interface ReadingPreset {
  name: string;
  text: number;
  leading: number;
}
export const READING_PRESETS: ReadingPreset[] = [
  { name: 'As designed', text: 1, leading: 1 },
  { name: 'Comfortable', text: 1.06, leading: 1.08 },
  { name: 'Large', text: 1.18, leading: 1.12 },
];
/** The sliders under Type > Reading, beside the size of text and labels. */
export const READING_CONTROLS = [
  { id: 'leading', label: 'Line spacing', help: 'The space between lines of ordinary text.', min: 0.9, max: 1.35, step: 0.01, stock: 1, words: 'line height leading paragraph', format: pct },
  { id: 'bodyWeight', label: 'Text weight', help: 'A little heavier can be easier to read on a dark page. Some faces only come in fixed weights and show the nearest.', min: 350, max: 550, step: 10, stock: 400, words: 'bold light thickness', format: (v: number) => (v === 400 ? 'Regular' : v < 400 ? `Lighter (${v})` : `Heavier (${v})`) },
  { id: 'bodyTracking', label: 'Letter spacing', help: 'A little more air between letters. Labels and headlines have their own.', min: -0.01, max: 0.05, step: 0.002, stock: 0, words: 'tracking', format: (v: number) => (v === 0 ? 'Normal' : `${v > 0 ? 'Looser' : 'Tighter'} (${v > 0 ? '+' : ''}${Math.round(v * 1000) / 10}%)`) },
] as const satisfies readonly { id: keyof TypeSettings; label: string; help: string; min: number; max: number; step: number; stock: number; words: string; format: (v: number) => string }[];

/**
 * Put a pairing's faces on a layer. How text reads (line spacing, weight,
 * letter spacing) and the headline spacing are not the pairing's, so they stay.
 */
export function putPairing(l: ThemeLayer, pr: Pairing, site: boolean): void {
  const { tracking, leading, bodyWeight, bodyTracking } = l.type;
  const keep = Object.fromEntries(Object.entries({ tracking, leading, bodyWeight, bodyTracking }).filter(([, v]) => v !== undefined));
  l.type = { ...(site && pr.id === PAIRINGS[0].id ? {} : { display: pr.display, body: pr.body, mono: pr.mono, weight: pr.weight }), ...keep };
}

// ——— in words ————————————————————————————————————————————————————————————

/** What a layer changes, in plain words ("colours, type and 2 spacing settings"). */
export function describeLayer(l: ThemeLayer): string[] {
  const parts: string[] = [];
  const scheme = l.scheme ? SCHEMES.find((s) => s.id === l.scheme)?.name : null;
  if (l.palette.day || l.palette.night) parts.push(scheme ? `${scheme} colours` : 'page colours');
  if (l.accent.day || l.accent.night) parts.push('highlight colour');
  if (l.second.day || l.second.night) parts.push('second colour');
  if (Object.keys(l.status).length) parts.push('good and warning colours');
  if (l.highlight || l.tints !== undefined) parts.push('highlights');
  if (l.ground) parts.push('the colour it opens in');
  if (Object.keys(l.paints).length) parts.push('poster colours');
  const t = l.type;
  if (t.display || t.body || t.mono || t.weight !== undefined || t.tracking !== undefined) parts.push('type');
  if (t.leading !== undefined || t.bodyWeight !== undefined || t.bodyTracking !== undefined) parts.push('how text reads');
  if (l.scales.text || l.scales.labels || l.scales.headings) parts.push('text size');
  if (l.scales.room) parts.push('room around sections');
  if (l.grain !== undefined) parts.push('texture strength');
  const groups = [...new Set(KNOB_CONTROLS.filter((k) => l.knobs[k.id] !== undefined).map((k) => k.group.toLowerCase()))];
  parts.push(...groups);
  const n = Object.keys(l.tokens).length;
  if (n) parts.push(`${n} spacing setting${n > 1 ? 's' : ''}`);
  return parts;
}

// ——— contrast ————————————————————————————————————————————————————————————

export { contrast } from './legible';
/** The grounds the accent sits on: paper and night (sr-tokens.css). */
export const GROUNDS = { day: STOCK_PALETTE.day.ground, night: STOCK_PALETTE.night.ground } as const;

/** The stock accents (SR-Infra tokens.json: color.accent light / dark), declared in themes.ts. */
export { STOCK_ACCENT };
