import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { presenceRefusal } from '$lib/server/presence';
import { asksFaceId } from '$lib/today/waiting';
import { answerWaiting, waitingSubject } from '$lib/today/waiting.server';

const MAX_TEXT = 5000;
const ID = /^[a-z-]{1,20}:[^\s/]{1,240}$/;

/**
 * POST /api/native/waiting/answer: his answer to one item on the list.
 *
 *   { id, op, version?, text?, presence? }
 *   → 200 { ok, message, item }        `item` is what is there now, or null
 *   → 4xx { error, reason?, item? }    `reason` when it is about Face ID
 *
 * An answer that spends (setting a build going, now or tonight, or releasing
 * one) needs Face ID over exactly this answer. The rule is `asksFaceId`, never
 * the item's own word. What jkai is stopped on mid-turn is answered
 * through the chat, not here.
 */
export const POST: RequestHandler = withDevice(async ({ request }, identity) => {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof body?.id === 'string' ? body.id : '';
  const op = typeof body?.op === 'string' ? body.op : '';
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  const version = typeof body?.version === 'string' ? body.version.slice(0, 200) : null;
  if (!ID.test(id) || !/^[a-z]{1,20}$/.test(op)) return json({ error: 'That is not an answer this list takes.' }, { status: 400 });
  if (text.length > MAX_TEXT) return json({ error: `Keep it under ${MAX_TEXT} characters.` }, { status: 400 });

  const answer = { id, op, text, version };
  if (asksFaceId(id, op)) {
    const refused = await presenceRefusal(identity, 'waiting', waitingSubject(answer), body?.presence);
    if (refused) {
      console.warn(`[waiting] ${op} on ${id} refused: ${refused.reason}`);
      return json({ error: refused.error, reason: refused.reason }, { status: refused.status });
    }
  }
  const { status, body: out } = await answerWaiting(answer);
  if (status === 200) console.log(`[waiting] ${op} on ${id} from ${identity.id}`);
  return json(out, { status });
});
