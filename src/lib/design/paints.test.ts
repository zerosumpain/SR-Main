// The posters' colours in the design studio: the recipe is the sheet's own, and
// nothing the studio can set makes the words on a poster hard to read.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GROUNDS, ROLES } from '$lib/now/palette';
import { displayFit, studioCss } from './css';
import { groundFor, groundSource, openerGround, SECTION_GROUND } from './grounds';
import { contrast, faintParts } from './legible';
import { EMPTY_STUDIO, emptyLayer, normaliseStudio, type StudioSettings } from './model';
import { GROUND_LIST, hueOf, mixPaint, postersOf } from './paint-mix';
import { COOL_HUES, PAINT_FAMILIES, PAINT_FAMILY_IDS, PAINT_STRENGTH, RECIPES, paintDecls, type MixedPaint, type Recipe } from './paints';
import { putScheme } from './looks';
import { FONTS, SCHEMES } from './themes';
import { fromOklab } from './studio-permanent';

const sheet = readFileSync('src/lib/styles/sr-grounds.css', 'utf8');
const RAD = Math.PI / 180;
const HUES = Array.from({ length: 72 }, (_, i) => fromOklab([0.6, 0.1 * Math.cos(i * 5 * RAD), 0.1 * Math.sin(i * 5 * RAD)]));

describe('the recipe', () => {
  it('is the one in sr-grounds.css', () => {
    for (const [name, r] of Object.entries(RECIPES) as [MixedPaint, Recipe][]) {
      const m = sheet.match(new RegExp(`--c-${name}: color-mix\\(in srgb, oklch\\(from var\\((--[\\w-]+)\\) ([\\d.]+) ([\\d.]+) (.+?)\\) 100%, black\\);`));
      expect(m, name).not.toBeNull();
      expect([m![1], Number(m![2]), Number(m![3])], name).toEqual([PAINT_FAMILIES[r.family].from, r.l, r.c]);
      expect(m![4], name).toBe(r.family === 'cool' ? `clamp(${COOL_HUES[0]}, h, ${COOL_HUES[1]})` : r.turn ? `calc(h - ${-r.turn})` : 'h');
    }
  });
  it('writes the sheet’s own line back, but for the colour', () => {
    const line = paintDecls({ warm: '#123456' }).find((d) => d.startsWith('--c-burnt'))!;
    expect(sheet).toContain(line.replace('#123456', 'var(--accent-on-dark)'));
    expect(paintDecls({})).toEqual([]);
    expect(paintDecls({ strength: 1 })).toEqual([]);
    expect(paintDecls({ strength: 0.5 })).toHaveLength(Object.keys(RECIPES).length);
  });
  it('comes out as the browser mixes it', () => {
    // Read off the front page in Chromium.
    const { paints } = postersOf(emptyLayer(), 'day');
    const near = (hex: string, rgb: number[]) => rgb.forEach((v, i) => expect(Math.abs(parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) - v), hex).toBeLessThanOrEqual(2));
    near(paints.orange, [233, 134, 57]);
    near(paints.petrol, [5, 92, 101]);
    near(paints.paper, [244, 238, 228]);
  });
  it('keeps the grounds and roles of the sheet', () => {
    const p = postersOf(emptyLayer(), 'night');
    expect(Object.keys(p.grounds).sort()).toEqual([...GROUNDS].sort());
    expect(GROUND_LIST.map((g) => g.id).sort()).toEqual([...GROUNDS].sort());
    for (const g of ['orange', 'petrol', 'pale', 'olive'] as const) {
      const rule = sheet.split(`[data-ground='${g}'] {`)[1].split('}')[0];
      for (const role of ROLES) {
        const v = rule.match(new RegExp(`--p-${role}: ([^;]+);`))![1];
        const one = v.match(/^var\(--c-(\w+)\)$/)?.[1];
        if (one) expect(p.grounds[g][role], `${g} ${role}`).toBe(p.paints[one as MixedPaint]);
      }
    }
  });
});

describe('words on a poster', () => {
  it('can be read whatever hue and strength are picked', () => {
    for (const theme of ['day', 'night'] as const)
      for (const strength of [PAINT_STRENGTH.min, 1, PAINT_STRENGTH.max])
        for (const f of PAINT_FAMILY_IDS)
          for (const hex of HUES) {
            const { grounds } = postersOf({ ...emptyLayer(), paints: { [f]: hex, strength } }, theme);
            for (const g of ['orange', 'petrol', 'pale', 'olive', 'sky'] as const) {
              const r = grounds[g];
              // AA for small text; the sheet's own olive and pale are the closest to it.
              expect(contrast(r.text, r.ground), `${g} from ${hex} at ${strength}`).toBeGreaterThanOrEqual(4.5);
              expect(contrast(r.soft, r.ground), `soft on ${g} from ${hex} at ${strength}`).toBeGreaterThanOrEqual(4);
            }
          }
  });
  it('can be read in every ready-made scheme', () => {
    for (const sc of SCHEMES) {
      const s = structuredClone(EMPTY_STUDIO);
      putScheme(s, sc, false);
      expect(faintParts(s).filter((x) => x.what.includes('posters')), sc.name).toEqual([]);
    }
  });
  it('is checked when the two inks are changed', () => {
    const s = normaliseStudio({ v: 2, palette: { night: { chrome: '#c08040', chromeInk: '#ffffff' } } });
    const got = faintParts(s).find((x) => x.what.includes('posters'));
    expect(got).toMatchObject({ what: 'Words on orange posters', ground: 'night', setting: 'palette.chrome.night' });
  });
});

describe('a family with its own colour', () => {
  it('stops following the highlight', () => {
    const blue = '#5cb8ff';
    const following = postersOf({ ...emptyLayer(), accent: { night: blue } }, 'night').paints.orange;
    const kept = mixPaint('orange', '#e8863a');
    expect(Math.abs(hueOf(following).hue - hueOf(blue).hue)).toBeLessThan(3);
    expect(postersOf({ ...emptyLayer(), accent: { night: blue }, paints: { warm: kept } }, 'night').paints.orange).toBe(postersOf(emptyLayer(), 'night').paints.orange);
    const css = studioCss(normaliseStudio({ v: 2, accent: { night: blue }, paints: { warm: kept } }), '/');
    expect(css).toMatch(/:root :is\(\.sr-page[^{]+\{\s*--c-orange: color-mix\(in srgb, oklch\(from #/);
  });
});

describe('the colour a page opens in', () => {
  const design = (...scopes: unknown[]): StudioSettings => normaliseStudio({ v: 2, scopes });
  const all = (route: string, ground: string) => ({ route, exact: false, ground });
  it('is the site’s own list until the studio says otherwise', () => {
    for (const [route, g] of Object.entries(SECTION_GROUND)) expect(groundFor(`${route}/x`, design())).toBe(g);
    expect(groundFor('/projects')).toBe('petrol');
  });
  it('goes by the nearer address, and by the studio between equals', () => {
    const d = design(all('/home', 'petrol'), all('/blog', 'pale'), all('/jkai', 'petrol'));
    expect(groundFor('/blog/a-post', d, '/blog/[slug]')).toBe('pale');
    expect(groundFor('/home/people', d)).toBe('petrol');
    // Watches has its own on the list, further in.
    expect(groundFor('/jkai/daydreams/watches', d)).toBe('olive');
    expect(groundSource('/home/people', d)).toEqual({ ground: 'petrol', at: '/home', own: false });
    expect(groundFor('/blog', design(all('/blog', 'pale'), { route: '/blog', exact: true, ground: 'sky' }))).toBe('sky');
  });
  it('sitewide reaches only pages with none', () => {
    const d = normaliseStudio({ v: 2, ground: 'olive' });
    expect(groundFor('/design', d)).toBe('olive');
    expect(groundFor('/blog', d)).toBe('orange');
  });
  it('leaves a page that asks for its own alone, unless it is that page’s', () => {
    const d = design(all('/projects', 'olive'));
    expect(openerGround('sky', '/projects/hex', d)).toBe('sky');
    expect(openerGround(null, '/projects/hex', d)).toBeNull();
    expect(openerGround(undefined, '/projects/hex', d)).toBe('olive');
    expect(openerGround('sky', '/projects/hex', design({ route: '/projects/hex', exact: true, ground: 'pale' }))).toBe('pale');
  });
  it('is no ground at all for ink', () => {
    expect(openerGround(undefined, '/blog', design(all('/blog', 'ink')))).toBeNull();
  });
});

describe('a title that fills its column', () => {
  it('allows for a wider face, wider spacing and a heavier weight', () => {
    expect(displayFit({})).toBe(1);
    expect(displayFit({ display: 'syne' })).toBeGreaterThan(1.8);
    expect(displayFit({ tracking: 0.02 })).toBeGreaterThan(1.05);
    expect(displayFit({ weight: 900 })).toBeGreaterThan(1);
    expect(displayFit({ weight: 500 })).toBe(1);
    expect(studioCss(normaliseStudio({ v: 2, type: { display: 'syne' } }), '/')).toContain('--display-fit: 1.86');
    expect(studioCss(normaliseStudio({ v: 2, type: { body: 'lora' } }), '/')).not.toContain('--display-fit');
  });
  it('knows every headline face’s width', () => {
    for (const f of FONTS) if (f.roles.includes('display') && f.id !== 'inter') expect(f.wide, f.id).toBeGreaterThan(0.5);
  });
});
