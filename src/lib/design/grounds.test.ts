import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GROUNDS, PAINTS, ROLES } from '$lib/now/palette';
import { SECTION_GROUND, groundFor } from './grounds';

const css = readFileSync('src/lib/styles/sr-grounds.css', 'utf8');

describe('groundFor', () => {
  it('gives a section and everything under it its colour', () => {
    expect(groundFor('/blog')).toBe('orange');
    expect(groundFor('/blog/a-post/')).toBe('orange');
    expect(groundFor('/admin/estate/design-system')).toBe('petrol');
  });
  it('lets the longest address win', () => {
    expect(groundFor('/home/voice')).toBe('olive');
    expect(groundFor('/jkai/daydreams/watches')).toBe('olive');
    expect(groundFor('/admin/content/hero')).toBe('orange');
  });
  it('matches whole parts of an address, and nothing it does not know', () => {
    for (const p of ['/', '', '/homework', '/jkai/chat', '/constructor', '/projectsx']) expect(groundFor(p)).toBeNull();
  });
  it('names only grounds there are', () => {
    for (const g of Object.values(SECTION_GROUND)) expect(GROUNDS).toContain(g);
  });
});

describe('sr-grounds.css', () => {
  it('sets every role on every ground, and every paint', () => {
    for (const g of GROUNDS) {
      const rule = css.split(`[data-ground='${g}'] {`)[1]?.split('}')[0] ?? '';
      for (const r of ROLES) expect(rule, `${g} has no --p-${r}`).toContain(`--p-${r}:`);
    }
    for (const c of PAINTS) expect(css).toContain(`--c-${c}:`);
  });
  it('types no colour of its own', () => {
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i);
  });
});
