/**
 * What the studio draws into a page in its preview: the design, the outlines,
 * and the ground (dark or light). Everything it adds has an id that starts
 * with `sr-studio`, so the inspector and the check know it from the page.
 */
import { fontsHref, layoutScopeDecls, layoutTokensCss, studioCss } from '$lib/design/css';
import { openerGround } from '$lib/design/grounds';
import { nameOf } from '$lib/design/inspect';
import { resolveLayer, type GridToken, type StudioSettings } from '$lib/design/model';
import { LAYOUTS, type LayoutName } from '$lib/layout/layouts';
import { STUDIO_DRAWN, type Ground } from '$lib/now/palette';

// ——— the design ———————————————————————————————————————————————————————————

export interface Drawing {
  design: StudioSettings;
  /** What the page came with: its own <style>, and its layout's tokens inline. */
  worn: StudioSettings;
  routeId: string;
  path: string;
  /** A rule to add after the design (a token nudged to find what follows it). */
  extra?: string;
}

/** Layout tokens the page came with that this design does not set: put back to what they would be. */
function undoLayoutTokens(worn: StudioSettings, design: StudioSettings): string {
  const rules: string[] = [];
  for (const [layout, tokens] of Object.entries(worn.layoutTokens) as [LayoutName, Partial<Record<GridToken, string>>][]) {
    const gone = Object.keys(tokens).filter((t) => !design.layoutTokens[layout]?.[t as GridToken]);
    if (!gone.length) continue;
    const own = LAYOUTS[layout]?.tokens as Record<string, string> | undefined;
    const decls = gone.map((t) => `${t}: ${own?.[t] ?? 'inherit'} !important`);
    if (gone.includes('--layout-card-min') && !own?.['--layout-tile-min']) decls.push('--layout-tile-min: inherit !important');
    rules.push(`.sr-layout[data-layout='${layout}'] { ${decls.join('; ')}; }`);
  }
  return rules.join('\n');
}

const FURNITURE = `
[data-studio-hl] { outline: 3px dashed var(--accent) !important; outline-offset: 2px !important; }
[data-studio-miss] { outline: 2px solid #ff2d8a !important; outline-offset: 1px !important; }
.sr-studio-trial { display: none !important; }`;

/** Put a design on the page in place of the one it came with. */
export function drawDesign(d: Document, { design, worn, routeId, path, extra = '' }: Drawing): void {
  const own = d.getElementById('sr-studio') as HTMLStyleElement | null;
  if (own?.sheet) own.sheet.disabled = true;
  let el = d.getElementById('sr-studio-draft');
  if (!el) {
    el = d.createElement('style');
    el.id = 'sr-studio-draft';
    d.head.appendChild(el);
  }
  el.textContent = [undoLayoutTokens(worn, design), studioCss(design, routeId, path), layoutTokensCss(design), extra, FURNITURE].join('\n');
  // The faces it needs (the page's own came with it).
  const href = fontsHref(resolveLayer(design, routeId, path));
  let link = d.getElementById('sr-studio-draft-fonts') as HTMLLinkElement | null;
  if (!href) return link?.remove();
  if (!link) {
    link = d.createElement('link');
    link.id = 'sr-studio-draft-fonts';
    link.rel = 'stylesheet';
    d.head.appendChild(link);
  }
  if (link.getAttribute('href') !== href) link.href = href;
}

/**
 * The colour the page opens in, which the page reads from its data and not
 * from a stylesheet (CoverBand, TitleBand: `data-opener` is the page's own
 * colour, empty when it goes by its section).
 */
export function drawOpeners(d: Document, design: StudioSettings, routeId: string, path: string): void {
  for (const el of d.querySelectorAll<HTMLElement>('[data-opener]')) {
    const asked = (el.dataset.opener || undefined) as Ground | 'none' | undefined;
    const on = openerGround(asked === 'none' ? null : asked, path, design, routeId);
    if (on) el.dataset.ground = on;
    else delete el.dataset.ground;
  }
}
/** Tell the page its colours have changed: a canvas keeps the ones it read ($lib/now/palette). */
export const sayDrawn = (d: Document): void => void requestAnimationFrame(() => d.dispatchEvent(new Event(STUDIO_DRAWN)));

/** A token set on one layout's pages, or on every page. */
export function tokenRule(name: string, value: string, layout: LayoutName | null): string {
  return layout
    ? `.sr-layout[data-layout='${layout}'] { ${layoutScopeDecls(layout, { [name]: value }).map((x) => `${x} !important`).join('; ')}; }`
    : `:root:root { ${name}: ${value} !important; }`;
}

/** Outline what a spacing setting changes: by its selector, or by what computes to the nudged value. */
export function markSpacing(d: Document, c: { name: string; outline?: string; probe?: 'tile' | 'track' } | null, nudged: string): void {
  for (const e of d.querySelectorAll('[data-studio-hl]')) e.removeAttribute('data-studio-hl');
  const win = d.defaultView;
  if (!c || !win) return;
  if (c.outline) {
    for (const e of d.querySelectorAll(c.outline)) e.setAttribute('data-studio-hl', '');
  } else {
    for (const e of d.querySelectorAll<HTMLElement>('body *')) {
      const cs = win.getComputedStyle(e);
      if (cs.display !== 'grid') continue;
      if (c.probe === 'track') {
        if (cs.gridTemplateColumns.split(' ').includes(nudged)) e.setAttribute('data-studio-hl', '');
        continue;
      }
      const own = cs.getPropertyValue('--layout-tile-min').trim();
      const tiles = e.matches(".sr-grid[data-kind='tiles'], .grid") || own !== win.getComputedStyle(e.parentElement ?? e).getPropertyValue('--layout-tile-min').trim();
      if ((own === nudged && tiles) || (c.name === '--layout-picture-min' && e.matches(".sr-grid[data-kind='media']"))) e.setAttribute('data-studio-hl', '');
    }
  }
  reveal(d, [...d.querySelectorAll('[data-studio-hl]')]);
}

export function markMissed(d: Document, els: Element[]): void {
  for (const e of d.querySelectorAll('[data-studio-miss]')) e.removeAttribute('data-studio-miss');
  const mine = els.filter((e) => e.ownerDocument === d && e.isConnected);
  for (const e of mine) e.setAttribute('data-studio-miss', '');
  reveal(d, mine);
}

/** If none of these is on screen, bring the first into view. */
export function reveal(d: Document, els: Element[]): void {
  const h = d.defaultView?.innerHeight ?? 0;
  const seen = els.some((e) => {
    const r = e.getBoundingClientRect();
    return r.bottom > 0 && r.top < h;
  });
  if (els.length && !seen) els[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ——— dark or light ————————————————————————————————————————————————————————
//
// A page is dark by an attribute on <html> (the site's night theme, or the
// reading or jkai one) and by a class its shell was rendered with. What was
// there first is kept, so it can be put back. A new page in the frame is a new
// document and starts with nothing kept.

const ATTRS = ['data-sr-theme', 'data-reading-theme', 'data-jkai-theme'] as const;
/** Shells that wear their theme as a class. The television page is always dark, so it is not one. */
const SHELLS: [string, string][] = [
  ['.sr-page, .desk, .er', 'sr-dark'],
  ['.jkai-root', 'jkai-night'],
];
const was = new WeakMap<Document, { attrs: Record<string, string | null>; classes: Map<Element, [string, boolean]> }>();

export function drawGround(d: Document, ground: 'page' | 'night' | 'day'): void {
  const html = d.documentElement;
  const kept = was.get(d);
  if (ground === 'page') {
    if (!kept) return;
    for (const [a, v] of Object.entries(kept.attrs)) {
      if (v === null) html.removeAttribute(a);
      else html.setAttribute(a, v);
    }
    for (const [el, [c, on]] of kept.classes) el.classList.toggle(c, on);
    was.delete(d);
    return;
  }
  const now = kept ?? { attrs: Object.fromEntries(ATTRS.map((a) => [a, html.getAttribute(a)])), classes: new Map() };
  was.set(d, now);
  for (const a of ATTRS) if (ground === 'day') html.removeAttribute(a);
  if (ground === 'night') html.setAttribute('data-sr-theme', 'dark');
  for (const [shell, c] of SHELLS)
    for (const el of d.querySelectorAll(shell)) {
      if (!now.classes.has(el)) now.classes.set(el, [c, el.classList.contains(c)]);
      el.classList.toggle(c, ground === 'night');
    }
}

/**
 * Whether the page in the frame is dark as it stands. A page on the shared
 * shell says so by its class (its opener is dark on both grounds, so the
 * colour would not); any other by the colour behind the middle of the screen.
 */
export function isDark(d: Document): boolean {
  const win = d.defaultView;
  if (!win) return true;
  const shell = d.querySelector('.sr-page, .jkai-root, .er');
  if (shell) return shell.matches('.sr-dark, .jkai-night');
  for (const el of [...d.elementsFromPoint(win.innerWidth / 2, win.innerHeight / 2), d.documentElement]) {
    const [r, g, b, a = 1] = (win.getComputedStyle(el).backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
    if (a > 0.5 && b !== undefined) return (r * 299 + g * 587 + b * 114) / 1000 < 128;
  }
  return false;
}

// ——— the rings round what is pointed at and what is picked ————————————————————

const RINGS = 'sr-studio-rings';
/** Drawn over the page rather than on it, so no element's own outline or clipping gets in the way. */
function ringsOf(d: Document): HTMLElement {
  let box = d.getElementById(RINGS);
  if (box) return box;
  box = d.createElement('div');
  box.id = RINGS;
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = '<div data-ring="hover"><span></span></div><div data-ring="picked"><span></span></div>';
  const style = d.createElement('style');
  style.id = 'sr-studio-rings-style';
  // Its own colours: the page's may be the ones being changed.
  style.textContent = `
#${RINGS} { position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; overflow: hidden; }
#${RINGS} > div { position: absolute; display: none; box-sizing: border-box; }
#${RINGS} > [data-ring='hover'] { border: calc(1.5px / var(--k, 1)) dashed #2f9bff; }
#${RINGS} > [data-ring='picked'] { border: calc(2px / var(--k, 1)) solid #2f9bff; }
#${RINGS} span { position: absolute; left: calc(-1.5px / var(--k, 1)); padding: calc(2px / var(--k, 1)) calc(6px / var(--k, 1)); font: 600 calc(12px / var(--k, 1)) / 1.35 system-ui, sans-serif; letter-spacing: 0; text-transform: none; white-space: nowrap; color: #fff; background: #0b63b8; }
html[data-studio-picking], html[data-studio-picking] * { cursor: default !important; }`;
  d.head.appendChild(style);
  d.documentElement.appendChild(box);
  return box;
}

/** Move a ring onto an element, or hide it. `scale` is how small the page is drawn, so the line stays a line. */
export function drawRing(d: Document, which: 'hover' | 'picked', el: Element | null, scale: number): void {
  if (!el && !d.getElementById(RINGS)) return;
  const box = ringsOf(d);
  box.style.setProperty('--k', String(scale));
  const ring = box.querySelector<HTMLElement>(`[data-ring="${which}"]`)!;
  if (!el || !el.isConnected) {
    ring.style.display = 'none';
    return;
  }
  const r = el.getBoundingClientRect();
  const label = ring.firstElementChild as HTMLElement;
  Object.assign(ring.style, { display: 'block', left: `${r.left - 2}px`, top: `${r.top - 2}px`, width: `${r.width + 4}px`, height: `${r.height + 4}px` });
  label.textContent = nameOf(el);
  // Above the element, or inside it at the top of the page.
  const above = r.top > 24 / scale;
  Object.assign(label.style, above ? { bottom: '100%', top: 'auto' } : { top: '0', bottom: 'auto' });
}
