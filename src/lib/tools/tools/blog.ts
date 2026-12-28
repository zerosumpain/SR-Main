import { register } from '../registry-internal';
import { db } from '$lib/db';
import { blogPosts, blogPostTags } from '$lib/db/schema';
import { desc, eq } from 'drizzle-orm';

const STATUSES = ['draft', 'published'] as const;

/** Tag names as the editor stores them: trimmed, no blanks, no repeats. Undefined when none were given, which leaves a post's tags alone. */
export function readTags(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return [...new Set(raw.filter((t): t is string => typeof t === 'string').map((t) => t.trim()).filter(Boolean))];
}

async function tagsOf(postId: number): Promise<string[]> {
  const rows = await db.select({ tag: blogPostTags.tag }).from(blogPostTags).where(eq(blogPostTags.postId, postId));
  return rows.map((r) => r.tag);
}

register({
  name: 'blog_list',
  effect: 'read',
  description: 'List blog posts with title, slug, status (draft/published), excerpt, and timestamps',
  parameters: {
    type: 'object',
    properties: {
      status: { type: 'string', description: 'Filter by status: "draft" or "published". Omit for all.' },
    },
  },
  category: 'Blog',
  toolset: 'blog',
  handler: async () => {
    const rows = await db.select().from(blogPosts).orderBy(desc(blogPosts.createdAt)).limit(50);
    return { success: true, data: rows };
  },
});

register({
  name: 'blog_get',
  effect: 'read',
  description: 'Get full blog post content, tags, and metadata by ID',
  parameters: {
    type: 'object',
    properties: { id: { type: 'number', description: 'Blog post ID' } },
    required: ['id'],
  },
  category: 'Blog',
  toolset: 'blog',
  handler: async (args) => {
    const id = Number(args.id);
    if (isNaN(id)) return { success: false, error: 'Invalid ID — must be a number' };
    const [post] = await db.select().from(blogPosts).where(eq(blogPosts.id, id)).limit(1);
    return post ? { success: true, data: { ...post, tags: await tagsOf(id) } } : { success: false, error: 'Post not found' };
  },
});

register({
  name: 'blog_create',
  effect: 'destructive',
  destructive: true,
  description: 'Create a new blog post',
  parameters: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Post title' },
      slug: { type: 'string', description: 'URL slug (auto-generated from title if omitted)' },
      excerpt: { type: 'string', description: 'Short excerpt/summary' },
      content: { type: 'string', description: 'Post content (markdown or HTML)' },
      status: { type: 'string', description: '"draft" (default) or "published"' },
      tags: { type: 'array', items: { type: 'string' }, description: 'Tag names' },
    },
    required: ['title', 'content'],
  },
  category: 'Blog',
  toolset: 'blog',
  handler: async (args) => {
    const title = args.title as string;
    const slug = (args.slug as string) || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const excerpt = (args.excerpt as string) || (args.content as string).slice(0, 200);
    const status = (args.status as string) || 'draft';
    if (!(STATUSES as readonly string[]).includes(status)) return { success: false, error: 'status must be "draft" or "published"' };
    const tags = readTags(args.tags) ?? [];
    const post = await db.transaction(async (tx) => {
      const [row] = await tx.insert(blogPosts).values({
        title,
        slug,
        excerpt,
        content: args.content as string,
        contentFormat: 'markdown',
        status,
        // The index is ordered by this date, and a post without one sorts first and shows none.
        ...(status === 'published' ? { publishedAt: new Date() } : {}),
      }).returning();
      if (tags.length) await tx.insert(blogPostTags).values(tags.map((tag) => ({ postId: row.id, tag })));
      return row;
    });
    return { success: true, data: { ...post, tags } };
  },
});

register({
  name: 'blog_update',
  effect: 'destructive',
  destructive: true,
  description: 'Update an existing blog post (title, content, status, tags)',
  parameters: {
    type: 'object',
    properties: {
      id: { type: 'number', description: 'Blog post ID' },
      title: { type: 'string', description: 'New title' },
      content: { type: 'string', description: 'New content' },
      status: { type: 'string', description: '"draft" or "published"' },
      tags: { type: 'array', items: { type: 'string' }, description: 'New tag names (replaces the existing ones). Omit to keep them.' },
    },
    required: ['id'],
  },
  category: 'Blog',
  toolset: 'blog',
  handler: async (args) => {
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (args.status && !(STATUSES as readonly string[]).includes(args.status as string)) return { success: false, error: 'status must be "draft" or "published"' };
    if (args.title) updates.title = args.title;
    if (args.content) updates.content = args.content;
    if (args.status) updates.status = args.status;
    const id = Number(args.id);
    if (isNaN(id)) return { success: false, error: 'Invalid ID — must be a number' };
    // An empty list is what a model sends for "not given" as often as "remove them all": leave the tags be.
    const tags = readTags(args.tags);
    const post = await db.transaction(async (tx) => {
      if (args.status === 'published') {
        // First publish only, as the editor does: a post has one publication date.
        const [now] = await tx.select({ publishedAt: blogPosts.publishedAt }).from(blogPosts).where(eq(blogPosts.id, id)).limit(1);
        if (now && !now.publishedAt) updates.publishedAt = new Date();
      }
      const [row] = await tx.update(blogPosts).set(updates).where(eq(blogPosts.id, id)).returning();
      if (row && tags?.length) {
        await tx.delete(blogPostTags).where(eq(blogPostTags.postId, id));
        await tx.insert(blogPostTags).values(tags.map((tag) => ({ postId: id, tag })));
      }
      return row;
    });
    return post ? { success: true, data: { ...post, tags: await tagsOf(id) } } : { success: false, error: 'Post not found' };
  },
});

register({
  name: 'blog_unpublish',
  effect: 'mutate',
  confirm: 'never',
  description: 'Unpublish a blog post — sets its status back to draft',
  parameters: {
    type: 'object',
    properties: { id: { type: 'number', description: 'Blog post ID' } },
    required: ['id'],
  },
  category: 'Blog',
  toolset: 'blog',
  handler: async (args) => {
    const [post] = await db
      .update(blogPosts)
      .set({ status: 'draft' })
      .where(eq(blogPosts.id, Number(args.id)))
      .returning();
    return post ? { success: true, data: post } : { success: false, error: 'Post not found' };
  },
});
