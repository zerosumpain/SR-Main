import { json } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { ReviewError, acceptSuggested, beginCount, changeModel, finishEarly, removeReview, sayNo, sayYes, setPaused, startReading, undo, undoAll } from '$lib/mail-review/decide.server';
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
      case 'yes': await sayYes(id, typeof b.statement === 'string' ? b.statement : undefined, b.replace === true); break;
      case 'no': await sayNo(id); break;
      case 'undo': await undo(id); break;
      case 'accept-suggested': left = await acceptSuggested(Array.isArray(b.ids) ? b.ids.filter((x): x is string => typeof x === 'string') : []); break;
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
