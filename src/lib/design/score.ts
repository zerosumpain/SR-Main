/**
 * How much of a page follows the studio, measured on the page itself: each
 * family of settings is pushed a long way, and what did not move was typed by
 * hand. Every push is taken back before the browser can paint.
 *
 * The same push says which single settings do anything on a page
 * (`measureSettings`), so a control that would do nothing can say so.
 */
import { studioCss } from './css';
import { hasOwnText } from './inspect';
import { EMPTY_STUDIO, emptyLayer, type StudioSettings, type ThemeLayer } from './model';
import { SETTINGS, type SectionId, type Setting } from './settings';

export const FAMILIES = [
  { id: 'text', label: 'Text size', one: 'piece of text', many: 'pieces of text', control: 'Body text' },
  { id: 'reading', label: 'Line spacing', one: 'piece of text', many: 'pieces of text', control: 'Line spacing' },
  { id: 'titles', label: 'Titles', one: 'headline', many: 'headlines', control: 'Headings and big numbers' },
  { id: 'labels', label: 'Labels', one: 'label', many: 'labels', control: 'Labels and menus' },
  { id: 'colour', label: 'Colour', one: 'colour', many: 'colours', control: 'page and highlight colours' },
  { id: 'corners', label: 'Corners', one: 'box', many: 'boxes', control: 'Corners' },
  { id: 'space', label: 'Space', one: 'box', many: 'boxes', control: 'space and density' },
] as const;
export type FamilyId = (typeof FAMILIES)[number]['id'];

/** How many of each family's parts moved, of how many there are. */
export type Counts = Record<FamilyId, [moved: number, of: number]>;
export interface Score {
  counts: Counts;
  /** 0 to 100, or null for a page with nothing to measure. */
  total: number | null;
}
export interface Measured extends Score {
  /** What did not move, to outline. */
  missed: Record<FamilyId, Element[]>;
}

/** The families a page has, each counting the same: a page's one title matters as much as its hundred labels. */
export function totalOf(counts: Counts): number | null {
  const shares = FAMILIES.map((f) => counts[f.id]).filter(([, of]) => of > 0).map(([m, of]) => m / of);
  return shares.length ? Math.round((shares.reduce((a, b) => a + b, 0) / shares.length) * 100) : null;
}
export const share = ([moved, of]: [number, number]): number | null => (of ? Math.round((moved / of) * 100) : null);

/** Bring stored counts back, or null if they are not counts. */
export function cleanCounts(raw: unknown): Counts | null {
  if (!raw || typeof raw !== 'object') return null;
  const out = {} as Counts;
  for (const f of FAMILIES) {
    const v = (raw as Record<string, unknown>)[f.id];
    if (!Array.isArray(v) || v.length !== 2 || !v.every((n) => Number.isInteger(n) && n >= 0 && n <= 100_000) || v[0] > v[1]) return null;
    out[f.id] = [v[0], v[1]];
  }
  return out;
}

/** Under a low score, in words. */
export function sayFamily(id: FamilyId, [moved, of]: [number, number]): string {
  const f = FAMILIES.find((x) => x.id === id)!;
  if (!of) return `There is none on this page.`;
  if (moved === of) return `Every ${f.one} follows the ${f.control} setting${id === 'colour' || id === 'space' ? 's' : ''}.`;
  const left = of - moved;
  return `${left} of ${of} ${of === 1 ? f.one : f.many} ${left === 1 ? 'is' : 'are'} set on the page itself, so ${f.control} ${id === 'colour' || id === 'space' ? 'do' : 'does'} not move ${left === 1 ? 'it' : 'them'}.`;
}

// ——— pushing ——————————————————————————————————————————————————————————————

/** A transition would leave a value where it started when read at once. */
const STILL = '*, *::before, *::after { transition: none !important; animation-play-state: paused !important; }\n';
const pushed = (l: Partial<ThemeLayer>): StudioSettings => ({ ...EMPTY_STUDIO, ...emptyLayer(), ...l });

/** Odd colours, far from any page's own. */
const ODD = { ground: '#013a5e', surface: '#5e013a', ink: '#7bff3c', chrome: '#3a5e01', chromeInk: '#ff3cf0' };
const PUSH: Record<FamilyId, StudioSettings> = {
  text: pushed({ scales: { text: 1.3 } }),
  reading: pushed({ type: { leading: 1.35 } }),
  titles: pushed({ scales: { headings: 1.25 }, knobs: { openerTitle: 0.6 } }),
  labels: pushed({ scales: { labels: 1.3 } }),
  colour: pushed({
    palette: { day: ODD, night: ODD },
    accent: { day: '#ff00aa', night: '#ff00aa' },
    second: { day: '#00ffd0', night: '#00ffd0' },
    status: { good: { day: '#a1b2c3', night: '#a1b2c3' }, warn: { day: '#c3b2a1', night: '#c3b2a1' }, error: { day: '#b2a1c3', night: '#b2a1c3' } },
  }),
  corners: pushed({ knobs: { corners: 17, buttonCorners: 19, fieldCorners: 13 } }),
  space: pushed({ tokens: { '--tile-gap': '3px', '--layout-gap': '9px' }, scales: { room: 1.3 }, knobs: { density: 0.6, opener: 1.8 } }),
};

interface Seen {
  el: HTMLElement;
  /** The families this element speaks for, and what to read for each. */
  parts: { family: FamilyId; read: (cs: CSSStyleDeclaration) => string }[];
}
const LIMIT = 1500;

/** What is on the page to measure: visible text, coloured things, boxes. */
function survey(doc: Document): Seen[] {
  const win = doc.defaultView!;
  const root = win.getComputedStyle(doc.documentElement);
  const norm = (v: string) => v.replace(/["']/g, '').replace(/\s*,\s*/g, ',').trim();
  const display = norm(root.getPropertyValue('--font-display'));
  const mono = norm(root.getPropertyValue('--font-mono'));
  const out: Seen[] = [];
  for (const el of Array.from(doc.body.querySelectorAll<HTMLElement>('*'))) {
    if (out.length >= LIMIT) break;
    if (el.closest('[id^="sr-studio"]') || el instanceof (win as unknown as typeof globalThis).SVGElement) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const cs = win.getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.opacity === '0') continue;
    const parts: Seen['parts'] = [];
    if (hasOwnText(el)) {
      const face = norm(cs.fontFamily);
      const heading = /^H[1-6]$/.test(el.tagName) || (face === display && parseFloat(cs.fontSize) >= 18);
      if (heading) parts.push({ family: 'titles', read: (c) => c.fontSize });
      else if (face === mono || cs.textTransform === 'uppercase') parts.push({ family: 'labels', read: (c) => c.fontSize });
      else parts.push({ family: 'text', read: (c) => c.fontSize }, { family: 'reading', read: (c) => (c.lineHeight === 'normal' ? 'normal' : (parseFloat(c.lineHeight) / parseFloat(c.fontSize)).toFixed(3)) });
      parts.push({ family: 'colour', read: (c) => c.color });
    }
    const clear = cs.backgroundColor === 'rgba(0, 0, 0, 0)';
    if (!clear) parts.push({ family: 'colour', read: (c) => c.backgroundColor });
    const lined = parseFloat(cs.borderTopWidth) > 0 && parseFloat(cs.borderLeftWidth) > 0;
    // A box you can see the corners of; a circle, a pill and a full-width band have none to round.
    const round = cs.borderTopLeftRadius.endsWith('%') || parseFloat(cs.borderTopLeftRadius) >= 50;
    if ((lined || !clear) && !round && r.width > 24 && r.height > 18 && r.width < win.innerWidth * 0.97) parts.push({ family: 'corners', read: (c) => c.borderTopLeftRadius });
    const gaps = /grid|flex/.test(cs.display) && el.childElementCount > 1 && (parseFloat(cs.columnGap) >= 8 || parseFloat(cs.rowGap) >= 8);
    const roomy = parseFloat(cs.paddingTop) >= 8 || parseFloat(cs.paddingLeft) >= 12;
    if (gaps || roomy) parts.push({ family: 'space', read: (c) => `${c.columnGap} ${c.rowGap} ${c.paddingTop} ${c.paddingLeft} ${c.paddingBottom}` });
    if (parts.length) out.push({ el, parts });
  }
  return out;
}

/** Long enough for a click or a key to get in between two pushes. */
const pause = () => new Promise<void>((r) => setTimeout(r, 24));

/** Score the page. `still()` false stops it: the page changed under it. */
export async function measurePage(doc: Document, still: () => boolean = () => true): Promise<Measured | null> {
  const win = doc.defaultView;
  if (!win || !doc.body) return null;
  const seen = survey(doc);
  const sheet = doc.createElement('style');
  sheet.id = 'sr-studio-probe';
  const counts = Object.fromEntries(FAMILIES.map((f) => [f.id, [0, 0]])) as Counts;
  const missed = Object.fromEntries(FAMILIES.map((f) => [f.id, [] as Element[]])) as unknown as Measured['missed'];
  for (const f of FAMILIES) {
    if (!still()) return null;
    const mine = seen.flatMap((s) => s.parts.filter((p) => p.family === f.id).map((p) => ({ el: s.el, read: p.read })));
    if (!mine.length) continue;
    const [x, y] = [win.scrollX, win.scrollY];
    doc.head.appendChild(sheet);
    sheet.textContent = STILL;
    const before = mine.map((m) => m.read(win.getComputedStyle(m.el)));
    sheet.textContent = STILL + studioCss(PUSH[f.id], '', '');
    const after = mine.map((m) => m.read(win.getComputedStyle(m.el)));
    sheet.textContent = STILL;
    void doc.body.offsetHeight;
    sheet.remove();
    win.scrollTo(x, y);
    mine.forEach((m, i) => {
      counts[f.id][1]++;
      if (before[i] !== after[i]) counts[f.id][0]++;
      else if (!missed[f.id].includes(m.el)) missed[f.id].push(m.el);
    });
    await pause();
  }
  return { counts, total: totalOf(counts), missed };
}

// ——— which settings do anything here ————————————————————————————————————————

/** The settings worth trying one by one. Colours, faces and the page-wide finish reach everything. */
const TRIED = SETTINGS.filter((s) => s.section === 'shape' || s.section === 'space' || (s.section === 'type' && !s.id.startsWith('face.')));

/** A value far from the stock. */
function extremes(s: Setting): (number | string)[] {
  if (s.kind === 'range') return s.stock === s.min ? [s.max] : s.stock === s.max ? [s.min] : [s.min, s.max];
  if (s.kind === 'choice') return s.options.filter((o) => o.value !== s.stock).map((o) => o.value);
  return [];
}

const READ = ['fontSize', 'fontWeight', 'letterSpacing', 'lineHeight', 'textTransform', 'textDecorationLine', 'borderTopLeftRadius', 'borderTopWidth', 'borderLeftWidth', 'borderTopColor', 'boxShadow', 'backgroundColor', 'paddingTop', 'paddingLeft', 'outlineWidth'] as const;
const box = (e: Element) => {
  const r = e.getBoundingClientRect();
  return `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}`;
};

/**
 * The ids of a section's settings that change something on this page. A grid setting
 * counts only when a box moves: a gap beside one child changes a value and
 * nothing on screen.
 */
export async function measureSettings(doc: Document, still: () => boolean, section: SectionId): Promise<Set<string> | null> {
  const win = doc.defaultView;
  if (!win || !doc.body) return null;
  const moves = new Set<string>(['focusRing', 'shadow']);
  const all = Array.from(doc.body.querySelectorAll<HTMLElement>('*')).filter((e) => e.getClientRects().length && !e.closest('[id^="sr-studio"], svg'));
  const grids = all.filter((e) => /grid|flex/.test(win.getComputedStyle(e).display));
  // Enough to know: every so-many-th element of a long page.
  const step = Math.max(1, Math.ceil(all.length / 500));
  const some = all.filter((_, i) => i % step === 0);
  const sheet = doc.createElement('style');
  sheet.id = 'sr-studio-probe';
  for (const s of TRIED.filter((x) => x.section === section)) {
    if (!still()) return null;
    const isGrid = s.id.startsWith('--');
    const print = isGrid
      ? () => grids.map((e) => [box(e), ...Array.from(e.children, box)].join(' '))
      : () => some.map((e) => { const cs = win.getComputedStyle(e); return READ.map((p) => cs[p]).join('|'); });
    const [x, y] = [win.scrollX, win.scrollY];
    doc.head.appendChild(sheet);
    sheet.textContent = STILL;
    const base = print();
    for (const v of extremes(s)) {
      const l = emptyLayer();
      s.write(l, v);
      sheet.textContent = STILL + studioCss(pushed(l), '', '').replace(/;\n/g, isGrid ? ' !important;\n' : ';\n');
      if (print().some((p, i) => p !== base[i])) {
        moves.add(s.id);
        break;
      }
    }
    sheet.textContent = STILL;
    void doc.body.offsetHeight;
    sheet.remove();
    win.scrollTo(x, y);
    await pause();
  }
  return moves;
}

// ——— does this setting move this element? —————————————————————————————————

const known = new WeakMap<Element, Map<string, boolean>>();

/**
 * Whether a setting really changes one of these properties on an element. A
 * rule can name a token and still not follow it: `clamp(36px, 5vw, var(--big))`
 * sits on the 5vw at most widths. So it is tried, and remembered.
 */
export function movesElement(el: Element, s: Setting, props: readonly string[]): boolean {
  const doc = el.ownerDocument;
  const win = doc.defaultView;
  if (!win) return true;
  const key = `${s.id}|${props.join()}|${win.innerWidth}`;
  const had = known.get(el) ?? new Map<string, boolean>();
  known.set(el, had);
  const before = had.get(key);
  if (before !== undefined) return before;
  const sheet = doc.createElement('style');
  sheet.id = 'sr-studio-probe';
  sheet.textContent = STILL;
  doc.head.appendChild(sheet);
  const cs = win.getComputedStyle(el);
  const read = () => props.map((p) => cs.getPropertyValue(p)).join('|');
  const base = read();
  const tries = s.kind === 'colour' ? [ODD.ground, ODD.ink] : s.id.startsWith('face.') ? extremes(s).slice(0, 2) : extremes(s);
  const moved = tries.some((v) => {
    const l = emptyLayer();
    s.write(l, v);
    sheet.textContent = STILL + studioCss(pushed(l), '', '').replace(/;\n/g, ' !important;\n');
    return read() !== base;
  });
  sheet.textContent = STILL;
  void doc.body.offsetHeight;
  sheet.remove();
  had.set(key, moved);
  return moved;
}
