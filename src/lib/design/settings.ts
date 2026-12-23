/**
 * Every setting of the design studio as one list: what it is called, where it
 * sits, and how to read it from a layer and write it to one. The panels draw
 * the settings their own way; the search, the inspector, the "All settings"
 * table, the publish list and the design-token file all work from here, so a
 * setting is described once.
 *
 * A value is in the units its control shows (percent for a scale, thousandths
 * of an em for letter spacing), so it can be read out as it is. Studio only.
 */
import { GRID_TOKENS, KNOB_CONTROLS, READING_CONTROLS, SCALES, defaultAt, formatSlider, sliderToken, sliderValue, type KnobSection } from './controls';
import { knobDef, knobTokens } from './knobs';
import type { GridToken, ThemeLayer } from './model';
import { GROUND_LIST, groundName } from './paint-mix';
import { PAINT_STRENGTH, type PaintFamily } from './paints';
import { FONTS, STOCK_ACCENT, STOCK_FONTS, STOCK_PALETTE, STOCK_SECOND, STOCK_STATUS, fontById, type FontRole, type Ground, type PaletteKey, type StatusId } from './themes';

/** The studio's sections, in the order of its rail. */
export const SECTIONS = [
  { id: 'looks', label: 'Looks', what: 'Whole looks, colour schemes and your saved versions' },
  { id: 'colour', label: 'Colour', what: 'Highlight colours, page colours, good and warning' },
  { id: 'posters', label: 'Posters', what: 'The colour each part of the site opens in, and the paints' },
  { id: 'type', label: 'Type', what: 'Faces, how text reads, titles and labels' },
  { id: 'shape', label: 'Shape', what: 'Corners, cards, lines and buttons' },
  { id: 'space', label: 'Space', what: 'Density, the page opener, gaps and column widths' },
  { id: 'finish', label: 'Finish', what: 'Movement and the texture over the page' },
  { id: 'layout', label: 'Layout', what: 'How a page is arranged' },
  { id: 'check', label: 'Check', what: 'How much of a page follows the studio' },
  { id: 'history', label: 'History', what: 'What was published, and making it permanent' },
  { id: 'all', label: 'All', what: 'Every setting in one table, import and export' },
] as const;
export type SectionId = (typeof SECTIONS)[number]['id'];

export type SettingValue = number | string;
interface Base {
  id: string;
  section: SectionId;
  group: string;
  label: string;
  /** Other words for it, for the search. */
  words: string;
  /** The element that holds its control in its section (`ctl-…`). */
  ctl: string;
  /** Set for a setting that has one value on dark pages and another on light. */
  ground?: Ground;
  stock: SettingValue;
  read: (l: ThemeLayer) => SettingValue | undefined;
  /** Write a value this setting can take, or clear it. */
  write: (l: ThemeLayer, v: SettingValue | undefined) => void;
  say: (v: SettingValue) => string;
}
export interface RangeSetting extends Base {
  kind: 'range';
  min: number;
  max: number;
  step: number;
}
export interface ChoiceSetting extends Base {
  kind: 'choice';
  options: { value: string; name: string }[];
}
export interface ColourSetting extends Base {
  kind: 'colour';
  /** A setting that is off until a colour is picked, rather than stock. */
  optional?: boolean;
}
export type Setting = RangeSetting | ChoiceSetting | ColourSetting;

const GROUNDS: Ground[] = ['night', 'day'];
const percent = (v: SettingValue) => (v === 100 ? 'As designed' : `${v}%`);
const hexSay = (v: SettingValue) => String(v);

/** Set or delete one key of a plain object. */
function put<T extends object, K extends keyof T>(o: T, k: K, v: T[K] | undefined): void {
  if (v === undefined) delete o[k];
  else o[k] = v;
}

// ——— the list ————————————————————————————————————————————————————————————

function colours(): Setting[] {
  const out: Setting[] = [];
  const pair = (which: 'accent' | 'second', label: string, stock: Record<Ground, string>, words: string) => {
    for (const g of GROUNDS)
      out.push({
        kind: 'colour', id: `${which}.${g}`, section: 'colour', group: 'Highlights', label, words, ctl: `ctl-${which}-${g}`, ground: g, stock: stock[g],
        read: (l) => l[which][g],
        write: (l, v) => put(l[which], g, v as string | undefined),
        say: hexSay,
      });
  };
  pair('accent', 'Highlight colour', STOCK_ACCENT, 'accent orange link brand pop');
  pair('second', 'Second colour', STOCK_SECOND, 'accent petrol teal information fact');
  const PALETTE: { k: PaletteKey; label: string; words: string }[] = [
    { k: 'ground', label: 'Page', words: 'background paper ground' },
    { k: 'surface', label: 'Cards and panels', words: 'background surface tile' },
    { k: 'ink', label: 'Text and lines', words: 'foreground ink border font colour' },
    { k: 'chrome', label: 'Top bar', words: 'header navigation menu black band' },
    { k: 'chromeInk', label: 'Top bar text', words: 'header navigation menu' },
  ];
  for (const p of PALETTE)
    for (const g of GROUNDS)
      out.push({
        kind: 'colour', id: `palette.${p.k}.${g}`, section: 'colour', group: 'Page colours', label: p.label, words: p.words, ctl: `ctl-palette-${g}`, ground: g, stock: STOCK_PALETTE[g][p.k],
        read: (l) => l.palette[g]?.[p.k],
        write: (l, v) => {
          const next = { ...(l.palette[g] ?? {}) };
          put(next, p.k, v as string | undefined);
          if (Object.keys(next).length) l.palette[g] = next;
          else delete l.palette[g];
          // Changed by hand: no longer the scheme it started from.
          delete l.scheme;
        },
        say: hexSay,
      });
  const STATUS: { id: StatusId; label: string; words: string }[] = [
    { id: 'good', label: 'Good', words: 'success green tick status' },
    { id: 'warn', label: 'Warning', words: 'amber yellow status' },
    { id: 'error', label: 'Error', words: 'red danger failed status' },
  ];
  for (const s of STATUS)
    for (const g of GROUNDS)
      out.push({
        kind: 'colour', id: `status.${s.id}.${g}`, section: 'colour', group: 'Good and warning', label: s.label, words: s.words, ctl: `ctl-status-${g}`, ground: g, stock: STOCK_STATUS[s.id][g],
        read: (l) => l.status[s.id]?.[g],
        write: (l, v) => {
          const next = { ...(l.status[s.id] ?? {}) };
          put(next, g, v as string | undefined);
          if (next.day || next.night) l.status[s.id] = next;
          else delete l.status[s.id];
        },
        say: hexSay,
      });
  out.push({
    kind: 'colour', id: 'highlight', section: 'colour', group: 'Highlights', label: 'Highlighter', words: 'selection mark marker yellow', ctl: 'ctl-highlight', stock: '', optional: true,
    read: (l) => l.highlight,
    write: (l, v) => put(l, 'highlight', v as string | undefined),
    say: (v) => (v ? String(v) : 'The highlight colour'),
  });
  out.push({
    kind: 'range', id: 'tints', section: 'colour', group: 'Highlights', label: 'Wash strength', words: 'tint hover selected background', ctl: 'ctl-tints', min: 40, max: 200, step: 10, stock: 100,
    read: (l) => (l.tints === undefined ? undefined : Math.round(l.tints * 100)),
    write: (l, v) => put(l, 'tints', v === undefined ? undefined : Number(v) / 100),
    say: percent,
  });
  return out;
}

/** What a paint family is called, and what it takes its hue from until it has a colour of its own. */
export const FAMILY_WORDS: Record<PaintFamily, { label: string; follows: string; makes: string; words: string }> = {
  warm: { label: 'Warm posters', follows: 'the highlight colour on dark pages', makes: 'Orange, and the burnt and rust that go with it', words: 'orange burnt rust' },
  cool: { label: 'Cool posters', follows: 'the second colour', makes: 'Petrol, pale and the night sky', words: 'petrol deep pale sky blue' },
  green: { label: 'Green posters', follows: 'the colour for good', makes: 'Olive and leaf', words: 'olive leaf' },
};
function posters(): Setting[] {
  const out: Setting[] = [
    {
      // '' is the site's own list ($lib/design/grounds), which no one colour stands for.
      kind: 'choice', id: 'ground', section: 'posters', group: 'Opens in', label: 'Colour it opens in', words: 'poster opener cover title band ground background section', ctl: 'ctl-ground', stock: '',
      options: [{ value: '', name: 'The one it was given' }, ...GROUND_LIST.map((g) => ({ value: g.id, name: g.name }))],
      read: (l) => l.ground,
      write: (l, v) => put(l, 'ground', (v || undefined) as ThemeLayer['ground']),
      say: (v) => (v ? groundName(String(v)) : 'The one it was given'),
    },
  ];
  for (const f of Object.keys(FAMILY_WORDS) as PaintFamily[])
    out.push({
      kind: 'colour', id: `paint.${f}`, section: 'posters', group: 'Paints', label: FAMILY_WORDS[f].label, words: `paint ground tile ${FAMILY_WORDS[f].words}`, ctl: `ctl-paint-${f}`, stock: '', optional: true,
      read: (l) => l.paints[f],
      write: (l, v) => put(l.paints, f, v as string | undefined),
      say: (v) => (v ? String(v) : `Follows ${FAMILY_WORDS[f].follows}`),
    });
  out.push({
    kind: 'range', id: 'paint.strength', section: 'posters', group: 'Paints', label: 'Strength of the paints', words: 'poster saturation vivid soft muted bright', ctl: 'ctl-paint-strength', min: PAINT_STRENGTH.min * 100, max: PAINT_STRENGTH.max * 100, step: 5, stock: 100,
    read: (l) => (l.paints.strength === undefined ? undefined : Math.round(l.paints.strength * 100)),
    write: (l, v) => put(l.paints, 'strength', v === undefined ? undefined : Number(v) / 100),
    say: percent,
  });
  return out;
}

const WEIGHTS: Record<number, string> = { 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' };
export const sayWeight = (v: SettingValue) => WEIGHTS[Number(v)] ?? String(v);
export const saySpacing = (v: SettingValue) => (Number(v) === 0 ? 'Normal' : Number(v) < 0 ? `Tighter (${Number(v) / 10})` : `Looser (+${Number(v) / 10})`);

function type(): Setting[] {
  const faces: { role: FontRole; label: string; words: string }[] = [
    { role: 'display', label: 'Headline face', words: 'font family title heading' },
    { role: 'body', label: 'Text face', words: 'font family paragraph body' },
    { role: 'mono', label: 'Label and code face', words: 'font family monospace code' },
  ];
  const out: Setting[] = faces.map(({ role, label, words }) => ({
    kind: 'choice', id: `face.${role}`, section: 'type', group: 'Faces', label, words, ctl: `ctl-face-${role}`, stock: STOCK_FONTS[role],
    options: FONTS.filter((f) => f.roles.includes(role)).map((f) => ({ value: f.id, name: f.name })),
    read: (l) => l.type[role],
    write: (l, v) => put(l.type, role, v as string | undefined),
    say: (v) => fontById(String(v))?.name ?? String(v),
  }));
  out.push(
    {
      kind: 'range', id: 'weight', section: 'type', group: 'Titles and labels', label: 'Headline weight', words: 'bold heavy light thickness title heading', ctl: 'ctl-weight', min: 300, max: 900, step: 100, stock: 800,
      read: (l) => l.type.weight,
      write: (l, v) => put(l.type, 'weight', v as number | undefined),
      say: sayWeight,
    },
    {
      kind: 'range', id: 'tracking', section: 'type', group: 'Titles and labels', label: 'Headline letter spacing', words: 'tracking tight loose title heading', ctl: 'ctl-tracking', min: -60, max: 120, step: 5, stock: -20,
      read: (l) => (l.type.tracking === undefined ? undefined : Math.round(l.type.tracking * 1000)),
      write: (l, v) => put(l.type, 'tracking', v === undefined ? undefined : Number(v) / 1000),
      say: saySpacing,
    },
  );
  for (const r of READING_CONTROLS)
    out.push({
      kind: 'range', id: r.id, section: 'type', group: 'Reading', label: r.label, words: r.words, ctl: `ctl-${r.id}`, min: r.min, max: r.max, step: r.step, stock: r.stock,
      read: (l) => l.type[r.id],
      write: (l, v) => put(l.type, r.id, v as number | undefined),
      say: (v) => r.format(Number(v)),
    });
  return out;
}

const SCALE_AT: Record<string, { section: SectionId; group: string; words: string }> = {
  text: { section: 'type', group: 'Reading', words: 'font size bigger larger paragraph' },
  labels: { section: 'type', group: 'Titles and labels', words: 'font size small capitals menu kicker' },
  headings: { section: 'type', group: 'Titles and labels', words: 'font size title heading figure number' },
  room: { section: 'space', group: 'Space', words: 'padding margin gutter band section spacing' },
};
const scales = (): Setting[] =>
  SCALES.map((s) => ({
    kind: 'range', id: s.id, ...SCALE_AT[s.id], label: s.label, ctl: `ctl-${s.id}`, min: Math.round(s.min * 100), max: Math.round(s.max * 100), step: Math.round(s.step * 100), stock: 100,
    read: (l) => (l.scales[s.id as 'text'] === undefined ? undefined : Math.round(l.scales[s.id as 'text']! * 100)),
    write: (l, v) => put(l.scales, s.id as 'text', v === undefined ? undefined : Number(v) / 100),
    say: percent,
  }));

const KNOB_SECTION: Record<KnobSection, SectionId> = { shape: 'shape', type: 'type', space: 'space', finish: 'finish' };
const knobs = (): Setting[] =>
  KNOB_CONTROLS.map((k): Setting => {
    // Said out of its group ("Buttons", "Height"), a knob needs the group's name too.
    const alone: Partial<Record<string, string>> = { Corners: `Corners: ${k.label.toLowerCase()}`, 'Page opener': `Page opener: ${k.label.toLowerCase()}`, Texture: 'Texture' };
    const base = {
      id: k.id, section: KNOB_SECTION[k.section], group: k.group, label: alone[k.group] ?? k.label, words: `${k.words} ${k.group}`, ctl: `ctl-${k.id}`,
      read: (l: ThemeLayer) => l.knobs[k.id],
      write: (l: ThemeLayer, v: SettingValue | undefined) => put(l.knobs, k.id, v),
    };
    return k.kind === 'number'
      ? { ...base, kind: 'range', min: k.min, max: k.max, step: k.step, stock: k.stock, say: (v) => k.format?.(Number(v)) ?? String(v) }
      : { ...base, kind: 'choice', stock: k.stock, options: k.options.map((o) => ({ value: o, name: k.names?.[o] ?? o })), say: (v) => k.names?.[String(v)] ?? String(v) };
  });

const grid = (): Setting[] =>
  GRID_TOKENS.map((t) => ({
    kind: 'range', id: t.name, section: 'space', group: t.group, label: t.label, words: `${t.help} width gap column`, ctl: `ctl-${t.name}`, min: t.min, max: t.max, step: t.step, stock: defaultAt(t),
    read: (l) => sliderValue(t, l.tokens[t.name]) ?? undefined,
    write: (l, v) => put(l.tokens, t.name, v === undefined ? undefined : (sliderToken(t, Number(v)) ?? undefined)),
    say: (v) => (v === defaultAt(t) && t.defaultLabel ? t.defaultLabel : formatSlider(t, Number(v))),
  }));

const grain: Setting = {
  kind: 'range', id: 'grain', section: 'finish', group: 'Texture', label: 'Texture strength', words: 'grain paper noise', ctl: 'ctl-grain', min: 0, max: 100, step: 5, stock: 100,
  read: (l) => (l.grain === undefined ? undefined : Math.round(l.grain * 100)),
  write: (l, v) => put(l, 'grain', v === undefined ? undefined : Number(v) / 100),
  say: (v) => (v === 0 ? 'None' : `${v}%`),
};

export const SETTINGS: readonly Setting[] = (() => {
  const all = [...colours(), ...posters(), ...type(), ...scales(), ...knobs(), grain, ...grid()];
  const rank = (s: Setting) => SECTIONS.findIndex((x) => x.id === s.section);
  return all.map((s, i) => ({ s, i })).sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i).map((x) => x.s);
})();
export const settingById = (id: string): Setting | undefined => SETTINGS.find((s) => s.id === id);

export const GROUND_NAMES: Record<Ground, string> = { night: 'dark', day: 'light' };
/** A setting's name on its own: "Page, dark". */
export const settingName = (s: Setting) => (s.ground ? `${s.label}, ${GROUND_NAMES[s.ground]}` : s.label);

/** What shows: this layer's value, else what it wears from below, else the stock. */
export function settingNow(s: Setting, layer: ThemeLayer, inherited?: ThemeLayer): SettingValue {
  return s.read(layer) ?? (inherited && s.read(inherited)) ?? s.stock;
}
/** Set a value; one that matches what would show anyway is cleared, not kept. */
export function putSetting(s: Setting, l: ThemeLayer, v: SettingValue | undefined, inherited?: ThemeLayer): void {
  s.write(l, v === undefined || v === ((inherited && s.read(inherited)) ?? s.stock) ? undefined : v);
}

/** Settings that match every word typed, best first: its name, then its other words. */
export function findSettings(query: string): Setting[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: { s: Setting; n: number; i: number }[] = [];
  SETTINGS.forEach((s, i) => {
    const name = settingName(s).toLowerCase();
    const rest = `${s.group} ${s.words} ${s.id}`.toLowerCase();
    let n = 0;
    for (const w of words) {
      if (name.startsWith(w)) n += 4;
      else if (name.includes(w)) n += 3;
      else if (rest.includes(w)) n += 1;
      else return;
    }
    scored.push({ s, n, i });
  });
  return scored.sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.s);
}

// ——— from a token back to its settings ————————————————————————————————————

/** Colour, face and reading tokens, by the setting that writes them (./css). */
const NAMED: [RegExp, string][] = [
  [/^--(accent|accent-text|accent-hover|accent-glow|accent-tint-\d+|accent-on-dark(-\d+)?|status-run|glow-live)$/, 'accent'],
  [/^--(accent-ink(-hover|-tint-\d+|-on-dark)?|info|status-ok)$/, 'second'],
  [/^--(bg|bg-base|surface-elevated|surface-shell|surface-rail(-deep)?)$/, 'palette.ground'],
  [/^--surface-card$/, 'palette.surface'],
  [/^--(text-(primary|secondary|muted|ghost)|card-border|divider|line|line-hair|line-strong|card-bg|bg-section|surface-(sunken|overlay)|chart-reference)$/, 'palette.ink'],
  [/^--(chrome-bg|code-bg)$/, 'palette.chrome'],
  [/^--(chrome-ink|code-text|on-ink-\d+)$/, 'palette.chromeInk'],
  [/^--(good(-line|-on-dark)?|success(-bg|-border)?)$/, 'status.good'],
  [/^--warn(-bg|-border)?$/, 'status.warn'],
  [/^--(error(-hover|-bg|-border)?|status-fail)$/, 'status.error'],
  // A paint's own setting, not the colour it may be following: that one moves links too.
  [/^--c-(orange|burnt|rust)$/, 'paint.warm'],
  [/^--c-(petrol|deep|pale)$/, 'paint.cool'],
  [/^--c-(olive|leaf)$/, 'paint.green'],
  [/^--font-display$/, 'face.display'],
  [/^--font-(body|sans)$/, 'face.body'],
  [/^--font-(mono|code|brand)$/, 'face.mono'],
  [/^--font-display-weight$/, 'weight'],
  [/^--tracking-display$/, 'tracking'],
  [/^--font-body-weight$/, 'bodyWeight'],
  [/^--tracking-body$/, 'bodyTracking'],
  [/^--lh-(base|body|strap|note)$/, 'leading'],
  [/^--grain(-size)?$/, 'texture'],
];
const knobByToken = (() => {
  const out = new Map<string, string>();
  for (const k of KNOB_CONTROLS) for (const t of knobTokens(k.id)) if (!out.has(t)) out.set(t, k.id);
  return out;
})();

/** The setting that moves a token on this ground, or undefined when none does. */
export function settingForToken(token: string, ground: Ground): Setting | undefined {
  if (GRID_TOKENS.some((t) => t.name === (token as GridToken))) return settingById(token);
  const scale = SCALES.find((s) => token in s.tokens);
  if (scale) return settingById(scale.id);
  const named = NAMED.find(([re]) => re.test(token))?.[1];
  if (named) return settingById(named) ?? settingById(`${named}.${ground}`);
  const knob = knobByToken.get(token);
  return knob && knobDef(knob) ? settingById(knob) : undefined;
}
