// Every setting the studio can save, set on its own: it has to survive a save
// and a load, count as a change, pass from the site to a page, come out as
// CSS and be named in words. A field missed in one of the hand-written lists
// (layerIsEmpty, mergeLayers, …) makes a design vanish without a word.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { INK_ALPHAS, LINE_ALPHAS, fontsHref, paletteVars, studioCss, studioSheet } from './css';
import { SCALES, defaultAt, describeLayer, putPairing, GRID_TOKENS, sliderToken } from './controls';
import { KNOBS, type KnobDef } from './knobs';
import {
  EMPTY_STUDIO,
  GRID_TOKEN_NAMES,
  LEADINGS,
  SCALE_IDS,
  STUDIO_VERSION,
  emptyLayer,
  isTokenValue,
  layerIsEmpty,
  mergeLayers,
  normaliseStudio,
  resolveLayer,
  type ThemeLayer,
} from './model';
import { permanentChanges } from './studio-permanent';
import { importDesign, studioFile } from './exchange';
import { PAIRINGS, STOCK_PALETTE, STOCK_STATUS } from './themes';

const knobTry = (k: KnobDef) => (k.kind === 'number' ? (k.stock === k.max ? k.min : k.max) : k.options.find((o) => o !== k.stock)!);

/** One layer per field that can be set, with only that field set. */
const ALONE: Record<string, Partial<ThemeLayer>> = {
  ...Object.fromEntries(GRID_TOKENS.map((t) => [`tokens ${t.name}`, { tokens: { [t.name]: sliderToken(t, t.max)! } }])),
  ...Object.fromEntries(SCALES.map((s) => [`scales ${s.id}`, { scales: { [s.id]: s.max } }])),
  'accent day': { accent: { day: '#2f4aa8' } },
  'accent night': { accent: { night: '#5cb8ff' } },
  'second day': { second: { day: '#2f4aa8' } },
  'second night': { second: { night: '#5cb8ff' } },
  'palette day': { palette: { day: { ground: '#ffffff' } } },
  'palette night': { palette: { night: { chrome: '#000000' } } },
  highlight: { highlight: '#ffd400' },
  tints: { tints: 1.4 },
  grain: { grain: 0.5 },
  'type display': { type: { display: 'lora' } },
  'type body': { type: { body: 'lora' } },
  'type mono': { type: { mono: 'dm-mono' } },
  'type weight': { type: { weight: 600 } },
  'type tracking': { type: { tracking: 0.01 } },
  'type leading': { type: { leading: 1.1 } },
  'type bodyWeight': { type: { bodyWeight: 450 } },
  'type bodyTracking': { type: { bodyTracking: 0.01 } },
  'paints warm': { paints: { warm: '#2f4aa8' } },
  'paints cool': { paints: { cool: '#2f4aa8' } },
  'paints green': { paints: { green: '#2f4aa8' } },
  'paints strength': { paints: { strength: 0.7 } },
  ...Object.fromEntries(['good', 'warn', 'error'].flatMap((s) => ['day', 'night'].map((g) => [`status ${s} ${g}`, { status: { [s]: { [g]: '#123456' } } }]))),
  ...Object.fromEntries((KNOBS as readonly KnobDef[]).map((k) => [`knobs ${k.id}`, { knobs: { [k.id]: knobTry(k) } }])),
};
const saved = (x: unknown) => normaliseStudio(JSON.parse(JSON.stringify(x)));

describe('every field, set alone', () => {
  it('is on this list', () => {
    const tried = new Set(Object.keys(ALONE).map((k) => k.split(' ')[0]));
    // `scheme` only names where a palette came from.
    for (const f of Object.keys(emptyLayer())) expect(tried.has(f), f).toBe(true);
    for (const id of [...GRID_TOKEN_NAMES, ...SCALE_IDS, ...KNOBS.map((k) => k.id)]) expect(Object.keys(ALONE).some((k) => k.endsWith(id)), id).toBe(true);
  });

  for (const [name, layer] of Object.entries(ALONE)) {
    it(name, () => {
      const want = { ...emptyLayer(), ...layer };
      const site = saved({ v: STUDIO_VERSION, ...want });
      expect(site).toEqual({ ...EMPTY_STUDIO, ...want });
      expect(saved(site)).toEqual(site);
      expect(layerIsEmpty(site)).toBe(false);
      expect(studioCss(site, '/blog')).not.toBe('');
      expect(describeLayer(site)).toHaveLength(1);
      const { edits, stays } = permanentChanges(site);
      expect(edits.length + stays.length).toBeGreaterThan(0);

      // The same on one section, over a site that sets nothing.
      const part = saved({ v: STUDIO_VERSION, scopes: [{ route: '/blog', exact: false, ...layer }] });
      expect(part.scopes).toEqual([{ route: '/blog', exact: false, ...want }]);
      expect(resolveLayer(part, '/blog/[slug]', '/blog/x')).toEqual(want);
      expect(studioCss(part, '/news')).toBe('');
      expect(studioCss(part, '/blog')).toBe(studioCss(site, '/blog'));
      // And handed down to a page that sets something else.
      const down = mergeLayers(site, emptyLayer());
      expect(down).toEqual({ ...want, scheme: undefined, highlight: want.highlight, tints: want.tints, grain: want.grain });
    });
  }
});

describe('the colour a part opens in', () => {
  // It reaches a page as an attribute and not as CSS, so it is not on the list above.
  it('is kept, counts as a change, is handed down and is named', () => {
    const s = saved({ v: STUDIO_VERSION, scopes: [{ route: '/blog', exact: false, ground: 'petrol' }] });
    expect(s.scopes).toEqual([{ ...emptyLayer(), route: '/blog', exact: false, ground: 'petrol' }]);
    expect(resolveLayer(s, '/blog/[slug]', '/blog/x').ground).toBe('petrol');
    expect(describeLayer(s.scopes[0])).toEqual(['the colour it opens in']);
    expect(permanentChanges(s).stays).toHaveLength(1);
    expect(saved({ scopes: [{ route: '/blog', exact: false, ground: 'puce' }] }).scopes).toEqual([]);
  });
});

describe('settings saved before', () => {
  it('load with the same look: labels keep the size the text gave them', () => {
    const old = { scales: { text: 1.15, headings: 0.9 }, scopes: [{ route: '/blog', exact: false, scales: { text: 1 } }] };
    const s = saved(old);
    expect(s.v).toBe(STUDIO_VERSION);
    expect(s.scales).toEqual({ text: 1.15, labels: 1.15, headings: 0.9 });
    // A section that put the text back put its labels back too.
    expect(s.scopes[0].scales).toEqual({ text: 1, labels: 1 });
    expect(studioCss(s, '/')).toContain('--fs-label-xs: 0.9344rem');
    expect(studioCss(s, '/blog')).not.toContain('--fs-label-xs');
  });

  it('are brought up to date once, so text can grow without its labels', () => {
    expect(saved({ v: 2, scales: { text: 1.15 } }).scales).toEqual({ text: 1.15 });
    expect(saved(saved({ v: 2, scales: { text: 1.15 } })).scales).toEqual({ text: 1.15 });
  });

  it('keep every field they had', () => {
    const old = {
      tokens: { '--layout-rail': '220px' }, scales: { room: 0.8 }, accent: { night: '#5cb8ff' }, second: { day: '#2f4aa8' },
      palette: { night: { ground: '#0f1217' } }, scheme: 'slate', highlight: '#ffd400', tints: 0.8, grain: 0,
      type: { display: 'syne', weight: 700, tracking: 0.01 }, layoutTokens: { gallery: { '--layout-picture-min': '120px' } },
      pageLayouts: { '/blog': 'reader' }, mode: 'day', updatedAt: '2026-12-13T10:00:00.000Z',
      scopes: [{ route: '/blog/a-post', exact: true, accent: { day: '#8a2d6b' } }],
    };
    const s = saved(old);
    expect(s).toEqual({ ...old, v: STUDIO_VERSION, status: {}, knobs: {}, paints: {}, scopes: [{ ...emptyLayer(), ...old.scopes[0] }] });
  });
});

describe('a length from an imported file', () => {
  // `calc(/*)` opened a comment and switched off every line after it.
  it('cannot comment out the rest of the sheet or name an address', () => {
    for (const bad of ['calc(/*)', 'calc(1px */ 2px)', 'calc(url(//evil.com/x.png))', 'calc(URL(x))', 'max(attr(x), 1px)']) {
      expect(isTokenValue('--layout-gap', bad), bad).toBe(false);
      const file = studioFile(EMPTY_STUDIO).replace('"tokens": {}', `"tokens": ${JSON.stringify({ '--layout-gap': bad, '--layout-rail': '220px' })}`);
      const got = importDesign(file, EMPTY_STUDIO);
      expect(got.ok && got.settings.tokens, bad).toEqual({ '--layout-rail': '220px' });
    }
    for (const good of ['calc(2 * (1rem + 3vw) / 2)', 'clamp(24px, var(--gutter), min(5vw, 48px))']) expect(isTokenValue('--layout-gap', good), good).toBe(true);
  });
});

describe('what the sheets declare', () => {
  const read = (f: string) => readFileSync(f, 'utf8');
  const tokens = read('src/lib/styles/sr-tokens.css');
  const [light, dark] = [tokens.slice(0, tokens.indexOf('.sr-dark')), tokens.slice(tokens.indexOf('.sr-dark'))];
  const value = (css: string, name: string) => css.match(new RegExp(`^\\s*${name}:\\s*([^;]+);`, 'm'))?.[1].trim();

  it('has the same strengths of ink as a scheme writes', () => {
    for (const table of [INK_ALPHAS, LINE_ALPHAS]) {
      for (const [name, a] of Object.entries(table.day)) expect(value(light, name), name).toMatch(new RegExp(`, ${a / 100}\\)$`));
      for (const [name, a] of Object.entries(table.night)) expect(value(dark, name), name).toMatch(new RegExp(`, ${a / 100}\\)$`));
    }
    const painted = paletteVars(STOCK_PALETTE.night, 'night').join('\n');
    expect(painted).toContain('--text-muted: color-mix(in srgb, #ece3d6 74%, transparent)');
    expect(painted).toContain('--text-ghost: color-mix(in srgb, #ece3d6 58%, transparent)');
  });

  it('has the same line heights and status colours', () => {
    const app = read('src/app.css');
    for (const [name, v] of Object.entries(LEADINGS)) expect(value(name === '--lh-base' ? app : tokens, name), name).toBe(String(v));
    for (const [id, name] of [['good', '--success'], ['warn', '--warn'], ['error', '--error']] as const) {
      expect(value(light, name)).toBe(STOCK_STATUS[id].day);
      expect(value(dark, name)).toBe(STOCK_STATUS[id].night);
    }
  });
});

describe('faces', () => {
  it('loads the rest of the stock headline face when only its weight is set', () => {
    expect(fontsHref({ type: { weight: 600 } })).toContain('family=Inter:opsz,wght@14..32,300..900');
    expect(fontsHref({ type: {} })).toBeNull();
    // app.html already carries the stock text and label faces, whatever weight the text is.
    expect(fontsHref({ type: { body: 'atkinson', mono: 'jetbrains-mono', bodyWeight: 450 } })).toBeNull();
    expect(readFileSync('src/app.html', 'utf8')).toMatch(/Atkinson\+Hyperlegible\+Next:ital,wght@0,400\.\.700/);
  });

  it('keeps how text reads when a pairing changes the faces', () => {
    const l = { ...emptyLayer(), type: { display: 'syne', weight: 700, leading: 1.1, bodyWeight: 450 } };
    putPairing(l, PAIRINGS[1], true);
    expect(l.type).toEqual({ display: 'fraunces', body: 'source-serif', mono: 'ibm-plex-mono', weight: 600, leading: 1.1, bodyWeight: 450 });
    putPairing(l, PAIRINGS[0], true);
    expect(l.type).toEqual({ leading: 1.1, bodyWeight: 450 });
  });

  it('puts the faces first in a sheet another app links', () => {
    const s = saved({ type: { display: 'lora' } });
    expect(studioSheet(s, '/jkai').startsWith('@import url("https://fonts.googleapis.com/css2?family=Lora')).toBe(true);
    expect(studioSheet(EMPTY_STUDIO, '/jkai')).toBe('');
  });
});

describe('what a page downloads', () => {
  it('is never the studio’s words', () => {
    for (const f of ['model', 'css', 'knobs', 'themes']) expect(readFileSync(`src/lib/design/${f}.ts`, 'utf8'), f).not.toMatch(/from '\.\/(controls|studio)'/);
    expect(readFileSync('src/routes/+layout.svelte', 'utf8')).not.toMatch(/design\/(studio|controls)'/);
    expect(defaultAt(GRID_TOKENS[0])).toBe(36);
  });
});
