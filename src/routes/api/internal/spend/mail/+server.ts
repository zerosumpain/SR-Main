import { json } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { hasSpendReadToken, viaCloudflare } from '$lib/server/spend-auth';
import { readMailRequest } from '$lib/spend/mail';
import { readMail, sampleMail, startMailScan } from '$lib/spend/mail.server';
import type { RequestHandler } from './$types';

// SR-Spend's "what does my inbox say I paid?". Same door as /api/internal/spend
// (SPEND_READ_TOKEN, loopback only). Two operations:
//   read — the money emails found so far, and how a read in progress is going;
//   scan — start reading the owner's mailboxes back `days` (model time, so the
//          owner presses for it). It runs in the background; `read` reports it.

const headers = { 'cache-control': 'private, no-store' };

export const POST: RequestHandler = async ({ request }) => {
  if (viaCloudflare(request) || !hasSpendReadToken(request)) {
    return json({ error: 'Not found' }, { status: 404, headers });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Expected a JSON body' }, { status: 400, headers });
  }
  const req = readMailRequest(body);
  if (typeof req === 'string') return json({ error: req }, { status: 400, headers });

  // Invented mail for the local stack's sample household. `dev` is false in
  // every production build, so production always reads the real inbox.
  if (dev && (body as { sample?: unknown }).sample === true) {
    const now = new Date();
    const days = Number((body as { days?: unknown }).days);
    return json({ items: await sampleMail(now, [30, 90, 180, 365].includes(days) ? days : 365), readFrom: null, readAt: now.toISOString(), running: null, last: null, sample: true }, { headers });
  }

  if (req.op === 'scan') {
    const { started, running } = startMailScan(req.days);
    return json({ started, running }, { headers });
  }
  return json(await readMail(), { headers });
};
