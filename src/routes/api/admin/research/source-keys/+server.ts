import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { clearSettingsCache, deleteSetting, setSetting } from '$lib/server/models/settings';
import { adapterFor } from '$lib/research/sources/registry';
import { sourceKey } from '$lib/research/sources/source-keys';

/** Save a research source's key; an empty one takes it away. Owner only, like everything under /api/admin. */
export const PUT: RequestHandler = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const source = sourceKey(body?.id);
  if (!source || typeof body.value !== 'string') return json({ error: 'Say which source, and the key.' }, { status: 400 });
  const value = body.value.trim();
  if (value.length > 400 || /\s/.test(value)) return json({ error: 'That does not look like a key.' }, { status: 400 });
  if (value) await setSetting(source.setting, { value });
  else await deleteSetting(source.setting);
  clearSettingsCache();
  return json({ ok: true, saved: !!value });
};

/** Try the saved key with one small search. */
export const POST: RequestHandler = async ({ request }) => {
  const source = sourceKey((await request.json().catch(() => null))?.id);
  if (!source) return json({ error: 'Say which source to test.' }, { status: 400 });
  try {
    const found = await adapterFor(source.id)!.search('climate', { limit: 1 });
    return json({ ok: true, found: found.length });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : 'It did not answer.' });
  }
};
