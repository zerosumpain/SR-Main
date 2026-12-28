import { describe, expect, it } from 'vitest';
import { readSmallApps } from './small-apps';
import { SMALL_APPS } from './small-apps.server';
import { isProjectPublic } from './visibility';

describe('the one-page apps', () => {
  it('takes its card from the page itself', () => {
    const html = '<!doctype html><title>Tea\n timer</title><meta name="description" content="Counts down a brew.">';
    expect(readSmallApps({ './apps/tea-timer.html': html })).toEqual([{ slug: 'tea-timer', title: 'Tea timer', blurb: 'Counts down a brew.', html }]);
  });
  it('is called after its file when it has no title', () => {
    expect(readSmallApps({ './apps/tea-timer.html': '<p>x' })[0]).toMatchObject({ title: 'tea timer', blurb: '' });
  });
  it('cannot take the address of a hand-built page, or one that is no address', () => {
    expect(readSmallApps({ './apps/engine-room.html': '', './apps/Not_One.html': '' })).toEqual([]);
  });
  it('is private until he opens it', () => {
    expect(isProjectPublic({}, 'tea-timer')).toBe(false);
    for (const a of SMALL_APPS) expect(isProjectPublic({}, a.slug)).toBe(false);
  });
});
