import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { json } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { RequestHandler } from './$types';
import { db } from '$lib/db';
import { jkaiBuilds } from '$lib/db/schema';
import { getPublishedDir } from '$lib/jkai/sandbox';
import { isProjectSlug } from '$lib/projects/visibility';

/**
 * Take an old build off /projects. A page in the repository only loses its
 * card. An app the site's builder copied to /projects loses its files; the
 * build's row stays. The owner gate is the hook's, as for the visibility toggle.
 */
export const POST: RequestHandler = async ({ request }) => {
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === 'string' ? body.id : '';
  const [build] = id ? await db.select().from(jkaiBuilds).where(eq(jkaiBuilds.id, id)) : [];
  if (!build) return json({ error: 'Build not found' }, { status: 404 });

  if (build.projectSlug) {
    await db.update(jkaiBuilds).set({ projectSlug: null, updatedAt: new Date() }).where(eq(jkaiBuilds.id, id));
    return json({ ok: true });
  }
  // The column also holds pull request addresses; only a plain name is a folder.
  const slug = build.publishedSlug;
  if (!slug || !isProjectSlug(slug)) return json({ error: 'Build is not published' }, { status: 400 });
  await rm(join(getPublishedDir(), slug), { recursive: true, force: true });
  await db.update(jkaiBuilds).set({ publishedSlug: null, updatedAt: new Date() }).where(eq(jkaiBuilds.id, id));
  return json({ ok: true });
};
