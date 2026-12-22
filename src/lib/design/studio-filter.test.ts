import { describe, expect, it } from 'vitest';
import { routeFor } from './studio-filter';

describe('the page in the preview', () => {
  const routes = ['/', '/blog', '/blog/[slug]', '/blog/tag/[tag]', '/news/[source]/[id]', '/docs/[...path]', '/trips/[id]/places', '/a/[[lang]]/b'];

  it('finds the report route for a followed link', () => {
    expect(routeFor('/blog', routes)).toBe('/blog');
    expect(routeFor('/blog/', routes)).toBe('/blog');
    expect(routeFor('/blog/a-post', routes)).toBe('/blog/[slug]');
    expect(routeFor('/blog/tag/svelte', routes)).toBe('/blog/tag/[tag]');
    expect(routeFor('/news/bbc/42', routes)).toBe('/news/[source]/[id]');
    expect(routeFor('/docs/one/two', routes)).toBe('/docs/[...path]');
    expect(routeFor('/trips/7/places', routes)).toBe('/trips/[id]/places');
    expect(routeFor('/a/en/b', routes)).toBe('/a/[[lang]]/b');
    expect(routeFor('/a/b', routes)).toBe('/a/[[lang]]/b');
    expect(routeFor('/nowhere/at/all', routes)).toBeNull();
    expect(routeFor('/trips/7', routes)).toBeNull();
  });
});
