import { deserialize } from '$app/forms';
import { STUDIO_ROUTE } from '$lib/design/model';

/** Call one of the studio's form actions. Fails with a sentence the owner can read, and whatever else the server said. */
export async function act<T extends Record<string, unknown>>(name: string, fields: Record<string, string> = {}): Promise<{ ok: true; data: T } | { ok: false; error: string; data?: Record<string, unknown> }> {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  try {
    const res = await fetch(`${STUDIO_ROUTE}?/${name}`, { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } });
    const result = deserialize(await res.text());
    if (result.type === 'success') return { ok: true, data: (result.data ?? {}) as T };
    if (result.type === 'failure') return { ok: false, error: String(result.data?.error ?? 'It was not saved.'), data: result.data };
    return { ok: false, error: 'You may have been signed out: reload the page.' };
  } catch {
    return { ok: false, error: 'The site did not answer. Check your connection and try again.' };
  }
}
