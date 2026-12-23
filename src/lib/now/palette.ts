/**
 * The colours a poster is painted with. They are declared once, as custom
 * properties made from the design tokens, in components/now/Posters.svelte;
 * a canvas reads them here so it follows the theme like everything else.
 */
/** Said on the document by the design studio when it has drawn other colours into a page in its preview. */
export const STUDIO_DRAWN = 'sr-studio-drawn';
/** Follow the poster's ground: a drawing uses these unless it needs a named colour. */
export const ROLES = ['ground', 'text', 'soft', 'mark', 'mark2', 'line'] as const;
/** The same whatever the ground, for a drawing with more than two colours. */
export const PAINTS = ['ink', 'cream', 'paper', 'orange', 'burnt', 'rust', 'petrol', 'deep', 'pale', 'olive', 'leaf'] as const;
export const GROUNDS = ['ink', 'cream', 'orange', 'petrol', 'pale', 'olive', 'sky'] as const;
export type Ground = (typeof GROUNDS)[number];
export type Palette = Record<(typeof ROLES)[number] | (typeof PAINTS)[number], string>;

/**
 * A mixed colour comes back from the browser as `color(srgb 0.1 0.2 0.3)`,
 * which some canvases still refuse. Every canvas takes `rgb()`.
 */
export function toRgb(css: string): string {
  const m = css.trim().match(/^color\(srgb\s+([\d.e+-]+)\s+([\d.e+-]+)\s+([\d.e+-]+)(?:\s*\/\s*([\d.e+-]+))?\)$/i);
  if (!m) return css.trim();
  const [r, g, b] = m.slice(1, 4).map((v) => Math.round(Math.min(1, Math.max(0, Number(v))) * 255));
  return m[4] === undefined ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${Number(m[4])})`;
}

/** Reads the palette where `el` stands. Costs a style pass, so on a resize or a theme change, not every frame. One pass: all of them are asked for before any is read. */
export function readPalette(el: HTMLElement): Palette {
  const doc = el.ownerDocument;
  const probe = doc.createElement('i');
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;transition:none';
  const names = [...ROLES.map((r) => [r, `--p-${r}`]), ...PAINTS.map((p) => [p, `--c-${p}`])];
  const asked = names.map(([, name]) => {
    const one = doc.createElement('i');
    one.style.cssText = `transition:none;color:var(${name})`;
    probe.append(one);
    return one;
  });
  el.append(probe);
  const out = Object.fromEntries(names.map(([key], i) => [key, toRgb(getComputedStyle(asked[i]).color)])) as Palette;
  probe.remove();
  return out;
}

/** The same colour, thinner. */
export function fade(rgb: string, alpha: number): string {
  const m = rgb.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  return m ? `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${alpha})` : rgb;
}
