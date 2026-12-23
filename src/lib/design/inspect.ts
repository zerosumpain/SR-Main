/**
 * Which rule sets a value on an element, and which studio setting moves it.
 *
 * The preview is this site's own page, so its stylesheets can be read. For a
 * property of an element this finds the declaration that wins the cascade
 * (importance, layer, specificity, order), follows any token in it back
 * through its own declaration, and stops at the first token a setting writes.
 * A value with no such token was typed on the page, and the studio cannot
 * move it, unless a knob writes a whole rule for that element ($lib/design/
 * knobs `rules`): those are tried too.
 *
 * Studio only. Reads the page, never changes it.
 */
import { KNOBS, knobCss, type KnobDef } from './knobs';
import { settingById, settingForToken, type Setting } from './settings';
import type { Ground } from './themes';

interface Rule {
  /** One selector of the rule's list, with its weight. */
  selector: string;
  weight: number;
  style: CSSStyleDeclaration;
  /** Later layers win; no layer beats them all. */
  layer: number;
  order: number;
  /** The component file, where the dev server says so. */
  file?: string;
}
export interface RuleIndex {
  rules: Rule[];
  sheets: number;
}

/** What the studio itself puts in the page: never the source of a value. */
const OURS = /^sr-studio/;
const NO_LAYER = Number.MAX_SAFE_INTEGER;

// ——— selectors ———————————————————————————————————————————————————————————

/** Split at the top level: not inside brackets or quotes. */
export function splitTop(s: string, at = ','): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = '';
  let cur = '';
  for (const c of s) {
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === at && depth === 0) {
      out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** A selector's specificity as one number: ids, then classes, then types. */
export function specificity(selector: string): number {
  let ids = 0;
  let classes = 0;
  let types = 0;
  let i = 0;
  const s = selector;
  const name = /^(?:[\w-]|[^\x00-\x7f]|\\.)+/;
  const inBrackets = (open: string, close: string): string => {
    let depth = 0;
    const start = i;
    for (; i < s.length; i++) {
      if (s[i] === '\\') i++;
      else if (s[i] === open) depth++;
      else if (s[i] === close && --depth === 0) {
        i++;
        break;
      }
    }
    return s.slice(start + 1, i - 1);
  };
  const skipName = () => {
    const m = s.slice(i).match(name);
    if (m) i += m[0].length;
    return m?.[0] ?? '';
  };
  while (i < s.length) {
    const c = s[i];
    if (c === '#') { i++; skipName(); ids++; }
    else if (c === '.') { i++; skipName(); classes++; }
    else if (c === '[') { inBrackets('[', ']'); classes++; }
    else if (c === ':') {
      i++;
      if (s[i] === ':') { i++; skipName(); if (s[i] === '(') inBrackets('(', ')'); types++; continue; }
      const pseudo = skipName().toLowerCase();
      if (s[i] !== '(') { if (/^(before|after|first-line|first-letter)$/.test(pseudo)) types++; else classes++; continue; }
      const inner = inBrackets('(', ')');
      if (pseudo === 'where') continue;
      if (/^(is|not|has|matches|-webkit-any)$/.test(pseudo)) {
        const best = Math.max(0, ...splitTop(inner).map(specificity));
        ids += Math.floor(best / 1e6);
        classes += Math.floor((best % 1e6) / 1e3);
        types += best % 1e3;
      } else classes++;
    } else if (name.test(s.slice(i))) { skipName(); types++; }
    else i++;
  }
  return ids * 1e6 + classes * 1e3 + types;
}

// ——— reading the page's rules —————————————————————————————————————————————

/** Every style rule in force at this width, in order. */
export function indexRules(doc: Document): RuleIndex {
  const win = doc.defaultView!;
  const rules: Rule[] = [];
  const layers: string[] = [];
  const layerAt = (n: string) => {
    if (!layers.includes(n)) layers.push(n);
    return layers.indexOf(n);
  };
  let order = 0;
  const walk = (list: CSSRuleList, layer: number, prefix: string, parent: string | null, file?: string) => {
    for (const r of Array.from(list)) {
      const kind = r.constructor.name;
      if (kind === 'CSSStyleRule') {
        const sr = r as CSSStyleRule;
        const whole = parent ? sr.selectorText.replace(/&/g, `:is(${parent})`) : sr.selectorText;
        if (sr.style.length) for (const selector of splitTop(whole)) rules.push({ selector, weight: specificity(selector), style: sr.style, layer, order: order++, file });
        if (sr.cssRules?.length) walk(sr.cssRules, layer, prefix, whole, file);
      } else if (kind === 'CSSMediaRule') {
        if (win.matchMedia((r as CSSMediaRule).conditionText).matches) walk((r as CSSMediaRule).cssRules, layer, prefix, parent, file);
      } else if (kind === 'CSSLayerStatementRule') {
        for (const n of (r as CSSLayerStatementRule).nameList) layerAt(prefix + n);
      } else if (kind === 'CSSLayerBlockRule') {
        const n = prefix + ((r as CSSLayerBlockRule).name || `(anonymous ${order})`);
        walk((r as CSSLayerBlockRule).cssRules, layerAt(n), `${n}.`, parent, file);
      } else if (kind === 'CSSSupportsRule' || kind === 'CSSContainerRule') walk((r as CSSGroupingRule).cssRules, layer, prefix, parent, file);
    }
  };
  for (const sheet of Array.from(doc.styleSheets)) {
    const owner = sheet.ownerNode as Element | null;
    if (owner?.id && OURS.test(owner.id)) continue;
    const file = owner?.getAttribute?.('data-vite-dev-id')?.replace(/^.*?\/(src\/[^?]+).*$/, '$1');
    try {
      walk(sheet.cssRules, NO_LAYER, '', null, file);
    } catch {
      // Another origin's sheet (the fonts): it only declares faces.
    }
  }
  return { rules, sheets: doc.styleSheets.length };
}

/** The declarations that can set a property: itself, then the shorthands over it. */
const WRITTEN_AS: Record<string, string[]> = {
  'font-family': ['font-family', 'font'],
  'font-size': ['font-size', 'font'],
  'font-weight': ['font-weight', 'font'],
  'line-height': ['line-height', 'font'],
  'background-color': ['background-color', 'background'],
  'border-top-color': ['border-top-color', 'border-color', 'border-block-start-color', 'border-block-color', 'border-top', 'border-block', 'border-block-start', 'border'],
  'border-top-width': ['border-top-width', 'border-width', 'border-block-start-width', 'border-block-width', 'border-top', 'border-block', 'border-block-start', 'border'],
  'border-bottom-color': ['border-bottom-color', 'border-color', 'border-block-end-color', 'border-block-color', 'border-bottom', 'border-block', 'border-block-end', 'border'],
  'border-bottom-width': ['border-bottom-width', 'border-width', 'border-block-end-width', 'border-block-width', 'border-bottom', 'border-block', 'border-block-end', 'border'],
  'border-left-color': ['border-left-color', 'border-color', 'border-inline-start-color', 'border-left', 'border-inline', 'border-inline-start', 'border'],
  'border-left-width': ['border-left-width', 'border-width', 'border-inline-start-width', 'border-left', 'border-inline', 'border-inline-start', 'border'],
  'border-top-left-radius': ['border-top-left-radius', 'border-radius', 'border-start-start-radius'],
  'padding-top': ['padding-top', 'padding-block-start', 'padding-block', 'padding'],
  'padding-left': ['padding-left', 'padding-inline-start', 'padding-inline', 'padding'],
  'column-gap': ['column-gap', 'gap', 'grid-gap'],
  'row-gap': ['row-gap', 'gap', 'grid-gap'],
};
const INHERITS = /^(--.*|color|font-.*|line-height|letter-spacing|text-transform)$/;

interface Found {
  value: string;
  selector: string;
  file?: string;
}
/** The value a declaration block gives a property, as written. */
function writtenIn(style: CSSStyleDeclaration, prop: string): { value: string; important: boolean; as: string } | null {
  for (const as of WRITTEN_AS[prop] ?? [prop]) {
    const value = style.getPropertyValue(as).trim();
    if (value) return { value, important: style.getPropertyPriority(as) === 'important', as };
  }
  return null;
}

/** The declaration in force for a property on this element itself, or null if none sets it. */
export function winning(index: RuleIndex, el: Element, prop: string): Found | null {
  let best: (Found & { rank: [number, number, number, number] }) | null = null;
  const beats = (a: number[], b: number[]) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
    return true;
  };
  for (const r of index.rules) {
    const w = writtenIn(r.style, prop);
    if (!w) continue;
    let hit = false;
    try {
      hit = !/::|:(?:before|after)\b/.test(r.selector) && el.matches(r.selector);
    } catch {
      /* a selector this browser does not know */
    }
    if (!hit) continue;
    // An important rule in an earlier layer wins over a later one.
    const rank: [number, number, number, number] = [w.important ? 1 : 0, w.important ? -r.layer : r.layer, r.weight, r.order];
    if (!best || beats(rank, best.rank)) best = { value: w.value, selector: r.selector, file: r.file, rank };
  }
  const inline = (el as HTMLElement).style ? writtenIn((el as HTMLElement).style, prop) : null;
  if (inline && (inline.important || !best || best.rank[0] === 0)) return { value: inline.value, selector: 'style=""' };
  return best;
}

/** The same, looking up through the ancestors for a property that is inherited. */
export function winningUp(index: RuleIndex, el: Element, prop: string): Found | null {
  for (let e: Element | null = el; e; e = e.parentElement) {
    const f = winning(index, e, prop);
    if (f && !/^(inherit|unset)$/.test(f.value)) return f;
    if (!INHERITS.test(prop) && f?.value !== 'inherit') return f;
  }
  return null;
}

export const tokensIn = (value: string): string[] => [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]);

/** The settings behind a written value: its tokens, and the tokens those are made of. */
function settingsBehind(index: RuleIndex, el: Element, value: string, ground: Ground, depth = 0, seen = new Set<string>()): { setting: Setting; token: string }[] {
  const out: { setting: Setting; token: string }[] = [];
  for (const token of tokensIn(value)) {
    if (seen.has(token)) continue;
    seen.add(token);
    const setting = settingForToken(token, ground);
    if (setting) out.push({ setting, token });
    if (depth >= 4) continue;
    const def = winningUp(index, el, token);
    if (def) out.push(...settingsBehind(index, el, def.value, ground, depth + 1, seen).map((x) => ({ setting: x.setting, token })));
  }
  return out;
}

// ——— knobs that write whole rules —————————————————————————————————————————

interface KnobRule {
  id: string;
  selector: string;
  style: CSSStyleDeclaration;
}
let knobRules: KnobRule[] | null = null;
function rulesOfKnobs(): KnobRule[] {
  if (knobRules) return knobRules;
  const out: KnobRule[] = [];
  for (const k of KNOBS as readonly KnobDef[]) {
    // "Movement off" stops everything: true of every element, and no help.
    if (k.id === 'motion' || k.id === 'focusRing') continue;
    const tries = k.kind === 'number' ? [k.min, k.max] : k.options;
    for (const v of tries) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(knobCss({ [k.id]: v }).rules.join('\n'));
      for (const r of Array.from(sheet.cssRules))
        if (r instanceof CSSStyleRule) for (const selector of splitTop(r.selectorText)) out.push({ id: k.id, selector, style: r.style });
    }
  }
  return (knobRules = out);
}
function knobsFor(el: Element, prop: string): Setting[] {
  const ids = new Set<string>();
  for (const r of rulesOfKnobs()) {
    if (ids.has(r.id) || !writtenIn(r.style, prop)) continue;
    try {
      if (el.matches(r.selector)) ids.add(r.id);
    } catch {
      /* not a selector this browser knows */
    }
  }
  return [...ids].map((id) => settingById(id)!).filter(Boolean);
}

// ——— the answer ———————————————————————————————————————————————————————————

export interface Explained {
  prop: string;
  label: string;
  /** The value on screen, as a person would say it. */
  now: string;
  /** A colour to draw beside it. */
  swatch?: string;
  /** What moves it, most direct first; empty when it was typed on the page. */
  settings: Setting[];
  /** The declaration as written, and where. */
  written: string | null;
  selector: string | null;
  file?: string;
  /** What to write instead, when it was typed. */
  suggest?: string;
}

/** Is this element on a dark ground? */
export function groundOf(el: Element): Ground {
  return el.closest(".sr-dark, .jkai-night, html[data-sr-theme='dark'], html[data-reading-theme='night'], html[data-jkai-theme='night']") ? 'night' : 'day';
}

/** `rgb(224, 123, 42)` as `#e07b2a`; a see-through colour keeps its strength. */
export function sayColour(v: string): string {
  const m = v.match(/^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/);
  if (!m) return v.startsWith('color(') || v.startsWith('oklab(') ? 'A mixed colour' : v;
  const hex = `#${[m[1], m[2], m[3]].map((x) => Math.round(Number(x)).toString(16).padStart(2, '0')).join('')}`;
  return m[4] !== undefined && Number(m[4]) < 1 ? `${hex} at ${Math.round(Number(m[4]) * 100)}%` : hex;
}
const isClear = (v: string) => v === 'transparent' || /,\s*0\)$/.test(v) || / \/ 0\)$/.test(v);
const px = (v: string) => (/^[\d.]+px$/.test(v) ? `${Math.round(parseFloat(v) * 10) / 10} px` : v);
const face = (v: string) => v.split(',')[0].replace(/['"]/g, '').trim();

/** Does this element have words of its own, not just its children's? */
export const hasOwnText = (el: Element) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && !!n.textContent?.trim());

/** Everything the inspector says about one element. */
export function explainElement(index: RuleIndex, el: Element): Explained[] {
  const cs = el.ownerDocument.defaultView!.getComputedStyle(el);
  const ground = groundOf(el);
  const out: Explained[] = [];
  const row = (prop: string, label: string, now: string, extra: Partial<Explained> = {}) => {
    const f = INHERITS.test(prop) ? winningUp(index, el, prop) : winning(index, el, prop);
    const found = f ? settingsBehind(index, el, f.value, ground).map((x) => x.setting) : [];
    // A border says its width, its style and its colour in one breath.
    const about = found.filter((s) => relevant(prop, s));
    const settings = [...new Set([...(prop === 'background-color' && el.matches('[data-opener]') ? [settingById('ground')!] : []), ...about, ...knobsFor(el, prop)])];
    out.push({ prop, label, now, settings, written: f?.value ?? null, selector: f?.selector ?? null, file: f?.file, ...extra });
  };
  const words = hasOwnText(el) || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName);
  if (words) {
    const display = cs.fontFamily === cs.getPropertyValue('--font-display').trim() || /^H[1-4]$/.test(el.tagName);
    row('color', 'Colour', sayColour(cs.color), { swatch: cs.color });
    row('font-size', 'Size', px(cs.fontSize), { suggest: nearestSize(cs, display) });
    row('font-family', 'Face', face(cs.fontFamily));
    row('font-weight', 'Weight', cs.fontWeight, { suggest: display ? 'var(--font-display-weight)' : 'var(--font-body-weight)' });
    row('line-height', 'Line spacing', cs.lineHeight === 'normal' ? 'Normal' : `${Math.round((parseFloat(cs.lineHeight) / parseFloat(cs.fontSize)) * 100) / 100}`, { suggest: display ? undefined : 'var(--lh-body)' });
    row('letter-spacing', 'Letter spacing', cs.letterSpacing === 'normal' ? 'Normal' : px(cs.letterSpacing), { suggest: display ? 'var(--tracking-display)' : 'var(--tracking-body)' });
    if (cs.textTransform !== 'none' || /^H[1-4]$/.test(el.tagName)) row('text-transform', 'Capitals', cs.textTransform === 'uppercase' ? 'All capitals' : 'As written', { suggest: display ? 'var(--case-title)' : 'var(--case-label)' });
  }
  if (!isClear(cs.backgroundColor)) row('background-color', 'Fill', sayColour(cs.backgroundColor), { swatch: cs.backgroundColor });
  const side = (['top', 'bottom', 'left'] as const).find((s) => parseFloat(cs.getPropertyValue(`border-${s}-width`)) > 0 && cs.getPropertyValue(`border-${s}-style`) !== 'none');
  if (side) {
    const c = cs.getPropertyValue(`border-${side}-color`);
    row(`border-${side}-width`, 'Line', px(cs.getPropertyValue(`border-${side}-width`)), { suggest: 'var(--border-w)' });
    if (!isClear(c)) row(`border-${side}-color`, 'Line colour', sayColour(c), { swatch: c });
  }
  const box = side || !isClear(cs.backgroundColor) || /^(IMG|VIDEO|INPUT|BUTTON|SELECT|TEXTAREA)$/.test(el.tagName);
  if (box) {
    const button = el.matches('button, .btn, .cta, .chip, [role="button"]');
    const field = el.matches('input, select, textarea');
    row('border-top-left-radius', 'Corners', parseFloat(cs.borderTopLeftRadius) === 0 ? 'Square' : px(cs.borderTopLeftRadius), { suggest: `var(--radius-${button ? 'control' : field ? 'field' : 'card'})` });
  }
  if (cs.boxShadow !== 'none') row('box-shadow', 'Shadow', 'Yes', { suggest: 'var(--card-shadow, none)' });
  if (parseFloat(cs.paddingTop) || parseFloat(cs.paddingLeft)) {
    const main = parseFloat(cs.paddingTop) >= parseFloat(cs.paddingLeft) || !parseFloat(cs.paddingLeft) ? 'padding-top' : 'padding-left';
    row(main, 'Room inside', `${px(cs.paddingTop)} by ${px(cs.paddingLeft)}`, { suggest: `calc(${px(cs.getPropertyValue(main)).replace(' ', '')} * var(--density))` });
  }
  if (/grid|flex/.test(cs.display) && el.childElementCount > 1 && parseFloat(cs.columnGap || cs.rowGap)) row('column-gap', 'Gap', px(cs.columnGap), { suggest: 'var(--tile-gap)' });
  if (cs.display.includes('grid') && cs.gridTemplateColumns.split(' ').length > 1) {
    const cols = cs.gridTemplateColumns.split(' ');
    row('grid-template-columns', 'Columns', `${cols.length} across`);
  }
  return out;
}

/** Keep the settings that are about this property: a border's colour is not moved by its width. */
function relevant(prop: string, s: Setting): boolean {
  if (/-width$/.test(prop)) return s.kind !== 'colour';
  if (/color$/.test(prop) || prop === 'color') return s.kind === 'colour' || ['lineStrength', 'cardStyle', 'mainButton', 'otherButtons', 'tints', 'cardEdge'].includes(s.id);
  return s.kind !== 'colour';
}

/** The size token nearest to what is on screen, for a typed size. */
function nearestSize(cs: CSSStyleDeclaration, display: boolean): string {
  const at = parseFloat(cs.fontSize);
  const names = display ? ['--fs-title-hero', '--fs-title-section', '--fs-figure', '--fs-display-xs', '--fs-display-sm'] : ['--fs-body-lg', '--fs-body', '--fs-body-sm', '--fs-label', '--fs-label-xs'];
  const rem = 16;
  const size = (v: string): number => {
    const m = v.match(/([\d.]+)(rem|px)/g) ?? [];
    // A fluid size: the middle of what it may be.
    const all = m.map((x) => parseFloat(x) * (x.endsWith('rem') ? rem : 1));
    return all.length ? all.reduce((a, b) => a + b, 0) / all.length : Infinity;
  };
  return `var(${names.map((n) => ({ n, d: Math.abs(size(cs.getPropertyValue(n)) - at) })).sort((a, b) => a.d - b.d)[0].n})`;
}

// ——— names ————————————————————————————————————————————————————————————————

/** What a person would call this element. */
export function nameOf(el: Element): string {
  const t = el.tagName;
  const has = (s: string) => el.matches(s);
  if (t === 'HTML' || t === 'BODY') return 'Page';
  if (t === 'H1') return 'Page title';
  if (/^H[2-6]$/.test(t) && el.closest('.poster')) return 'Poster title';
  if (/^H[2-6]$/.test(t)) return 'Heading';
  if (has('.cta')) return 'Main button';
  if (t === 'BUTTON' || has('.btn, .chip, [role="button"]')) return 'Button';
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(t)) return 'Box to type in';
  if (t === 'A') return el.children.length && !hasOwnText(el) ? 'Linked block' : 'Link';
  if (/^(IMG|PICTURE|VIDEO)$/.test(t)) return 'Picture';
  if (t === 'svg' || t === 'CANVAS') return 'Drawing';
  if (has('.site-nav-bar')) return 'Site bar';
  if (has('[data-opener], [class*="title-band"]')) return 'Page opener';
  if (has('.poster')) return 'Poster';
  if (has('[class*="cover"], .band.ink')) return 'Page opener';
  if (has('[data-ground]')) return 'Coloured block';
  if (has('.card, article, .tile, .nm-sec, .stat-card, .panel')) return 'Card';
  if (has('[class*="kicker"], .sr-label-tight')) return 'Small label';
  if (t === 'TABLE') return 'Table';
  if (/^T[DH]$/.test(t)) return 'Table cell';
  if (t === 'TR') return 'Table row';
  if (t === 'NAV') return 'Menu';
  if (t === 'HEADER') return 'Header';
  if (t === 'FOOTER') return 'Footer';
  if (/^(UL|OL|DL)$/.test(t)) return 'List';
  if (t === 'LI') return 'List item';
  if (t === 'P' || t === 'BLOCKQUOTE') return 'Paragraph';
  if (has('.sr-grid, .grid')) return 'Grid';
  if (t === 'SECTION' || has('.band')) return 'Section';
  if (t === 'MAIN') return 'Main part';
  if (t === 'ASIDE') return 'Side part';
  if (/^(LABEL|LEGEND)$/.test(t)) return 'Label';
  if (hasOwnText(el)) return /^(CODE|PRE|KBD)$/.test(t) ? 'Code' : 'Text';
  return 'Box';
}

/** From the page down to the element, leaving out the boxes that say nothing. */
export function pathTo(el: Element): Element[] {
  const all: Element[] = [];
  for (let e: Element | null = el; e && e.tagName !== 'BODY' && e.tagName !== 'HTML'; e = e.parentElement) all.unshift(e);
  return all.filter((e) => e === el || nameOf(e) !== 'Box').slice(-5);
}

/** What was clicked, as something worth inspecting: a drawing's lines are the drawing, and a headline's own spans the headline. */
export function subject(target: Element): Element {
  return target.closest('svg') ?? target.closest('h1, h2, h3, h4, h5, h6') ?? target;
}

/** A note for a coding session: which declaration to change, and to what. */
export function fixNote(x: Explained, page: string): string {
  const prop = x.written && WRITTEN_AS[x.prop]?.length ? x.prop.replace('border-top-left-radius', 'border-radius') : x.prop;
  return [
    `On ${page}, the design studio cannot move this value because the page types it.`,
    x.file ? `File: ${x.file}` : '',
    `Rule: ${x.selector ?? '(browser default)'} { ${prop}: ${x.written ?? x.now} }`,
    x.suggest ? `Use instead: ${prop}: ${x.suggest}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
