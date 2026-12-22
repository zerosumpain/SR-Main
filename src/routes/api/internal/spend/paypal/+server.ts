import { json } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { hasSpendReadToken, viaCloudflare } from '$lib/server/spend-auth';
import { readPayPalRequest } from '$lib/spend/paypal';
import { loadPayPal } from '$lib/spend/paypal.server';
import type { RequestHandler } from './$types';

// SR-Spend's "what did PayPal pay for?". Same door as /api/internal/spend
// (SPEND_READ_TOKEN, loopback only). Read-only: the reporting API and nothing
// else, over at most a year.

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
  const req = readPayPalRequest(body);
  if (typeof req === 'string') return json({ error: req }, { status: 400, headers });

  // The invented household's PayPal, for the local stack only: `dev` is false
  // in every production build.
  if (dev && (body as { sample?: unknown }).sample === true) {
    const { samplePayPal } = await import('$lib/spend/sample');
    return json({ ...req, rows: samplePayPal(new Date(), req), warnings: [], error: null, sample: true }, { headers });
  }
  return json(await loadPayPal(req), { headers });
};
