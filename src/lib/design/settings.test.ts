import { describe, expect, it } from 'vitest';
import { diffStudio, lookOf, sayChanges, type Names } from './diff';
import { cssFile, importDesign, studioFile, tokenPath, tokensFile } from './exchange';
import { KNOB_IDS } from './knobs';
import { EMPTY_STUDIO, GRID_TOKEN_NAMES, SCALE_IDS, emptyLayer, layerIsEmpty, normaliseStudio, type StudioSettings } from './model';
import { SETTINGS, findSettings, putSetting, settingById, settingForToken, settingNow, type Setting, type SettingValue } from './settings';
import { cleanCounts, sayFamily, totalOf } from './score';
import { LOOKS, SCHEMES } from './themes';

const names: Names = { scope: (sc) => (sc.route === '/projects' ? 'Projects' : sc.route), page: (r) => (r === '/' ? 'Home page' : r), layout: (l) => l };
const stock = (): StudioSettings => normaliseStudio({});
/** A value this setting can take that is not its stock. */
const other = (s: Setting): SettingValue => (s.kind === 'colour' ? '#123456' : s.kind === 'choice' ? s.options.find((o) => o.value !== s.stock)!.value : s.stock === s.max ? s.min : s.max);

describe('the list of settings', () => {
  it('has every setting a layer can hold, once', () => {
    const ids = SETTINGS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of [...KNOB_IDS, ...SCALE_IDS, ...GRID_TOKEN_NAMES]) expect(ids).toContain(id);
  });

  it('writes, survives the validator, reads back and clears, each one alone', () => {
    for (const s of SETTINGS) {
      const l = stock();
      putSetting(s, l, other(s));
      const kept = normaliseStudio(l);
      expect(s.read(kept), s.id).toBe(other(s));
      putSetting(s, kept, s.stock === '' ? undefined : s.stock);
      expect(layerIsEmpty(normaliseStudio(kept)), s.id).toBe(true);
    }
  });

  it('keeps the stock on a section only where the site says otherwise', () => {
    const s = settingById('headings')!;
    const site = { ...emptyLayer(), scales: { headings: 1.1 } };
    const section = emptyLayer();
    putSetting(s, section, 100, site);
    expect(section.scales.headings).toBe(1);
    putSetting(s, section, 110, site);
    expect(section.scales.headings).toBeUndefined();
    expect(settingNow(s, section, site)).toBe(110);
  });

  it('is found by the words someone would type', () => {
    const first = (q: string) => findSettings(q).map((s) => s.id);
    expect(first('rounded')).toContain('corners');
    expect(first('background dark')).toContain('palette.ground.night');
    expect(first('line height')).toContain('leading');
    expect(first('bold')).toContain('weight');
    expect(first('zzz')).toEqual([]);
  });
});

describe('from a token to its setting', () => {
  it('knows the ground', () => {
    expect(settingForToken('--accent', 'night')?.id).toBe('accent.night');
    expect(settingForToken('--text-muted', 'day')?.id).toBe('palette.ink.day');
    expect(settingForToken('--fs-title-section', 'day')?.id).toBe('headings');
    expect(settingForToken('--radius-card', 'day')?.id).toBe('corners');
    expect(settingForToken('--tile-gap', 'day')?.id).toBe('--tile-gap');
    expect(settingForToken('--made-up', 'day')).toBeUndefined();
  });
});

describe('what changed, in words', () => {
  const made = (fn: (s: StudioSettings) => void) => {
    const s = stock();
    fn(s);
    return normaliseStudio(s);
  };

  it('is nothing between a design and itself', () => {
    expect(diffStudio(EMPTY_STUDIO, stock(), names)).toEqual([]);
  });

  it('names the place, the setting and both values', () => {
    const to = made((s) => {
      s.scales.headings = 1.1;
      s.scopes.push({ ...emptyLayer(), route: '/projects', exact: false, knobs: { cardStyle: 'raised' } });
      s.pageLayouts['/'] = 'gallery';
      s.layoutTokens.gallery = { '--tile-gap': '20px' };
      s.mode = 'day';
    });
    const lines = diffStudio(stock(), to, names).map((c) => `${c.where}: ${c.label}, ${c.from} to ${c.to}`);
    expect(lines).toEqual([
      'Every page: Headings and big numbers, As designed to 110%',
      'Every page: First visit, Dark to Light',
      'Projects: Card style, the same as the rest of the site to Raised',
      'gallery pages: Space between cards, the same as every page to 20 px',
      'Home page: Page layout, its usual layout to gallery',
    ]);
    expect(sayChanges(diffStudio(stock(), to, names), 1)).toBe('Headings and big numbers as designed to 110%; and 4 more');
  });

  it('says a colour scheme in one line', () => {
    const slate = SCHEMES.find((s) => s.id === 'slate')!;
    const to = made((s) => Object.assign(s, { palette: { day: slate.day, night: slate.night }, accent: slate.accent, second: slate.second, scheme: 'slate' }));
    const d = diffStudio(stock(), to, names);
    expect(d.map((c) => [c.label, c.from, c.to])).toEqual([['Colour scheme', 'Paper and ember', 'Slate']]);
  });

  it('puts any one line back, and all of them give the first design', () => {
    const from = made((s) => {
      s.knobs.corners = 4;
      s.scopes.push({ ...emptyLayer(), route: '/blog', exact: true, accent: { day: '#112233' } });
    });
    const to = made((s) => {
      s.knobs.density = 0.8;
      s.palette = { night: { ground: '#000000' } };
      s.scopes.push({ ...emptyLayer(), route: '/projects', exact: false, scales: { room: 1.2 } });
      s.pageLayouts['/'] = 'gallery';
      s.layoutTokens.gallery = { '--tile-gap': '20px' };
      s.mode = 'day';
    });
    const changes = diffStudio(from, to, names);
    for (const c of changes) {
      const one = structuredClone(to);
      c.revert(one);
      expect(diffStudio(from, one, names).map((x) => x.key), c.key).toEqual(changes.filter((x) => x.key !== c.key).map((x) => x.key));
    }
    const all = structuredClone(to);
    for (const c of changes) c.revert(all);
    expect(normaliseStudio(all)).toEqual(from);
  });
});

describe('what is no change', () => {
  it('is an original value set by hand', () => {
    const s = normaliseStudio({ v: 2, palette: { night: { ground: '#14100c' }, day: { ground: '#ede4d4' } }, accent: { day: '#c4570a' }, mode: 'night', grain: 1 });
    expect(diffStudio(stock(), s, names)).toEqual([]);
    expect(lookOf(s)).toBe(lookOf(stock()));
    // The gap that grows with the screen is not the 36 px its slider rests on.
    expect(lookOf(normaliseStudio({ v: 2, tokens: { '--layout-gap': '36px' } }))).not.toBe(lookOf(stock()));
  });

  it('is the order colours were put back in: the scheme has its name again', () => {
    const f = SCHEMES.find((s) => s.id === 'forest')!;
    const on = normaliseStudio({ v: 2, palette: { day: f.day, night: f.night }, accent: f.accent, second: f.second, scheme: 'forest' });
    const s = structuredClone(on);
    putSetting(settingById('palette.ground.night')!, s, undefined);
    const [line, ...more] = diffStudio(on, s, names);
    expect(more).toEqual([]);
    line.revert(s);
    expect(s.scheme).toBe('forest');
    expect(diffStudio(on, s, names)).toEqual([]);
    expect(lookOf(s)).toBe(lookOf(on));
  });

  it('is the order two parts were changed in', () => {
    const a = { ...emptyLayer(), route: '/a', exact: false, grain: 0.5 };
    const b = { ...emptyLayer(), route: '/b', exact: false, grain: 0.5 };
    expect(lookOf({ ...stock(), scopes: [a, b] })).toBe(lookOf({ ...stock(), scopes: [b, a] }));
  });
});

describe('taking a design out and bringing it in', () => {
  const full = normaliseStudio({
    v: 2,
    scheme: 'slate',
    palette: { night: { ground: '#101010' }, day: { ink: '#202020' } },
    accent: { night: '#ff0000' },
    type: { display: 'fraunces', weight: 600, leading: 1.1 },
    scales: { headings: 1.1, labels: 1.1 },
    knobs: { corners: 8, cardStyle: 'raised', density: 0.8 },
    tokens: { '--tile-gap': '20px', '--layout-split-lead': 'minmax(0, 7fr) minmax(0, 3fr)' },
    scopes: [{ route: '/projects', exact: false, knobs: { corners: 0 } }],
    pageLayouts: { '/': 'gallery' },
    layoutTokens: { gallery: { '--tile-gap': '4px' } },
    mode: 'day',
    updatedAt: '2026-12-22T00:00:00.000Z',
  });

  it('gives back the same settings from a studio file', () => {
    const got = importDesign(studioFile(full), stock());
    const { updatedAt: _, ...want } = full;
    expect(got).toMatchObject({ ok: true, what: 'studio file', ignored: [] });
    expect(got.ok && got.settings).toEqual(want);
  });

  it('says which values of a studio file it did not take', () => {
    const file = JSON.stringify({
      kind: 'sr-design-studio/settings',
      settings: { v: 2, knobs: { corners: 99, density: 0.8, madeUp: 3 }, accent: { day: 'red', night: '#ff0000' }, scales: { headings: 1, room: 9 }, scopes: [{ route: '/blog', exact: false, grain: 5, tints: 0.5 }, { route: 'nowhere' }] },
    });
    const got = importDesign(file, stock());
    expect(got.ok && got.ignored.sort()).toEqual(['/blog grain', 'accent.day', 'knobs.corners', 'knobs.madeUp', 'nowhere', 'scales.room']);
    expect(got.ok && got.settings.knobs).toEqual({ density: 0.8 });
  });

  it('gives back every sitewide setting from a design-token file', () => {
    const got = importDesign(tokensFile(full, '/blog', '/blog'), stock());
    expect(got).toMatchObject({ ok: true, ignored: [] });
    if (!got.ok) return;
    for (const s of SETTINGS) expect(s.read(got.settings) ?? s.stock, s.id).toBe(s.read(full) ?? s.stock);
  });

  it('gives each setting a name of its own in the token file', () => {
    const at = SETTINGS.map((s) => tokenPath(s).join('.'));
    expect(new Set(at).size).toBe(at.length);
  });

  it('uses the tokens it knows and lists the ones it does not', () => {
    const file = JSON.stringify({ color: { dark: { background: { $type: 'color', $value: '#000' }, accent: { $value: 'red' } } }, spacing: { 7: { $value: '28px' } }, shape: { 'corners-cards-and-panels': { $value: { value: 6, unit: 'px' } } } });
    const got = importDesign(file, stock());
    expect(got).toMatchObject({ ok: true, used: 2, ignored: ['color.dark.accent', 'spacing.7'] });
    expect(got.ok && got.settings.palette.night?.ground).toBe('#000000');
    expect(got.ok && got.settings.knobs.corners).toBe(6);
  });

  it('refuses what is neither, and never keeps free text', () => {
    for (const bad of ['', 'hello', '[]', '{}', '{"a":{"$value":1}}', '{"kind":"sr-design-studio/settings"}']) expect(importDesign(bad, stock()).ok, bad).toBe(false);
    const got = importDesign(JSON.stringify({ kind: 'sr-design-studio/settings', settings: { accent: { day: 'red;}</style><script>' }, knobs: { corners: '9px}' }, scopes: [{ route: 'javascript:', accent: { day: '#111111' } }] } }), stock());
    expect(got.ok && layerIsEmpty(got.settings) && got.settings.scopes).toEqual([]);
  });

  it('writes CSS that cannot close its comment', () => {
    expect(cssFile(full, '/x', '/x*/body{}').split('*/').length - 1).toBe(1);
  });
});

describe('a page’s score', () => {
  const none = { text: [0, 0], reading: [0, 0], titles: [0, 0], labels: [0, 0], colour: [0, 0], corners: [0, 0], space: [0, 0] } as const;
  it('counts each family the same, and leaves out what is not there', () => {
    expect(totalOf({ ...none, text: [100, 100], titles: [0, 1] } as never)).toBe(50);
    expect(totalOf(none as never)).toBeNull();
  });
  it('says what is left in plain words', () => {
    expect(sayFamily('titles', [3, 89])).toBe('86 of 89 headlines are set on the page itself, so Headings and big numbers does not move them.');
    expect(sayFamily('titles', [2, 2])).toBe('Every headline follows the Headings and big numbers setting.');
  });
  it('stores counts and nothing else', () => {
    expect(cleanCounts(none)).toEqual(none);
    expect(cleanCounts({ ...none, text: [5, 2] })).toBeNull();
    expect(cleanCounts({ ...none, text: ['a', 2] })).toBeNull();
    expect(cleanCounts(null)).toBeNull();
  });
});

it('every look sets only settings the list knows', () => {
  for (const look of LOOKS) for (const id of Object.keys(look.knobs ?? {})) expect(settingById(id), id).toBeDefined();
});
