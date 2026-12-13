import { describe, expect, it } from 'vitest';
import { accentFor, contrast, isTokenValue, kindReads, layoutTokensCss, normaliseStudio, ratioToTracks, routeCovers, studioCss } from './studio';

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
});
