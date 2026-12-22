import { describe, expect, it } from 'vitest';
import { DEFAULT_PROJECTS_VIEW, PROJECTS_VIEWS, chooseProjectsView, parseProjectsView } from './view-choice';

describe('parseProjectsView', () => {
  it('accepts the four views and nothing else', () => {
    for (const v of PROJECTS_VIEWS) expect(parseProjectsView(v)).toBe(v);
    for (const bad of [null, undefined, '', 'Place', ' notes', 'auto', 'map', '__proto__', 'toString', 0, {}, ['place']]) {
      expect(parseProjectsView(bad)).toBeNull();
    }
  });

  it('starts from the posters', () => {
    expect(DEFAULT_PROJECTS_VIEW).toBe('posters');
  });
});

describe('chooseProjectsView', () => {
  it('draws the saved view for everyone', () => {
    expect(chooseProjectsView({ saved: 'posters', owner: false })).toBe('posters');
    expect(chooseProjectsView({ saved: 'place', owner: false })).toBe('place');
    expect(chooseProjectsView({ saved: 'place', owner: true })).toBe('place');
  });

  it('lets the owner alone look at another by link, and ignores a bad one', () => {
    expect(chooseProjectsView({ saved: 'posters', query: 'notes', owner: true })).toBe('notes');
    expect(chooseProjectsView({ saved: 'posters', query: 'notes', owner: false })).toBe('posters');
    expect(chooseProjectsView({ saved: 'place', query: 'nope', owner: true })).toBe('place');
  });
});
