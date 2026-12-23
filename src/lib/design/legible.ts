/**
 * Can the words of a design be read? Text on the page and on cards, the top
 * bar's own words, the highlight colour (links and buttons), and the words on
 * every colour a page can open in or a poster stand on, by day and by night,
 * for the whole site and for every part with a design of its own.
 *
 * The studio asks before it publishes, the server refuses the worst (a page
 * nobody can read hides the way back), and the Colour section shows the same
 * figures. Studio only.
 */
import { mergeLayers, scopeCovers, scopeSpecificity, type Scope, type StudioSettings, type ThemeLayer } from './model';
import { routeFor } from './studio-filter';
import { groundName, postersOf } from './paint-mix';
import { STOCK_ACCENT, STOCK_PALETTE, type Ground } from './themes';

/** Below this, words are hard to read at any size (WCAG's floor for large text). */
export const FAINT = 3;
/** Below this they are as good as gone, so the design is not published at all. */
export const GONE = 1.5;

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
/** WCAG contrast ratio of two hex colours. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return Math.round(((x + 0.05) / (y + 0.05)) * 10) / 10;
}

export interface Faint {
  /** The part of the site it is on; null for every page. */
  scope: Pick<Scope, 'route' | 'exact'> | null;
  ground: Ground;
  what: string;
  ratio: number;
  /** Too close to be read at all: it cannot be published. */
  gone: boolean;
  /** The setting whose control puts it right ($lib/design/settings). */
  setting: string;
}

function faintIn(l: ThemeLayer, scope: Faint['scope']): Faint[] {
  const out: Faint[] = [];
  for (const g of ['night', 'day'] as const) {
    const set = l.palette[g] ?? {};
    const pal = { ...STOCK_PALETTE[g], ...set };
    const pairs: [string, string, string, string][] = [
      ['Text on the page', pal.ink, pal.ground, 'palette.ink'],
      // Cards follow the page unless they have a colour of their own (paletteVars).
      ...(set.surface || !set.ground ? [['Text on cards', pal.ink, pal.surface, 'palette.surface'] as [string, string, string, string]] : []),
      ['Words on the top bar', pal.chromeInk, pal.chrome, 'palette.chromeInk'],
      ['Links and the highlight colour on the page', l.accent[g] ?? STOCK_ACCENT[g], pal.ground, 'accent'],
    ];
    for (const [what, a, b, setting] of pairs) {
      const ratio = contrast(a, b);
      if (ratio < FAINT) out.push({ scope, ground: g, what, ratio, gone: ratio < GONE, setting: `${setting}.${g}` });
    }
    // The hues cannot make a poster unreadable (./paints), but its two inks are the top bar's colours. Ink and the
    // turned page are the page's own pair, said above.
    const worst = Object.entries(postersOf(l, g).grounds)
      .filter(([id]) => id !== 'ink' && id !== 'cream')
      .map(([id, r]) => ({ id, ratio: Math.min(contrast(r.text, r.ground), contrast(r.soft, r.ground)) }))
      .sort((a, b) => a.ratio - b.ratio)[0];
    if (worst.ratio < FAINT) out.push({ scope, ground: g, what: `Words on ${groundName(worst.id).toLowerCase()} posters`, ratio: worst.ratio, gone: worst.ratio < GONE, setting: `palette.${['orange', 'pale'].includes(worst.id) ? 'chrome' : 'chromeInk'}.${g}` });
  }
  return out;
}

/** What is hard to read in a design, worst first. Empty for a design that reads well. */
export function faintParts(s: StudioSettings): Faint[] {
  const out = faintIn(s, null);
  const kinds = s.scopes.map((x) => x.route).filter((r) => r.includes('['));
  for (const sc of s.scopes) {
    // A part that sets no colour reads as the rest of the site does.
    if (!sc.palette.day && !sc.palette.night && !sc.accent.day && !sc.accent.night && !Object.keys(sc.paints).length) continue;
    const rank = scopeSpecificity(sc);
    // One post also wears what is set for every post.
    const route = sc.route.includes('[') ? sc.route : (routeFor(sc.route, kinds) ?? sc.route);
    const worn = s.scopes
      .filter((x) => scopeSpecificity(x) <= rank && (x === sc || scopeCovers(x, route, sc.route)))
      .sort((a, b) => scopeSpecificity(a) - scopeSpecificity(b))
      .reduce<ThemeLayer>((acc, x) => mergeLayers(acc, x), s);
    out.push(...faintIn(worn, { route: sc.route, exact: sc.exact }));
  }
  return out.sort((a, b) => a.ratio - b.ratio);
}

/** "Text on the page, light: 1.2 to 1". */
export const sayFaint = (f: Faint): string => `${f.what}, ${f.ground === 'night' ? 'dark' : 'light'}: ${f.ratio.toFixed(1)} to 1`;
