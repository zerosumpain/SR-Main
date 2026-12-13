import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  GRID_TOKENS,
  GRID_TOKEN_NAMES,
  STOCK_ACCENT,
  accentFor,
  contrast,
  defaultAt,
  formatSlider,
  isTokenValue,
  kindReads,
  layoutDecls,
  layoutTokensCss,
  mixOklab,
  normaliseStudio,
  permanentChanges,
  permanentExport,
  ratioToTracks,
  rgbaOf,
  routeCovers,
  sliderToken,
  sliderValue,
  studioCss,
  type GridTokenDef,
} from './studio';
import { LAYOUTS } from '$lib/layout/layouts';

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
    expect(s.pageAccents).toEqual([{ route: '/health', night: '#22ccaa' }]);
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
    expect(layoutDecls('gallery', { '--layout-card-min': '200px' })).not.toContain('--layout-tile-min: var(--layout-card-min)');
  });

  it('gives <Layout> the same style as before when nothing is set', () => {
    for (const [name, def] of Object.entries(LAYOUTS)) {
      const before = Object.entries(def.tokens ?? {}).map(([k, v]) => `${k}: ${v}`);
      expect(layoutDecls(name as keyof typeof LAYOUTS, undefined)).toEqual(before);
    }
    expect(layoutDecls('gallery', { '--layout-rail': '200px; color: red' } as never)).not.toContain('color');
  });
});

describe('design studio controls', () => {
  const sheet = (file: string) => readFileSync(file, 'utf8');
  const declared = (css: string, name: string) => css.match(new RegExp(`^\\s*${name}:\\s*([^;]+);`, 'm'))?.[1].trim();

  it('has exactly one control per token, and every token is valid at its default', () => {
    expect(new Set(GRID_TOKEN_NAMES).size).toBe(GRID_TOKENS.length);
    for (const t of GRID_TOKENS as readonly GridTokenDef[]) {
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
    for (const t of GRID_TOKENS as readonly GridTokenDef[]) {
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

