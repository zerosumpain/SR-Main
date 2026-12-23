/**
 * The design studio's KNOBS: shape, line, density, button, label, opener and
 * motion settings, one table entry each. This is the half every page loads:
 * ids, ranges, stock values and the CSS each value comes to. The words the
 * studio shows for them are in ./controls.
 *
 * How a knob reaches the page:
 *  - `root`    custom properties the shared parts read (sr-system.css declares
 *              the stock of each; the sr/ components and app.css read them);
 *  - `themed`  custom properties whose value names a colour token. A custom
 *              property resolves where it is declared, so these are written on
 *              every ground, or a dark band would get the paper's colour;
 *  - `rules`   whole rules, for the older kits (.nm-*, .stat-card) that other
 *              sheets own and jkai shares, and for things no token can say.
 *
 * Nothing is written at the stock value, so a site that sets no knob is the
 * site as designed. Every string here is fixed text or built from a number in
 * range: a saved value is never copied into the CSS as text.
 */

export interface KnobCss {
  root?: string[];
  themed?: string[];
  rules?: string[];
}
/** The other knobs' values, by id. (Not KnobValues: its ids come from the table below.) */
type AllKnobs = Readonly<Record<string, number | string | undefined>>;
interface KnobBase {
  id: string;
}
export interface NumberKnob extends KnobBase {
  kind: 'number';
  min: number;
  max: number;
  step: number;
  stock: number;
  css: (v: number, all: AllKnobs) => KnobCss;
}
export interface ChoiceKnob extends KnobBase {
  kind: 'choice';
  options: readonly string[];
  stock: string;
  css: (v: string, all: AllKnobs) => KnobCss;
}
export type KnobDef = NumberKnob | ChoiceKnob;

/** Out-ranks a component's own scoped rule, whatever order the sheets load in. */
const TOP = ':root:root:root';
/** Panels of the older kit, but not where a canvas inspector lays them flush. */
const PANEL = `${TOP} :is(.nm-sec, .stat-card, .nm-tile, .card-raised, .hs-card):not(:is(.nm-inline, .edge-inspector-body) *)`;
const KIT_FIELDS = `${TOP} :is(.nm-text-input, .nm-select, .nm-textarea)`;
const KIT_BUTTONS = `${TOP} :is(.nm-save-btn, .nm-btn-ghost)`;

const n = (x: number) => String(Math.round(x * 1000) / 1000);
const black = (pct: number) => `color-mix(in srgb, #000000 ${n(Math.min(90, pct))}%, transparent)`;
const ink = (pct: number) => `color-mix(in srgb, #1a1008 ${n(Math.min(90, pct))}%, transparent)`;

/** The label trackings of sr-tokens.css, for the label and button knobs. */
export const LABEL_TRACKING = {
  '--tracking-kicker': 0.12,
  '--tracking-label': 0.09,
  '--tracking-sub': 0.05,
  '--tracking-note': 0.03,
  '--tracking-label-wide': 0.1,
} as const;
export const CONTROL_TRACKING = { '--tracking-control': 0.07, '--tracking-chip': 0.05 } as const;
const track = (table: Record<string, number>, k: number) => Object.entries(table).map(([name, v]) => `${name}: ${n(v * k)}em`);

/** The durations of sr-tokens.css, in ms. */
export const DURATIONS = { '--t-colour': 200, '--t-border': 120, '--t-fast': 180, '--t-base': 220, '--t-slow': 360 } as const;

/** Patterns for the texture over the page: mid grey, so they hold on both grounds. */
const tile = (size: number, inner: string) =>
  `--grain: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'%3E${inner}%3C/svg%3E")`;
const TEXTURES: Record<string, string> = {
  dots: tile(16, "%3Ccircle cx='2' cy='2' r='1' fill='%23808080' fill-opacity='.5'/%3E"),
  grid: tile(32, "%3Cpath d='M32 .5H.5V32' fill='none' stroke='%23808080' stroke-opacity='.32'/%3E"),
  lines: tile(4, "%3Cpath d='M0 .5H4' stroke='%23808080' stroke-opacity='.32'/%3E"),
};

const CARD_FILLS: Record<string, KnobCss> = {
  filled: {
    root: ['--card-line: transparent'],
    themed: ['--card-fill: var(--card-bg)', '--tile-fill: var(--card-bg)', '--tile-fill-ink: var(--on-ink-12)'],
  },
  raised: {
    root: ['--card-line: transparent'],
    themed: ['--card-fill: var(--surface-card)', '--tile-fill: var(--surface-card)', '--tile-fill-ink: var(--on-ink-08)'],
  },
  bare: { root: ['--card-line: transparent', '--card-fill: transparent', '--tile-fill: transparent', '--tile-fill-ink: transparent'] },
};

export const KNOBS = [
  // ——— shape ———
  {
    id: 'corners', kind: 'number', min: 0, max: 24, step: 1, stock: 0,
    // The two named radii move too: the frames and tiles that use them are panels.
    css: (v) => ({
      root: [`--radius-card: ${v}px`, `--radius-sharp: ${v}px`, `--radius-round: ${v}px`],
      // Boxes pages draw for themselves, by the names they share, and the cards on /projects.
      rules: [`${PANEL}, ${TOP} .sr-page :is(.tile, .panel, .swatch, .banner), ${TOP} .pk { border-radius: var(--radius-card); }`],
    }),
  },
  {
    id: 'buttonCorners', kind: 'number', min: 0, max: 24, step: 1, stock: 0,
    css: (v) => ({ root: [`--radius-control: ${v}px`], rules: [`${KIT_BUTTONS} { border-radius: var(--radius-control); }`] }),
  },
  {
    id: 'fieldCorners', kind: 'number', min: 0, max: 20, step: 1, stock: 0,
    css: (v) => ({
      root: [`--radius-field: ${v}px`],
      rules: [`${KIT_FIELDS}, ${TOP} .sr-page :is(select, textarea, input:not([type='checkbox'], [type='radio'], [type='range'], [type='color'])) { border-radius: var(--radius-field); }`],
    }),
  },
  {
    id: 'cardStyle', kind: 'choice', options: ['outlined', 'filled', 'raised', 'bare'], stock: 'outlined',
    css: (v, all) => {
      const c = CARD_FILLS[v] ?? {};
      const k = typeof all.shadow === 'number' ? all.shadow : 1;
      const shadow = v === 'raised' ? [`--card-shadow: 0 1px 2px ${black(16 * k)}, 0 14px 28px -14px ${black(48 * k)}`] : [];
      return {
        root: [...(c.root ?? []), ...shadow],
        themed: c.themed,
        rules: [`${PANEL} { background: var(--card-fill); border-color: var(--card-line); box-shadow: var(--card-shadow, none); }`],
      };
    },
  },
  { id: 'cardEdge', kind: 'number', min: 0, max: 8, step: 1, stock: 3, css: (v) => ({ root: [`--card-edge: ${v}px`] }) },
  {
    id: 'shadow', kind: 'number', min: 0, max: 2, step: 0.1, stock: 1,
    css: (v) => {
      const pop = (mix: (p: number) => string, a: number, b: number) => `--elev-pop: 0 1px 2px ${mix(a * v)}, 0 12px 28px -18px ${mix(b * v)}`;
      return {
        root: [`--elev-frame: 0 18px 40px -32px ${ink(60 * v)}`, pop(ink, 5, 45)],
        // jkai's night sheet declares its own, in black.
        rules: [`html[data-jkai-theme='night']:root, html .jkai-night { ${pop(black, 30, 70)}; }`],
      };
    },
  },
  {
    id: 'lineWidth', kind: 'number', min: 0, max: 3, step: 0.5, stock: 1,
    css: (v) => {
      // A field or a ghost button with no line at all cannot be found, so theirs stops at 1px.
      const control = Math.max(1, v);
      return {
        root: [`--border-w: ${v}px`, `--control-w: ${control}px`],
        rules: [`${PANEL} { border-width: ${v}px; }`, `${KIT_BUTTONS}, ${KIT_FIELDS} { border-width: ${control}px; }`],
      };
    },
  },
  // Colours, so ./css writes it with the lines of the palette in force.
  { id: 'lineStrength', kind: 'number', min: 0.4, max: 3, step: 0.1, stock: 1, css: () => ({}) },
  // ——— buttons ———
  {
    id: 'mainButton', kind: 'choice', options: ['ink', 'outline', 'accent'], stock: 'ink',
    css: (v) => ({
      themed:
        v === 'accent'
          ? [
              // The accent as text is the one that passes on the page ground, so page-coloured text passes on it.
              '--cta-bg: var(--accent-text)', '--cta-ink: var(--bg)', '--cta-line: var(--accent-text)',
              '--cta-bg-hover: var(--accent-hover)', '--cta-line-hover: var(--accent-hover)',
              '--cta-bg-dark: var(--accent-on-dark)', '--cta-ink-dark: var(--chrome-bg)', '--cta-line-dark: var(--accent-on-dark)',
            ]
          : [
              '--cta-bg: transparent', '--cta-ink: var(--text-primary)', '--cta-line: var(--text-primary)',
              '--cta-bg-hover: var(--card-bg)', '--cta-line-hover: var(--text-primary)',
              '--cta-bg-dark: transparent', '--cta-ink-dark: var(--chrome-ink)', '--cta-line-dark: var(--chrome-ink)',
            ],
      rules: [
        `${TOP} .nm-save-btn { background: var(--cta-bg); color: var(--cta-ink); border-color: var(--cta-line); }`,
        `${TOP} .nm-save-btn:hover:not(:disabled) { background: var(--cta-bg-hover); border-color: var(--cta-line-hover); }`,
        `${TOP} .ink .nm-save-btn:is(button, a) { background: var(--cta-bg-dark); color: var(--cta-ink-dark); border-color: var(--cta-line-dark); }`,
      ],
    }),
  },
  {
    id: 'otherButtons', kind: 'choice', options: ['outline', 'quiet', 'underlined'], stock: 'outline',
    css: (v) => {
      const at = ":not([aria-pressed='true'], [data-active='true'])";
      const ghost = `${TOP} .nm-btn-ghost${at}`;
      return v === 'quiet'
        ? {
            root: ['--btn-line: transparent', '--btn-line-dark: transparent'],
            themed: ['--btn-bg: var(--card-bg)', '--btn-bg-dark: var(--on-ink-12)'],
            rules: [`${ghost} { background: var(--btn-bg); border-color: transparent; }`, `${TOP} .ink .nm-btn-ghost${at} { background: var(--btn-bg-dark); }`],
          }
        : {
            root: ['--btn-line: transparent', '--btn-line-dark: transparent', '--btn-line-hover: transparent', '--btn-deco: underline'],
            rules: [`${ghost} { border-color: transparent; text-decoration: underline; text-underline-offset: 0.3em; }`],
          };
    },
  },
  {
    id: 'buttonCase', kind: 'choice', options: ['caps', 'written'], stock: 'caps',
    css: () => ({ root: ['--case-control: none', ...track(CONTROL_TRACKING, 0.2)], rules: [`${KIT_BUTTONS} { text-transform: none; }`] }),
  },
  // ——— words ———
  {
    id: 'titleCase', kind: 'choice', options: ['caps', 'written'], stock: 'caps',
    css: () => ({ root: ['--case-title: none'], rules: [`${TOP} .sr-page :is(h1, h2, h3) { text-transform: none; }`] }),
  },
  {
    id: 'labelStyle', kind: 'choice', options: ['spaced', 'caps', 'written'], stock: 'spaced',
    css: (v) => {
      const k = v === 'caps' ? 0.35 : 0.1;
      return {
        root: [...(v === 'written' ? ['--case-label: none'] : []), `--label-track: ${k}`, ...track(LABEL_TRACKING, k)],
        rules: v === 'written' ? [`${TOP} :is(.sr-label-tight, .stat-card-label, .nm-pill, .nm-tab, .nm-table th, .metric-label) { text-transform: none; }`] : [],
      };
    },
  },
  {
    id: 'links', kind: 'choice', options: ['hover', 'always'], stock: 'hover',
    css: () => ({
      root: ['--link-line: underline'],
      rules: [`${TOP} .sr-page :is(p, dd, td, blockquote) a:not(.cta, .btn, .chip, .tag, .pill), ${TOP} .nm-link-btn { text-decoration-line: underline; text-underline-offset: 0.18em; }`],
    }),
  },
  { id: 'focusRing', kind: 'number', min: 2, max: 5, step: 1, stock: 2, css: (v) => ({ root: [`--focus-w: ${v}px`], rules: [`:focus-visible { outline-width: ${v}px !important; }`] }) },
  // ——— space ———
  {
    id: 'density', kind: 'number', min: 0.6, max: 1.5, step: 0.05, stock: 1,
    css: (v) => {
      const d = (x: string) => `calc(${x} * var(--density))`;
      const c = (x: string) => `calc(${x} * var(--density-control))`;
      return {
        root: [`--density: ${n(v)}`, `--density-control: ${n(v)}`],
        rules: [
          `${PANEL}:is(.nm-sec, .stat-card) { padding: ${d('1rem')} ${d('1.1rem')}; }`,
          `${KIT_BUTTONS}:not(.nm-inline *) { padding: ${c('8px')} ${c('16px')}; }`,
          `${TOP} .nm-table :is(td, th) { padding-block: ${d('7px')}; }`,
          // A finger needs the height a mouse does not: tighter never means shorter buttons on a touch screen.
          ...(v < 1 ? ['@media (pointer: coarse) { :root:root { --density-control: 1; } }'] : []),
        ],
      };
    },
  },
  { id: 'opener', kind: 'number', min: 0.4, max: 1.8, step: 0.1, stock: 1, css: (v) => ({ root: [`--opener: ${n(v)}`] }) },
  { id: 'openerTitle', kind: 'number', min: 0.6, max: 1.3, step: 0.05, stock: 1, css: (v) => ({ root: [`--opener-title: ${n(v)}`] }) },
  // ——— motion and texture ———
  {
    id: 'motion', kind: 'choice', options: ['off', 'quick', 'normal', 'slow'], stock: 'normal',
    css: (v) => {
      const k = v === 'off' ? 0 : v === 'quick' ? 0.5 : 2;
      return {
        root: Object.entries(DURATIONS).map(([name, ms]) => `${name}: ${ms * k}ms`),
        rules:
          v === 'off'
            ? [
                // Most durations are typed on the page, so Off has to be a rule. Not zero: a page may wait for the end event.
                '*, *::before, *::after { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; scroll-behavior: auto !important; }',
                '::view-transition-old(root), ::view-transition-new(root) { animation-duration: 0.01ms !important; }',
              ]
            : [`${TOP}::view-transition-old(root), ${TOP}::view-transition-new(root) { animation-duration: ${180 * k}ms; }`],
      };
    },
  },
  { id: 'texture', kind: 'choice', options: ['paper', 'dots', 'grid', 'lines'], stock: 'paper', css: (v) => ({ root: [TEXTURES[v], '--grain-size: auto'] }) },
] as const satisfies readonly KnobDef[];

export type KnobId = (typeof KNOBS)[number]['id'];
export type KnobValues = Partial<Record<KnobId, number | string>>;
export const KNOB_IDS = KNOBS.map((k) => k.id) as readonly KnobId[];

export function knobDef(id: string): KnobDef | undefined {
  return (KNOBS as readonly KnobDef[]).find((k) => k.id === id);
}

/** A knob's value if it is one this knob can take: a number in range or a listed choice. */
export function cleanKnob(id: string, v: unknown): number | string | undefined {
  const k = knobDef(id);
  if (!k) return undefined;
  if (k.kind === 'choice') return typeof v === 'string' && k.options.includes(v) ? v : undefined;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < k.min || v > k.max) return undefined;
  return Math.round(v * 100) / 100;
}

/** Valid knobs only. Stock values are dropped sitewide; a section or page keeps them, to undo the site's. */
export function cleanKnobs(raw: unknown, keepStock: boolean): KnobValues {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out: KnobValues = {};
  for (const id of KNOB_IDS) {
    const v = cleanKnob(id, r[id]);
    if (v !== undefined && (keepStock || v !== knobDef(id)!.stock)) out[id] = v;
  }
  return out;
}

/** What a set of knobs comes to (nothing at stock). */
export function knobCss(knobs: KnobValues | undefined): Required<KnobCss> {
  const out: Required<KnobCss> = { root: [], themed: [], rules: [] };
  if (!knobs) return out;
  for (const k of KNOBS as readonly KnobDef[]) {
    const v = cleanKnob(k.id, knobs[k.id as KnobId]);
    if (v === undefined || v === k.stock) continue;
    const c = k.kind === 'number' ? k.css(v as number, knobs) : k.css(v as string, knobs);
    out.root.push(...(c.root ?? []));
    out.themed.push(...(c.themed ?? []));
    out.rules.push(...(c.rules ?? []));
  }
  return out;
}

/** The custom properties a knob can write, so a token can be traced back to its control. */
export function knobTokens(id: KnobId): string[] {
  const k = knobDef(id)!;
  const tries = k.kind === 'number' ? [k.min, k.max] : k.options;
  const css = tries.map((v) => knobCss({ [id]: v }));
  return [...new Set(css.flatMap((c) => [...c.root, ...c.themed]).map((d) => d.slice(0, d.indexOf(':'))))];
}
