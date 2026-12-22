import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  GRID_TOKENS,
  GRID_TOKEN_NAMES,
  SCALES,
  STOCK_ACCENT,
  accentFor,
  contrast,
  defaultAt,
  fontsHref,
  formatSlider,
  isScale,
  isTokenValue,
  kindReads,
  layoutTokensCss,
  normaliseStudio,
  ratioToTracks,
  resolveLayer,
  routeCovers,
  scopeCovers,
  scaleValue,
  sliderToken,
  sliderValue,
  studioCss,
} from './studio';
import { mixOklab, permanentChanges, permanentExport, rgbaOf } from './studio-permanent';
import { LAYOUTS, layoutStyleDecls } from '$lib/layout/layouts';

describe('design studio settings', () => {
  it('keeps valid values and drops anything that could escape the <style>', () => {
    const s = normaliseStudio({
      tokens: {
        '--layout-gap': 'clamp(16px, 2vw, 32px)',
        '--layout-rail': '220px; } body { display: none',
        '--layout-aside': 'url(https://x)',
        '--tile-gap': '</style><script>',
        '--layout-split-lead': 'minmax(0, 2fr) minmax(0, 1fr)',
        '--not-a-token': '1px',
      },
      accent: { day: '#C4570A', night: 'red' },
      pageLayouts: { '/blog': 'reader', '/x': 'nope', 'javascript:': 'stream' },
      pageAccents: [{ route: '/health', night: '#22ccaa' }, { route: '/bad', night: 'blue' }],
    });
    expect(s.tokens).toEqual({ '--layout-gap': 'clamp(16px, 2vw, 32px)', '--layout-split-lead': 'minmax(0, 2fr) minmax(0, 1fr)' });
    expect(s.accent).toEqual({ day: '#c4570a' });
    expect(s.pageLayouts).toEqual({ '/blog': 'reader' });
    // Accents saved per section before scopes become section scopes.
    expect(s.scopes.map((x) => [x.route, x.exact, x.accent])).toEqual([['/health', false, { night: '#22ccaa' }]]);
  });

  it('accepts lengths and ratios, not other text', () => {
    expect(isTokenValue('--layout-rail', '15rem')).toBe(true);
    expect(isTokenValue('--layout-rail', 'min(30%, 260px)')).toBe(true);
    expect(isTokenValue('--layout-rail', 'min(30%, 260px')).toBe(false);
    expect(isTokenValue('--layout-split-side', '1fr 2fr')).toBe(false);
    expect(ratioToTracks(3, 2)).toBe('minmax(0, 3fr) minmax(0, 2fr)');
    expect(ratioToTracks(0, 2)).toBeNull();
  });

  it('applies the most specific page accent', () => {
    const s = normaliseStudio({
      accent: { day: '#111111', night: '#222222' },
      pageAccents: [
        { route: '/health', night: '#333333' },
        { route: '/health/sleep', night: '#444444' },
      ],
    });
    expect(accentFor(s, '/health/sleep/[day]')).toEqual({ day: '#111111', night: '#444444' });
    expect(accentFor(s, '/health')).toEqual({ day: '#111111', night: '#333333' });
    expect(accentFor(s, '/healthy')).toEqual({ day: '#111111', night: '#222222' });
    expect(routeCovers('/', '/blog')).toBe(false);
  });

  it('writes nothing for the stock system, and both grounds for an accent', () => {
    expect(studioCss(normaliseStudio({}), '/')).toBe('');
    const css = studioCss(normaliseStudio({ tokens: { '--layout-rail': '200px' }, accent: { night: '#22ccaa' } }), '/');
    expect(css).toContain(':root:root {');
    expect(css).toContain('--layout-rail: 200px');
    expect(css).toContain("html[data-sr-theme='dark']:root");
    expect(css).toContain('html .sr-dark');
    expect(css).toContain('--accent: #22ccaa');
    expect(css).toContain('--accent-on-dark: #22ccaa');
    expect(css).not.toContain('<');
  });

  it('marks draft layout tokens to beat the inline ones', () => {
    expect(layoutTokensCss(normaliseStudio({ layoutTokens: { gallery: { '--layout-picture-min': '120px' } } }))).toBe(
      ".sr-layout[data-layout='gallery'] { --layout-picture-min: 120px !important; }",
    );
  });

  it('reads a tile size saved before the section types as the cards size', () => {
    expect(normaliseStudio({ tokens: { '--layout-tile-min': '300px' } }).tokens).toEqual({ '--layout-card-min': '300px' });
  });

  it('matches grid kinds, with * for every variant', () => {
    expect(kindReads(['split*'], 'split/aside')).toBe(true);
    expect(kindReads(['split'], 'split/aside')).toBe(false);
    expect(kindReads(['split/rail'], 'split/rail')).toBe(true);
  });

  it('measures contrast', () => {
    expect(contrast('#000000', '#ffffff')).toBe(21);
  });

  it('restates the cards formula when one layout gets its own cards size', () => {
    expect(layoutTokensCss(normaliseStudio({ layoutTokens: { dashboard: { '--layout-card-min': '200px' } } }))).toBe(
      ".sr-layout[data-layout='dashboard'] { --layout-card-min: 200px !important; --layout-tile-min: var(--layout-card-min) !important; }",
    );
    // The gallery picks its own tile size, so it is left alone.
    expect(layoutStyleDecls('gallery', { '--layout-card-min': '200px' })).not.toContain('--layout-tile-min: var(--layout-card-min)');
  });

  it('gives <Layout> the same style as before when nothing is set', () => {
    for (const [name, def] of Object.entries(LAYOUTS)) {
      const before = Object.entries(def.tokens ?? {}).map(([k, v]) => `${k}: ${v}`);
      expect(layoutStyleDecls(name as keyof typeof LAYOUTS, undefined)).toEqual(before);
    }
  });
});

describe('design studio controls', () => {
  const sheet = (file: string) => readFileSync(file, 'utf8');
  const declared = (css: string, name: string) => css.match(new RegExp(`^\\s*${name}:\\s*([^;]+);`, 'm'))?.[1].trim();

  it('has exactly one control per token, and every token is valid at its default', () => {
    expect(new Set(GRID_TOKEN_NAMES).size).toBe(GRID_TOKENS.length);
    for (const t of GRID_TOKENS) {
      expect(t.label, t.name).toBeTruthy();
      expect(t.help, t.name).toBeTruthy();
      expect(t.min, t.name).toBeLessThan(t.max);
      const at = defaultAt(t);
      expect(at, t.name).toBeGreaterThanOrEqual(t.min);
      expect(at, t.name).toBeLessThanOrEqual(t.max);
      expect(isTokenValue(t.name as never, t.initial), t.name).toBe(true);
      // A slider position goes to a value and back.
      const v = sliderToken(t, at)!;
      expect(isTokenValue(t.name as never, v), t.name).toBe(true);
      expect(sliderValue(t, v), t.name).toBe(at);
    }
  });

  it('knows the stock value each sheet declares', () => {
    const layouts = sheet('src/lib/styles/sr-layouts.css');
    const tokens = sheet('src/lib/styles/sr-tokens.css');
    for (const t of GRID_TOKENS) {
      expect(declared(t.sheet === 'layouts' ? layouts : tokens, t.name), t.name).toBe(t.initial);
    }
    // The slider for a var() default sits where the var() comes to.
    expect(declared(tokens, '--sp-14')).toBe(`${defaultAt(GRID_TOKENS.find((t) => t.name === '--tile-gap')!)}px`);
    expect(declared(tokens, '--accent')).toBe(STOCK_ACCENT.day);
  });

  it('reads ratios as the first column’s share', () => {
    const lead = GRID_TOKENS.find((t) => t.name === '--layout-split-lead')!;
    expect(defaultAt(lead)).toBe(60);
    expect(formatSlider(lead, 60)).toBe('60 : 40');
    expect(sliderToken(lead, 70)).toBe('minmax(0, 7fr) minmax(0, 3fr)');
  });
  it('drops fonts, numbers and colours it does not know', () => {
    const s = normaliseStudio({
      type: { display: 'playfair', body: 'comic-sans', mono: 'syne', weight: 850, scale: 110, tracking: 1 },
      palette: { day: { ground: '#FFFFFF', ink: 'black' }, night: { chrome: '#000000;}' } },
      highlight: '#ffd400',
      tints: 9,
      grain: 0.5,
      scheme: 'nope',
      mode: 'day',
    });
    expect(s.type).toEqual({ display: 'playfair' });
    expect(s.palette).toEqual({ day: { ground: '#ffffff' } });
    expect(s.highlight).toBe('#ffd400');
    expect(s.tints).toBeUndefined();
    expect(s.grain).toBe(0.5);
    expect(s.scheme).toBeUndefined();
    expect(s.mode).toBe('day');
  });

  it('layers a section and a single page over the site, most specific winning', () => {
    const s = normaliseStudio({
      accent: { night: '#111111' },
      tokens: { '--tile-gap': '10px' },
      scopes: [
        { route: '/blog/a-post', exact: true, accent: { night: '#444444' } },
        { route: '/blog/[slug]', exact: true, type: { display: 'lora' } },
        { route: '/blog', exact: false, accent: { night: '#222222' }, tokens: { '--tile-gap': '20px' } },
        { route: '/empty', exact: false },
      ],
    });
    expect(s.scopes).toHaveLength(3);
    const post = resolveLayer(s, '/blog/[slug]', '/blog/a-post');
    expect(post.accent.night).toBe('#444444');
    expect(post.type.display).toBe('lora');
    expect(post.tokens['--tile-gap']).toBe('20px');
    const other = resolveLayer(s, '/blog/[slug]', '/blog/other');
    expect(other.accent.night).toBe('#222222');
    expect(resolveLayer(s, '/blog', '/blog').type.display).toBeUndefined();
    expect(accentFor(s, '/news')).toEqual({ day: undefined, night: '#111111' });
    expect(scopeCovers({ route: '/blog', exact: true }, '/blog/[slug]', '/blog/x')).toBe(false);
    expect(scopeCovers({ route: '/blog', exact: false }, '/blog/[slug]', '/blog/x')).toBe(true);
  });

  it('paints a palette, type and finish only where they are set', () => {
    const s = normaliseStudio({
      scopes: [
        {
          route: '/health',
          exact: false,
          palette: { night: { ground: '#000000', ink: '#ffffff', chromeInk: '#eeeeee' } },
          type: { display: 'syne', weight: 700 },
          scales: { text: 1.1 },
          second: { night: '#5cb8ff' },
          highlight: '#ffd400',
          grain: 0,
        },
      ],
    });
    expect(studioCss(s, '/blog')).toBe('');
    const css = studioCss(s, '/health');
    expect(css).toContain("--font-display: 'Syne', system-ui, sans-serif");
    expect(css).toContain('--font-display-weight: 700');
    expect(css).toContain('--fs-body: 1.1688rem');
    expect(css).toContain('--bg: #000000');
    expect(css).toContain('--text-primary: #ffffff');
    expect(css).toContain('--chrome-ink: #eeeeee');
    expect(css).toContain('--accent-ink: #5cb8ff');
    expect(css).toContain('::selection');
    expect(css).toContain('body::after { opacity: 0; }');
    // Night palette only: nothing on the paper ground.
    expect(css).not.toContain(":root:not([data-reading-theme='sepia'])");
    expect(css).not.toContain('<');
    expect(fontsHref(resolveLayer(s, '/health'))).toBe('https://fonts.googleapis.com/css2?family=Syne:wght@400..800&display=swap');
    expect(fontsHref(resolveLayer(s, '/blog'))).toBeNull();
  });
});

describe('make permanent', () => {
  it('says nothing for the original design', () => {
    expect(permanentChanges(normaliseStudio({}))).toEqual({ edits: [], stays: [] });
  });

  it('turns settings into edits per file', () => {
    const { edits, stays } = permanentChanges(
      normaliseStudio({
        tokens: { '--layout-rail': '220px', '--tile-gap': '18px' },
        layoutTokens: { gallery: { '--layout-picture-min': '120px' } },
        pageLayouts: { '/blog': 'reader', '/not-listed': 'ledger' },
        pageAccents: [{ route: '/health', night: '#22ccaa' }],
      }),
    );
    expect(edits).toContainEqual(
      expect.objectContaining({ kind: 'css-token', file: 'src/lib/styles/sr-layouts.css', token: '--layout-rail', from: '248px', to: '220px', say: 'Left column width: 248 px → 220 px' }),
    );
    expect(edits).toContainEqual(expect.objectContaining({ kind: 'json-token', repo: 'SR-Infra', path: ['space', 'tile-gap'], from: '{sp-14}', to: '18px' }));
    expect(edits).toContainEqual(
      expect.objectContaining({ kind: 'layout-token', layout: 'gallery', token: '--layout-picture-min', from: null, to: '120px' }),
    );
    expect(edits).toContainEqual(expect.objectContaining({ kind: 'page-layout', route: '/blog', from: 'stream', to: 'reader' }));
    expect(edits).toContainEqual(expect.objectContaining({ kind: 'page-layout', route: '/not-listed', from: null, to: 'ledger' }));
    expect(stays).toHaveLength(1);
    expect(stays[0]).toContain('/health');
  });

  it('writes an accent as the literal values the studio’s formulas come to', () => {
    const { edits } = permanentChanges(normaliseStudio({ accent: { day: '#2f4aa8', night: '#5cb8ff' } }));
    const at = (path: string) => edits.find((e) => e.kind === 'json-token' && e.path.join('.') === path);
    expect(at('color.accent.light')).toMatchObject({ from: STOCK_ACCENT.day, to: '#2f4aa8' });
    expect(at('color.accent-tint-14.light')?.to).toBe('rgba(47, 74, 168, 0.14)');
    expect(at('color.accent-tint-14.dark')?.to).toBe('rgba(92, 184, 255, 0.17)');
    expect(at('color.accent-on-dark.light')?.to).toBe('#5cb8ff');
    expect(at('shadow.accent-glow.css')?.to).toBe('0 0 6px rgba(47, 74, 168, 0.5)');
    expect(edits).toContainEqual(expect.objectContaining({ kind: 'css-token', file: 'src/app.css', token: '--accent', to: '#5cb8ff' }));
    // The stock accent is not an edit.
    expect(permanentChanges(normaliseStudio({ accent: { day: STOCK_ACCENT.day } })).edits).toEqual([]);
  });

  it('mixes colours in OKLab like color-mix does', () => {
    expect(mixOklab('#c4570a', '#000000', 100)).toBe('#c4570a');
    expect(mixOklab('#c4570a', '#000000', 0)).toBe('#000000');
    expect(mixOklab('#ffffff', '#000000', 50)).toBe('#636363');
    expect(rgbaOf('#c4570a', 4)).toBe('rgba(196, 87, 10, 0.04)');
  });

  it('exports the settings with their edits', () => {
    const e = permanentExport(normaliseStudio({ tokens: { '--layout-gap': '30px' }, updatedAt: '2026-12-13T10:00:00.000Z' }));
    expect(e).toMatchObject({ kind: 'sr-design-studio/permanent', version: 1, publishedAt: '2026-12-13T10:00:00.000Z' });
    expect(e.edits[0].say).toBe('Space between parts of a page: grows with the screen → 30 px');
  });
});

describe('text size and room', () => {
  it('keeps a scale only as a bounded number, and drops the original', () => {
    expect(isScale('text', 1.1)).toBe(true);
    expect(isScale('text', 0.9)).toBe(false); // body text only goes larger
    expect(isScale('headings', 0.8)).toBe(true);
    expect(isScale('room', 2)).toBe(false);
    expect(isScale('nope', 1)).toBe(false);
    expect(isScale('text', '1.1')).toBe(false);
    expect(isScale('text', Number.NaN)).toBe(false);
    const s = normaliseStudio({ scales: { text: 1.104, headings: 1, room: '0.8; } body { display: none', other: 1.1 } });
    // Saved before labels had a size of their own: they keep the size they had.
    expect(s.scales).toEqual({ text: 1.1, labels: 1.1 });
    expect(normaliseStudio({}).scales).toEqual({});
  });

  it('writes nothing at the original sizes', () => {
    expect(studioCss(normaliseStudio({ scales: { text: 1, headings: 1, room: 1 } }), '/')).toBe('');
  });

  it('scales every length in a stock value', () => {
    expect(scaleValue('1rem', 1.1)).toBe('1.1rem');
    expect(scaleValue('0.9375rem', 1.1)).toBe('1.0313rem');
    expect(scaleValue('clamp(38px, 6vw, 84px)', 1.1)).toBe('clamp(41.8px, 6.6vw, 92.4px)');
    expect(scaleValue('var(--sp-18)', 0.8)).toBe('14.4px');
    const css = studioCss(normaliseStudio({ scales: { text: 1.1, headings: 0.9, room: 0.8 } }), '/');
    expect(css).toContain('--fs-body: 1.1688rem');
    expect(css).toContain('--fs-label-xs: 0.8938rem');
    expect(css).toContain('--fs-title-hero: clamp(34.2px, 5.4vw, 75.6px)');
    expect(css).toContain('--band-y-section: clamp(35.2px, 4vw, 60.8px)');
    expect(css).toContain('--tile-pad: 14.4px');
    expect(css).not.toContain('<');
  });

  it('knows the stock sizes the token sheet declares', () => {
    const tokens = readFileSync('src/lib/styles/sr-tokens.css', 'utf8');
    for (const s of SCALES) {
      for (const [name, stock] of Object.entries(s.tokens)) {
        expect(tokens.match(new RegExp(`^\\s*${name}:\\s*([^;]+);`, 'm'))?.[1].trim(), name).toBe(stock);
      }
    }
    // var(--sp-N) is read as N px.
    expect(tokens).toMatch(/--sp-18: 18px;/);
  });

  it('makes a scale permanent as the sizes it comes to', () => {
    const { edits } = permanentChanges(normaliseStudio({ scales: { text: 1.1, room: 0.8 } }));
    const lead = edits.filter((e) => !e.follows);
    expect(lead.map((e) => e.say)).toEqual([
      'Body text: 110% of the original, every size that goes with it',
      'Labels and menus: 110% of the original, every size that goes with it',
      'Room around sections: 80% of the original, every size that goes with it',
    ]);
    expect(edits).toContainEqual(expect.objectContaining({ path: ['fontSize', 'fs-body'], from: '1.0625rem', to: '1.1688rem', css: { token: '--fs-body', from: '1.0625rem' } }));
    expect(edits).toContainEqual(expect.objectContaining({ path: ['space', 'gutter', 'css'], to: 'clamp(16px, 2.4vw, 35.2px)' }));
    expect(edits).toContainEqual(expect.objectContaining({ path: ['space', 'tile-pad'], from: '{sp-18}', to: '14.4px' }));
  });
});

