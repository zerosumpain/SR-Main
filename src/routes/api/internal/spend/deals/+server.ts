import { json } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { hasSpendReadToken, viaCloudflare } from '$lib/server/spend-auth';
import { readCandidates } from '$lib/spend/deals';
import { researchDeals, sampleDeals } from '$lib/spend/deals.server';
import type { RequestHandler } from './$types';

// SR-Spend's "could this be cheaper?" — a grounded search per supplier, run
// here beside the site's model client and cost ledger. Same door as
// /api/internal/spend (SPEND_READ_TOKEN, loopback only), and it costs model
// time, so it is bounded: the owner presses for it, at most eight suppliers a
// call, each answer held for a day ($lib/spend/deals.server).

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
  const candidates = readCandidates(body);
  if (typeof candidates === 'string') return json({ error: candidates }, { status: 400, headers });

  // Invented answers for the local stack's sample household. `dev` is false in
  // every production build, so production always searches.
  if (dev && (body as { sample?: unknown }).sample === true) {
    return json({ results: sampleDeals(candidates), sample: true }, { headers });
  }
  return json({ results: await researchDeals(candidates) }, { headers });
};
