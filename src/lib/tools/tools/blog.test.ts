import { beforeEach, describe, expect, it, vi } from 'vitest';
import { blogPosts, blogPostTags } from '$lib/db/schema';

// Tags were accepted and dropped, and a post published from chat had no date
// (found 2026-12-28). A small stand-in for the two tables; nothing real is read.

const h = vi.hoisted(() => ({ post: null as Record<string, unknown> | null, tags: [] as string[] }));

vi.mock('$lib/db', () => {
  const rowsOf = (table: unknown) => (table === blogPostTags ? h.tags.map((tag) => ({ tag })) : h.post ? [h.post] : []);
  const thenable = (rows: unknown[]) => Object.assign(Promise.resolve(rows), { limit: async () => rows, returning: async () => rows });
  const db = {
    select: () => ({ from: (t: unknown) => ({ where: () => thenable(rowsOf(t)) }) }),
    insert: (t: unknown) => ({
      values: (v: Record<string, unknown> | Array<{ tag: string }>) => {
        if (t === blogPostTags) h.tags.push(...(v as Array<{ tag: string }>).map((x) => x.tag));
        else h.post = { id: 7, publishedAt: null, ...(v as Record<string, unknown>) };
        return thenable(rowsOf(t));
      },
    }),
    update: (t: unknown) => ({ set: (v: Record<string, unknown>) => ({ where: () => { if (t === blogPosts && h.post) h.post = { ...h.post, ...v }; return thenable(rowsOf(t)); } }) }),
    delete: () => ({ where: async () => { h.tags = []; } }),
    transaction: (fn: (tx: unknown) => unknown) => fn(db),
  };
  return { db };
});

const { tools } = await import('../registry-internal');
await import('./blog');
const run = (name: string, args: Record<string, unknown>) => tools.find((t) => t.name === name)!.handler(args, { emit: () => {} });

describe('blog tools', () => {
  beforeEach(() => { h.post = null; h.tags = []; });

  it('keeps the tags of a new post, trimmed and without repeats', async () => {
    const r = await run('blog_create', { title: 'A post', content: 'Words', tags: [' data ', 'data', '', 'schools'] });
    expect(r.data).toMatchObject({ status: 'draft', publishedAt: null, tags: ['data', 'schools'] });
    expect(h.tags).toEqual(['data', 'schools']);
  });

  it('dates a post when it is first published, and never again', async () => {
    await run('blog_create', { title: 'A post', content: 'Words' });
    await run('blog_update', { id: 7, status: 'published' });
    const first = h.post!.publishedAt;
    expect(first).toBeInstanceOf(Date);
    await run('blog_update', { id: 7, status: 'published', title: 'New title' });
    expect(h.post!.publishedAt).toBe(first);
    h.post = null;
    await run('blog_create', { title: 'Live at once', content: 'Words', status: 'published' });
    expect(h.post!.publishedAt).toBeInstanceOf(Date);
  });

  it('replaces tags when given some, and leaves them when given none', async () => {
    await run('blog_create', { title: 'A post', content: 'Words', tags: ['old'] });
    await run('blog_update', { id: 7, title: 'B', tags: [] });
    expect(h.tags).toEqual(['old']);
    expect((await run('blog_update', { id: 7, tags: ['new'] })).data).toMatchObject({ tags: ['new'] });
  });

  it('refuses a status the site does not have', async () => {
    expect((await run('blog_create', { title: 'A', content: 'B', status: 'live' })).success).toBe(false);
  });
});
