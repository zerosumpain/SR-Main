import { describe, expect, it } from 'vitest';
import { DEFAULT_HERO_VIEW, HERO_VIEW_COOKIE, chooseHeroView, heroViewCookie, parseHeroView, storedChoice } from './view-choice';

describe('parseHeroView', () => {
  it('accepts the four views and nothing else', () => {
    expect(parseHeroView('posters')).toBe('posters');
    expect(parseHeroView('sentence')).toBe('sentence');
    expect(parseHeroView('place')).toBe('place');
    expect(parseHeroView(' notes ')).toBe('notes');
    // Whatever a visitor or an old build left in the cookie falls back to the default.
    for (const bad of [null, undefined, '', 'Place', 'auto', 'map', 'notes;', 'place; Path=/', '%70lace', '__proto__', 'toString']) {
      expect(parseHeroView(bad)).toBeNull();
    }
  });
});

describe('heroViewCookie', () => {
  it('keeps a choice for a year, site-wide and Lax', () => {
    expect(heroViewCookie('place')).toBe(`${HERO_VIEW_COOKIE}=place; Max-Age=31536000; Path=/; SameSite=Lax; Secure`);
  });

  it('forgets the choice with an expired empty cookie', () => {
    expect(heroViewCookie(null)).toBe(`${HERO_VIEW_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax; Secure`);
  });

  it('drops Secure over plain http, where a browser would refuse the cookie', () => {
    expect(heroViewCookie('notes', false)).not.toContain('Secure');
  });
});

describe('chooseHeroView', () => {
  it('falls back to the posters', () => {
    expect(DEFAULT_HERO_VIEW).toBe('posters');
    expect(chooseHeroView({})).toEqual({ view: 'posters', auto: 'posters', source: 'auto' });
  });

  it('prefers the visitor’s cookie to the default', () => {
    expect(chooseHeroView({ cookie: 'place' })).toEqual({ view: 'place', auto: 'posters', source: 'cookie' });
  });

  it('prefers a ?view= link to both, and ignores a bad one', () => {
    expect(chooseHeroView({ query: 'sentence', cookie: 'place' }).view).toBe('sentence');
    expect(chooseHeroView({ query: 'sentence', cookie: 'place' }).source).toBe('query');
    expect(chooseHeroView({ query: 'nope', cookie: 'place' }).view).toBe('place');
    expect(chooseHeroView({ query: 'nope', cookie: 'junk' }).source).toBe('auto');
  });
});

describe('storedChoice', () => {
  it('stores a view other than the default, and forgets the default', () => {
    expect(storedChoice('place')).toBe('place');
    expect(storedChoice('sentence')).toBe('sentence');
    expect(storedChoice('notes')).toBe('notes');
    expect(storedChoice('posters')).toBeNull();
  });
});
