import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withDevice } from '$lib/server/native-handler';
import { presenceRefusal } from '$lib/server/presence';
import { rateLimit } from '$lib/server/rate-limit';
import { refuseRequestedKey, saveRequestedKey, type KeyAnswer } from '$lib/secrets/key-requests.server';
import { repairConnection, type RepairAnswer } from '$lib/connectors/repair.server';

/**
 * POST /api/native/keys — a key or password typed into the app's private form.
 *
 *   { jobId, requestId, fields, presence }     a key jkai asked for
 *   { jobId, requestId, refuse: true }         no, or not now
 *   { connection, fields, presence }           a connection that needs one again
 *
 * Saving needs Face ID, signed over `key` and `jobId:requestId` or the
 * connection's id, because a paired phone's token on its own must not be able
 * to put a key of somebody else's choosing where the site will use it. Saying
 * no needs nothing.
 *
 * The form is the server's, built again here from the gate's row or from the
 * watcher's record, so a request can fill boxes in and nothing else. The answer
 * is `{ ok, text }` or `{ error }`: never the key, and never a service's own
 * words, which have been known to repeat what they were sent.
 */
const PARTS = new Set(['jobId', 'requestId', 'connection', 'fields', 'refuse', 'presence']);

const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 200;
const refuse = (status: number, error: string, reason?: string) => json(reason ? { error, reason } : { error }, { status });
const say = (answer: KeyAnswer | RepairAnswer) => (answer.ok ? json({ ok: true, text: answer.text }) : refuse(answer.status, answer.error));

export const POST: RequestHandler = withDevice(async ({ request }, device) => {
  // A parse error quotes the body it could not read, so it is dropped here.
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object' || Array.isArray(body)) return refuse(400, 'That answer could not be read.');
  if (Object.keys(body).some((part) => !PARTS.has(part))) return refuse(400, 'Update the app and try again.');

  const { jobId, requestId, connection } = body;
  const forTurn = isId(jobId) && isId(requestId) && connection === undefined;
  const forConnection = isId(connection) && jobId === undefined && requestId === undefined;
  if (!forTurn && !forConnection) return refuse(400, 'That form is out of date. Close it and open it again.');

  if (body.refuse !== undefined) {
    if (!forTurn || body.refuse !== true || body.fields !== undefined) return refuse(400, 'That answer could not be read.');
    return say(await refuseRequestedKey({ jobId, requestId }, 'main:phone'));
  }

  const subject = forTurn ? `${jobId}:${requestId}` : (connection as string);
  const doubt = await presenceRefusal(device, 'key', subject, body.presence);
  if (doubt) return refuse(doubt.status, doubt.error, doubt.reason);

  if (forTurn) return say(await saveRequestedKey({ jobId, requestId, fields: body.fields }, 'main:phone'));

  // Each try is a sign-in at somebody else's door, and some of them lock it.
  if (!rateLimit(`native-keys:${device.id}`, { capacity: 6, refillPerSecond: 1 / 60 }).allowed) {
    return refuse(429, 'That is a lot of tries in a row. Wait a few minutes.');
  }
  return say(await repairConnection({ connection: connection as string, fields: body.fields }));
});
