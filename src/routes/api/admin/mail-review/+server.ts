import { json } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { ReviewError, acceptSuggested, beginCount, changeModel, finishEarly, keepReading, removeReview, sayNo, sayYes, setPaused, startReading, startSearch, stopSearch, undo, undoAll } from '$lib/mail-review/decide.server';
import { loadSignals } from '$lib/mail-review/store.server';
import type { RequestHandler } from './$types';

/**
 * Everything he can do on /admin/ai/mail-review. The owner himself and nobody
 * else, whatever an access group allows: this reads his mailbox and writes
 * jkai's memory of him.
 */
export const POST: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) return json({ error: 'Only the owner can do that.' }, { status: 403 });
  const b = ((await event.request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const id = typeof b.id === 'string' ? b.id : '';
  let left = 0;
  try {
    switch (b.op) {
      case 'count': await beginCount(); break;
      case 'start': await startReading(id, Number(b.capUsd), String(b.model ?? '')); break;
      case 'model': await changeModel(id, String(b.model ?? '')); break;
      case 'pause': await setPaused(id, true); break;
      case 'resume': await setPaused(id, false, b.capUsd === undefined ? undefined : Number(b.capUsd)); break;
      case 'finish': await finishEarly(id); break;
      case 'read-on': await keepReading(id, Number(b.capUsd), String(b.model ?? '')); break;
      case 'search': await startSearch(id, String(b.words ?? ''), typeof b.model === 'string' ? b.model : undefined, b.capUsd === undefined ? undefined : Number(b.capUsd)); break;
      case 'search-stop': await stopSearch(id); break;
      case 'yes': await sayYes(id, typeof b.statement === 'string' ? b.statement : undefined, b.replace === true); break;
      case 'no': await sayNo(id); break;
      case 'undo': await undo(id); break;
      case 'accept-suggested': left = await acceptSuggested(Array.isArray(b.seen) ? b.seen.filter((x): x is { id: string; statement: string } => typeof x?.id === 'string' && typeof x?.statement === 'string') : []); break;
      case 'undo-all': left = await undoAll(); break;
      case 'remove': await removeReview(); break;
      default: return json({ error: 'Unknown action.' }, { status: 400 });
    }
    return json({ ok: true, left });
  } catch (err) {
    if (err instanceof ReviewError) return json({ error: err.message }, { status: 400 });
    console.error('[mail-review]', err instanceof Error ? err.message : err);
    return json({ error: 'That did not work. Nothing else was changed.' }, { status: 500 });
  }
};

/** Every note it has taken from his email, newest first. */
export const GET: RequestHandler = async (event) => {
  if (!(await isOwnerRequest(event))) return json({ error: 'Only the owner can do that.' }, { status: 403 });
  const notes = (await loadSignals())
    .sort((x, y) => y.day.localeCompare(x.day) || x.id.localeCompare(y.id) || x.n - y.n)
    .map(({ id, n, day, type, about, who, what, feeling, quote }) => ({ key: `${id}.${n}`, day, type, about, who, what, feeling, quote }));
  return json({ notes }, { headers: { 'cache-control': 'private, no-store' } });
};
