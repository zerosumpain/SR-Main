import { describe, expect, it } from 'vitest';
import { sayColour, specificity, splitTop, tokensIn } from './inspect';

describe('reading selectors', () => {
  it('splits a list only at the top', () => {
    expect(splitTop(':is(.a, .b) c, [x="1,2"], d')).toEqual([':is(.a, .b) c', '[x="1,2"]', 'd']);
  });
  it('weighs ids, classes and types as a browser does', () => {
    const w = (a: number, b: number, c: number) => a * 1e6 + b * 1e3 + c;
    expect(specificity('h1')).toBe(w(0, 0, 1));
    expect(specificity('.a.b > p:hover')).toBe(w(0, 3, 1));
    expect(specificity('#x [data-y="z"] li::before')).toBe(w(1, 1, 2));
    expect(specificity(':is(.sr-page, .sr-portal) :is(.cta, #q)')).toBe(w(1, 1, 0));
    expect(specificity(':where(.sr-page) .a:not(.b, p)')).toBe(w(0, 2, 0));
    expect(specificity(':root:root:root')).toBe(w(0, 3, 0));
    expect(specificity('.md\\:flex')).toBe(w(0, 1, 0));
  });
});

describe('saying values', () => {
  it('names a colour by its hex and strength', () => {
    expect(sayColour('rgb(224, 123, 42)')).toBe('#e07b2a');
    expect(sayColour('rgba(26, 16, 8, 0.5)')).toBe('#1a1008 at 50%');
  });
  it('finds the tokens in a value', () => {
    expect(tokensIn('calc(var(--a) * var( --b-c, 2px))')).toEqual(['--a', '--b-c']);
  });
});
