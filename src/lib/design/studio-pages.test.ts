import { describe, expect, it } from 'vitest';
import report from './system-report.json';
import ownership from '../../../docs/module-ownership.json';
import { baseName, buildPicker, exclusion, pageNames, requestedPage, servedBy, type OwnedPaths } from './studio-pages';

const routes = (report as { pages: { route: string }[] }).pages.map((p) => p.route);
const modules = (ownership as { modules: OwnedPaths[] }).modules;
const names = pageNames(routes);

describe('page names', () => {
  it('gives every page in the report its own name', () => {
    const seen = new Map<string, string>();
    for (const r of routes) {
      expect(seen.get(names[r]), `${r} and ${seen.get(names[r])} are both "${names[r]}"`).toBeUndefined();
      seen.set(names[r], r);
    }
  });

  it("uses the nav's names, with the section for context", () => {
    expect(baseName('/')).toBe('Home page');
    expect(baseName('/home')).toBe('House · Now');
    expect(baseName('/home/wishlist')).toBe('House · Wish list');
    expect(baseName('/home/people/forecast')).toBe('House · People · Forecast');
    expect(baseName('/jkai/daydreams/impact')).toBe('Daydreams · Impact');
    expect(baseName('/projects/engine-room/daydream/impact')).toBe('Projects · Engine room · Daydream · Impact');
    expect(baseName('/blog/[slug]')).toBe('Writing · One post');
    expect(baseName('/research/[id]/desk')).toBe("Research · One run's desk");
    expect(baseName('/tos')).toBe('Terms of service');
    // These two were both "App".
    expect(baseName('/app')).not.toBe(baseName('/welcome/app'));
  });

  it('says which path when two names would still be the same', () => {
    const n = pageNames(['/a/x', '/b/x', '/c']);
    expect(new Set(Object.values(n)).size).toBe(3);
  });
});

describe('the picker', () => {
  const samples = Object.fromEntries(routes.filter((r) => r.includes('[')).map((r) => [r, r.replace(/\[[^\]]+\]/g, 'x')]));

  it('lists every page in the report the preview can show', () => {
    const { entries, left } = buildPicker(routes, samples, modules);
    const listed = new Set(entries.map((e) => e.route));
    for (const r of routes) {
      if (exclusion(r, modules)) expect(listed.has(r), r).toBe(false);
      else expect(listed.has(r), r).toBe(true);
    }
    expect(entries.length + left.length).toBe(routes.length);
    expect(new Set(entries.map((e) => e.name)).size).toBe(entries.length);
  });

  it('previews a dynamic page with a real item, and leaves it out when there is none', () => {
    const { entries, left } = buildPicker(routes, { '/blog/[slug]': '/blog/a-post' }, modules);
    expect(entries.find((e) => e.route === '/blog/[slug]')?.path).toBe('/blog/a-post');
    expect(left.find((l) => l.route === '/trips/[id]')?.why).toBe('no-item');
  });

  it('leaves out admin, private links and pages another app serves', () => {
    expect(exclusion('/admin/estate', modules)).toBe('framing');
    expect(exclusion('/login', modules)).toBe('framing');
    expect(exclusion('/welcome/[code]', modules)).toBe('private');
    expect(servedBy('/projects/hex', modules)).toBe('hex');
    expect(exclusion('/projects/hex', modules)).toBe('app');
    // jkai Core serves /jkai but not the pages this site kept.
    expect(servedBy('/jkai/notes', modules)).toBeNull();
    expect(servedBy('/projects', modules)).toBeNull();
  });
});

describe('the page a link to the studio asks for', () => {
  const ask = (raw: string | null) => requestedPage(raw, routes, modules, names);

  it('matches a path to its route, keeping the item', () => {
    expect(ask('/projects')).toEqual({ route: '/projects', path: '/projects' });
    expect(ask('/blog/a-post/')).toEqual({ route: '/blog/[slug]', path: '/blog/a-post' });
    expect(ask('/news/hn/123?x=1#y')).toEqual({ route: '/news/[source]/[id]', path: '/news/hn/123' });
    expect(ask(null)).toBeNull();
    expect(ask('')).toBeNull();
  });

  it('refuses anything that is not a page on this site, and says why', () => {
    for (const bad of ['https://evil.example/x', '//evil.example/x', '/\\evil.example', 'javascript:alert(1)', 'projects']) {
      expect(ask(bad)).toHaveProperty('error');
    }
    expect((ask('/admin/estate') as { error: string }).error).toMatch(/cannot be shown in the preview/);
    expect((ask('/no/such/page') as { error: string }).error).toMatch(/not a page the studio knows/);
  });
});
