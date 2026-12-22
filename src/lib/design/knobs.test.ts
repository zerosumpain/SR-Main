import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KNOB_CONTROLS, KNOB_GROUPS, KNOB_PRESETS, controlForToken, knobNow, sayKnob, setKnobs } from './controls';
import { studioCss } from './css';
import { CONTROL_TRACKING, DURATIONS, KNOBS, LABEL_TRACKING, cleanKnob, cleanKnobs, knobCss, knobTokens, type KnobDef, type KnobId, type KnobValues } from './knobs';
import { emptyLayer, normaliseStudio } from './model';
import { LOOKS } from './themes';

const DEFS = KNOBS as readonly KnobDef[];
const read = (f: string) => readFileSync(f, 'utf8');
const SYSTEM = read('src/lib/styles/sr-system.css');
const TOKENS = read('src/lib/styles/sr-tokens.css');
const APP = read('src/app.css');
const declared = (css: string, name: string) => css.match(new RegExp(`^\\s*${name}:\\s*([^;]+);`, 'm'))?.[1].trim();

describe('a knob', () => {
  it('takes a number in range or a listed choice, and nothing else', () => {
    expect(cleanKnob('corners', 8)).toBe(8);
    for (const bad of ['8px', '8; } body { display: none', 25, -1, Number.NaN, Infinity, null, {}]) expect(cleanKnob('corners', bad)).toBeUndefined();
    expect(cleanKnob('cardStyle', 'raised')).toBe('raised');
    for (const bad of ['Raised', 'raised; }', '</style>', 'constructor', 1]) expect(cleanKnob('cardStyle', bad)).toBeUndefined();
    expect(cleanKnob('nope', 1)).toBeUndefined();
    expect(cleanKnobs({ corners: 6, cardStyle: 'url(x)', evil: '}' }, false)).toEqual({ corners: 6 });
  });

  it('writes nothing at its stock value, and something either side of it', () => {
    for (const k of DEFS) {
      expect(knobCss({ [k.id]: k.stock }), k.id).toEqual({ root: [], themed: [], rules: [] });
      if (k.id === 'lineStrength') continue; // written with the palette's lines
      for (const v of k.kind === 'number' ? [k.min, k.max].filter((x) => x !== k.stock) : k.options.filter((o) => o !== k.stock)) {
        const c = knobCss({ [k.id]: v });
        expect([...c.root, ...c.themed, ...c.rules].length, `${k.id} ${v}`).toBeGreaterThan(0);
        // A rule is whole, so one knob can never swallow the next.
        for (const r of c.rules) expect(r.split('{').length, r).toBe(r.split('}').length);
        for (const d of [...c.root, ...c.themed]) expect(d, d).toMatch(/^--[\w-]+: [^{}<]+$/);
      }
    }
  });

  it('is dropped at its stock sitewide, but kept on a section to undo the site', () => {
    const s = normaliseStudio({ v: 2, knobs: { corners: 0, density: 0.8 }, scopes: [{ route: '/blog', exact: false, knobs: { density: 1 } }] });
    expect(s.knobs).toEqual({ density: 0.8 });
    expect(s.scopes[0].knobs).toEqual({ density: 1 });
    expect(studioCss(s, '/')).toContain('--density: 0.8');
    expect(studioCss(s, '/blog')).toBe('');
  });

  it('writes a value that names a colour on every ground', () => {
    const css = studioCss(normaliseStudio({ knobs: { cardStyle: 'filled' } }), '/');
    expect(css.match(/--card-fill: var\(--card-bg\)/g)).toHaveLength(2);
    expect(css).toMatch(/html \.sr-dark[\s\S]*--card-fill/);
    // No knob names a colour token in the block that is only written once.
    for (const k of DEFS) {
      for (const v of k.kind === 'number' ? [k.max] : k.options) {
        for (const d of knobCss({ [k.id]: v } as KnobValues).root) expect(d, k.id).not.toMatch(/var\(--(?:bg|text|surface|line|accent|card-bg|on-ink|chrome)/);
      }
    }
  });

  it('keeps buttons tall enough for a finger however dense the page is', () => {
    expect(studioCss(normaliseStudio({ knobs: { density: 0.6 } }), '/')).toContain('@media (pointer: coarse) { :root:root { --density-control: 1; } }');
  });
});

describe('the sheets', () => {
  it('declare the stock value of every token a knob moves', () => {
    const stock: Record<string, string> = {
      '--radius-card': '0px', '--radius-control': '0px', '--radius-field': '0px', '--card-edge': '3px', '--border-w': '1px', '--control-w': '1px',
      '--density': '1', '--density-control': '1', '--opener': '1', '--opener-title': '1', '--focus-w': '2px', '--label-track': '1',
      '--case-title': 'uppercase', '--case-label': 'uppercase', '--case-control': 'uppercase', '--link-line': 'none',
    };
    for (const [name, v] of Object.entries(stock)) expect(declared(SYSTEM, name), name).toBe(v);
    for (const [name, v] of Object.entries({ ...LABEL_TRACKING, ...CONTROL_TRACKING })) expect(declared(TOKENS, name), name).toBe(`${v}em`);
    for (const [name, ms] of Object.entries(DURATIONS)) expect(declared(TOKENS, name), name).toBe(`${ms}ms`);
    // Shadow strength multiplies these.
    expect(declared(APP, '--elev-frame')).toBe('0 18px 40px -32px rgba(26, 16, 8, 0.6)');
    expect(declared(APP, '--elev-pop')).toBe('0 1px 2px rgba(26, 16, 8, 0.05), 0 12px 28px -18px rgba(26, 16, 8, 0.45)');
  });

  it('read every token a knob writes: no control moves nothing', () => {
    const files: string[] = [];
    const walk = (d: string) => readdirSync(d).forEach((e) => (statSync(join(d, e)).isDirectory() ? walk(join(d, e)) : /\.(svelte|css)$/.test(e) && files.push(join(d, e))));
    walk('src/lib');
    walk('src/routes');
    const css = APP + files.map(read).join('\n') + DEFS.flatMap((k) => (k.kind === 'number' ? [k.max] : k.options).flatMap((v) => knobCss({ [k.id]: v } as KnobValues).rules)).join('\n');
    for (const k of DEFS) for (const t of knobTokens(k.id as KnobId)) expect(css.includes(`var(${t}`), `${k.id}: ${t}`).toBe(true);
  });

  it('give each colour a stock fallback where they read it', () => {
    for (const t of ['--card-fill', '--card-line', '--card-shadow', '--cta-bg', '--cta-ink', '--cta-line', '--btn-bg', '--btn-line']) {
      expect(SYSTEM, t).toContain(`var(${t}, `);
      expect(SYSTEM, t).not.toContain(`var(${t})`);
    }
  });
});

describe('the controls', () => {
  it('have words, a place and a way to read every value', () => {
    expect(KNOB_CONTROLS).toHaveLength(KNOBS.length);
    for (const k of KNOB_CONTROLS) {
      for (const f of ['label', 'help', 'reach', 'words'] as const) expect(k[f], `${k.id} ${f}`).toBeTruthy();
      expect(KNOB_GROUPS[k.section] as readonly string[]).toContain(k.group);
      if (k.kind === 'choice') expect(Object.keys(k.names ?? {})).toEqual(k.options);
      else for (const v of [k.min, k.stock, k.max]) expect(sayKnob(k.id, v)).toBeTruthy();
    }
  });

  it('offer presets and looks that are all valid, the first being the stock', () => {
    for (const [group, list] of Object.entries(KNOB_PRESETS)) {
      for (const p of list) expect(cleanKnobs(p.knobs, true), `${group} ${p.name}`).toEqual(p.knobs);
      expect(cleanKnobs(list[0].knobs, false), group).toEqual({});
    }
    for (const l of LOOKS) if (l.knobs) expect(cleanKnobs(l.knobs, false), l.id).toEqual(l.knobs);
  });

  it('clear what would show anyway', () => {
    const l = emptyLayer();
    setKnobs(l, { corners: 8, density: 1 });
    expect(l.knobs).toEqual({ corners: 8 });
    setKnobs(l, { corners: 0 }, { corners: 12 });
    expect(l.knobs).toEqual({ corners: 0 });
    expect(knobNow('corners', {}, { corners: 12 })).toBe(12);
    expect(knobNow('cardStyle', {})).toBe('outlined');
  });

  it('can be found from the token they move', () => {
    expect(controlForToken('--radius-card')).toEqual({ kind: 'knob', id: 'corners' });
    expect(controlForToken('--tile-gap')).toEqual({ kind: 'grid', id: '--tile-gap' });
    expect(controlForToken('--fs-label')).toEqual({ kind: 'scale', id: 'labels' });
    expect(controlForToken('--nope')).toBeNull();
  });
});
