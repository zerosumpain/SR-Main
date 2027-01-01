import { json } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { hasSpendReadToken, viaCloudflare } from '$lib/server/spend-auth';
import { readAsks } from '$lib/spend/market';
import { lookAtMarket, sampleMarket } from '$lib/spend/market.server';
import type { RequestHandler } from './$types';

// SR-Spend's look at what is on offer, by kind of product: same door as
// /api/internal/spend (SPEND_READ_TOKEN, loopback only). It costs model time,
// so at most four kinds a call, each answer held for a day.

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
  const asks = readAsks(body);
  if (typeof asks === 'string') return json({ error: asks }, { status: 400, headers });

  // Invented answers for the local stack's sample household. `dev` is false in
  // every production build, so production always searches.
  if (dev && (body as { sample?: unknown }).sample === true) {
    return json({ results: sampleMarket(asks), sample: true }, { headers });
  }
  return json({ results: await lookAtMarket(asks) }, { headers });
};
