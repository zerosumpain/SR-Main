import { describe, expect, it } from 'vitest';
import { putLook, putScheme } from './looks';
import { faintParts, sayFaint } from './legible';
import { STUDIO_ROUTE, normaliseStudio } from './model';
import { studioCss, studioSheet } from './css';
import { settingById } from './settings';
import { LOOKS, SCHEMES } from './themes';

const made = (x: object) => normaliseStudio({ v: 2, ...x });
const lines = (x: object) => faintParts(made(x)).map((f) => `${f.scope?.route ?? 'site'} ${sayFaint(f)}`);

describe('what is hard to read', () => {
  it('is nothing in the original, or in any scheme or look the studio offers', () => {
    expect(faintParts(made({}))).toEqual([]);
    for (const sc of SCHEMES) {
      const s = made({});
      putScheme(s, sc, true);
      expect(faintParts(s), sc.id).toEqual([]);
    }
    for (const look of LOOKS) {
      const s = made({});
      putLook(s, look, true, {});
      expect(faintParts(s), look.id).toEqual([]);
    }
  });

  it('is found on both grounds, with the worst called gone', () => {
    const got = faintParts(made({ palette: { night: { ink: '#14100c' }, day: { chromeInk: '#6b5a48' } } }));
    expect(got.map((f) => [f.what, f.ground, f.gone])).toEqual([
      ['Text on the page', 'night', true],
      ['Text on cards', 'night', true],
      // The posters' light words are the bar's, and a light page's reach the dark ones.
      ['Words on petrol posters', 'night', true],
      ['Words on petrol posters', 'day', true],
      ['Words on the top bar', 'day', false],
    ]);
    for (const f of got) expect(settingById(f.setting), f.setting).toBeDefined();
    expect(sayFaint(got[0])).toBe('Text on the page, dark: 1.0 to 1');
  });

  it('counts a part as it is worn: its own colours over the rest of the site', () => {
    // Dark text is fine on the light ground the site set, not on the section's own dark one.
    const site = { palette: { day: { ground: '#ffffff', ink: '#222222' } } };
    expect(lines(site)).toEqual([]);
    expect(lines({ ...site, scopes: [{ route: '/blog', exact: false, palette: { day: { ground: '#202020' } } }] })).toEqual(['/blog Text on the page, light: 1.0 to 1']);
    // A post inside a kind of page with its own ground.
    const kind = { route: '/blog/[slug]', exact: true, palette: { day: { ground: '#c4570a' } } };
    const post = { route: '/blog/a-post', exact: true, accent: { day: '#c4570b' } };
    expect(lines({ scopes: [kind, post] })).toContain('/blog/a-post Links and the highlight colour on the page, light: 1.0 to 1');
  });
});

it('sign-in and the studio keep the original design', () => {
  const s = made({ palette: { night: { ink: '#14100c' } }, type: { display: 'lora' } });
  for (const path of ['/login', '/login/', STUDIO_ROUTE]) expect(studioSheet(s, path), path).toBe('');
  expect(studioCss(s, '/loginish')).not.toBe('');
});
