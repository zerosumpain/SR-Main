import { describe, expect, it } from 'vitest';
import { HOME_REPOS, pathOfRouteFile, repoOf, separateProjectPaths, surfaceForPath, surfaces } from './surfaces.server';

describe('the register', () => {
  it('has one row per surface, each with a repository', () => {
    const ids = surfaces().map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(surfaces().every((s) => s.repo && s.title)).toBe(true);
    expect(ids).toEqual(expect.arrayContaining(['/', '/drive', '/projects/national-curriculum', '/projects/spend', 'phone:today', 'integration:github']));
  });

  it('knows the repository of every project that is its own app', () => {
    // A new project served from home belongs in HOME_REPOS: a yes to an idea
    // about it is sent to that repository, and SR-Main would be the wrong one.
    expect(separateProjectPaths().filter((p) => repoOf(p) === 'SR-Main')).toEqual([]);
    expect(Object.keys(HOME_REPOS).filter((p) => !surfaces().some((s) => s.id === p))).toEqual([]);
  });

  it('follows the router’s exceptions: daydream pages under /jkai are Main’s', () => {
    expect([repoOf('/jkai'), repoOf('/jkai/daydreams'), repoOf('/jkai/canvas')]).toEqual(['SR-Jkai-Core', 'SR-Main', 'SR-Workflows']);
  });
});

describe('placing a path', () => {
  it('takes the longest prefix, and gives the front page only itself', () => {
    expect(surfaceForPath('/projects/national-curriculum/overlap#x')?.id).toBe('/projects/national-curriculum');
    expect(surfaceForPath('/')?.id).toBe('/');
    expect(surfaceForPath('/login')).toBeNull();
  });
  it('reads the page out of a route file', () => {
    expect(pathOfRouteFile('src/routes/(app)/home/people/[id]/+page.svelte')).toBe('/home/people');
    expect(pathOfRouteFile('src/routes/+page.svelte')).toBe('/');
    expect(pathOfRouteFile('src/routes/api/x/+server.ts')).toBeNull();
  });
});
