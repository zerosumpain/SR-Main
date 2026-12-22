import { describe, expect, it, vi } from 'vitest';

const blog = vi.hoisted(() => ({ published: ['hello', 'shown'], down: false }));
vi.mock('$lib/blog', () => ({
  getPostBySlug: async (slug: string) => {
    if (blog.down) throw new Error('no database');
    return blog.published.includes(slug) ? { slug } : null;
  },
  getPostsByTag: async (tag: string) => (tag === 'data' ? [{ slug: 'hello' }] : []),
}));

import { EMPTY_STUDIO, normaliseStudio } from './model';
import { pageOpens, publicSheet, publicStudio } from './public.server';
import { studioCss } from './css';

// The routes are the real design report's: an address it does not have (a
// built project, a shared chat) is the case that once went out to everyone.
const accent = (night: string) => ({ accent: { night } });
const s = normaliseStudio({
  ...accent('#111111'),
  scheme: 'slate',
  updatedAt: '2026-12-13T10:00:00.000Z',
  scopes: [
    { route: '/blog', exact: false, ...accent('#222222') },
    { route: '/blog/a-secret-draft', exact: true, ...accent('#333333') },
    { route: '/blog/shown', exact: true, ...accent('#3a3a3a') },
    { route: '/drive', exact: false, ...accent('#444444') },
    { route: '/health', exact: false, ...accent('#555555') },
    { route: '/jkai', exact: false, ...accent('#666666') },
    { route: '/trips/a-trip', exact: true, ...accent('#777777') },
    { route: '/projects/my-private-build', exact: true, ...accent('#888888') },
    { route: '/projects/spine/hidden', exact: false, ...accent('#999999') },
    { route: '/jkai/shared/abc123token', exact: true, ...accent('#aaaaaa') },
    { route: '/jkai/canvas/family-thing', exact: true, ...accent('#bbbbbb') },
    { route: '/deepdive', exact: false, ...accent('#cccccc') },
  ],
  pageLayouts: { '/blog': 'reader', '/drive': 'gallery', '/news': 'gallery', '/projects/my-private-build': 'gallery' },
});
const at = (path: string, reach: string[] = [], id: string | null = path, params = {}) =>
  publicStudio(s, reach, { path: () => path, opens: () => pageOpens(id, params) });
const post = (slug: string) => at(`/blog/${slug}`, [], '/blog/[slug]', { slug });
const OPEN = ['/blog', '/deepdive'];
const routesOf = async (v: ReturnType<typeof at>) => (await v).scopes.map((x) => x.route);

describe('what a visitor is sent', () => {
  it('names no page they cannot open, no item, and not when it was saved', async () => {
    const v = await at('/');
    const sent = JSON.stringify(v);
    for (const word of ['secret-draft', 'shown', 'a-trip', 'private-build', 'spine', 'abc123token', 'family-thing', '/jkai', '/drive', '/health', '/news', 'updatedAt', 'slate']) expect(sent, word).not.toContain(word);
    // /deepdive stays: a shared run under it is public and wears it.
    expect(v.scopes.map((x) => x.route)).toEqual(OPEN);
    expect(v.pageLayouts).toEqual({ '/blog': 'reader' });
  });

  it('still draws every page they can open exactly as the owner sees it', async () => {
    for (const [route, path] of [['/', '/'], ['/blog', '/blog'], ['/rambler', '/rambler'], ['/projects', '/projects']]) {
      expect(studioCss(await at(path), route, path), path).toBe(studioCss(s, route, path));
    }
    for (const slug of ['hello', 'shown']) expect(studioCss(await post(slug), '/blog/[slug]', `/blog/${slug}`), slug).toBe(studioCss(s, '/blog/[slug]', `/blog/${slug}`));
  });

  it('sends one item its own layer on its own page alone', async () => {
    expect(await routesOf(post('hello'))).toEqual(OPEN);
    expect(await routesOf(post('shown'))).toEqual(['/blog', '/blog/shown', '/deepdive']);
  });

  it('does not confirm a guessed address with its 404', async () => {
    expect(await post('a-secret-draft')).toEqual(await post('no-such-post'));
    expect(await routesOf(at('/projects/my-private-build', [], null))).toEqual(OPEN);
    blog.down = true;
    expect(await routesOf(post('shown'))).toEqual(OPEN);
    blog.down = false;
  });

  it('adds what a member’s permissions open, and nothing beside it', async () => {
    const v = await at('/health', ['/health']);
    expect(v.scopes.map((x) => x.route)).toEqual(['/blog', '/health', '/deepdive']);
    expect(studioCss(v, '/health/sleep')).toBe(studioCss(s, '/health/sleep'));
    expect(await routesOf(at('/jkai/notes', ['/jkai/notes']))).toEqual(['/blog', '/jkai', '/deepdive']);
  });

  it('reads the address only when an item has a layer, so other visits keep the layout cached', async () => {
    let reads = 0;
    const page = { path: () => (reads++, '/'), opens: async () => (reads++, true) };
    await publicStudio({ ...s, scopes: s.scopes.filter((x) => ['/blog', '/jkai', '/drive'].includes(x.route)) }, [], page);
    expect(reads).toBe(0);
  });
});

describe('whether a page opens', () => {
  it('is yes for a fixed page, a published post or a used tag, and no for the rest', async () => {
    expect(await pageOpens('/rambler', {})).toBe(true);
    expect(await pageOpens('/blog/[slug]', { slug: 'hello' })).toBe(true);
    expect(await pageOpens('/blog/tag/[tag]', { tag: 'data' })).toBe(true);
    for (const [id, params] of [[null, {}], ['/blog/[slug]', { slug: 'a-secret-draft' }], ['/blog/tag/[tag]', { tag: 'secret' }], ['/follow/[token]', { token: 'x' }]] as const) expect(await pageOpens(id, params), String(id)).toBe(false);
  });
});

describe('the sheet other apps link', () => {
  it('is CSS for that page, and only that', () => {
    expect(publicSheet(s, '/health/today')).toContain('--accent: #555555');
    expect(publicSheet(s, '/elsewhere')).toContain('--accent: #111111');
    for (const path of ['/', '/health', '/blog/a-secret-draft']) expect(publicSheet(s, path)).not.toMatch(/\/blog|\/health|scopes|route|slate/);
  });

  it('does not say whether an item exists', () => {
    for (const [item, other] of [['/blog/a-secret-draft', '/blog/anything'], ['/jkai/canvas/family-thing', '/jkai/canvas/anything'], ['/projects/my-private-build', '/projects/anything']]) {
      expect(publicSheet(s, item), item).toBe(publicSheet(s, other));
    }
  });

  it('answers a bad address with the sitewide design, and stock with nothing', () => {
    for (const bad of [null, '', 'x', '/a b', '/<script>', `/${'a'.repeat(300)}`]) expect(publicSheet(s, bad), String(bad)).toContain('--accent: #111111');
    expect(publicSheet(EMPTY_STUDIO, '/jkai')).toBe('');
  });
});
