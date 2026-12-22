import { json } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { hasSpendReadToken, viaCloudflare } from '$lib/server/spend-auth';
import { readLookupRequest } from '$lib/spend/lookup';
import { classifyPayees, lookUpPayees, readLookups, sampleClassify, sampleLookups, setOwnerCategory } from '$lib/spend/lookup.server';
import type { RequestHandler } from './$types';

// SR-Spend's "who is this payee?". Same door as /api/internal/spend
// (SPEND_READ_TOKEN, loopback only). Four operations:
//   read   — every payee looked up so far, and the owner's own categories;
//   search — a grounded web search for at most ten named payees (model time,
//            so the owner presses for it), kept so it is not repeated;
//   classify — names alone sorted into the fixed categories by the extraction
//            workload, at most sixty a call, for names no rule knows;
//   set    — the owner's own category for one payee.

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
  const req = readLookupRequest(body);
  if (typeof req === 'string') return json({ error: req }, { status: 400, headers });

  if (req.op === 'read') return json({ lookups: await readLookups() }, { headers });
  if (req.op === 'set') return json({ lookup: await setOwnerCategory(req) }, { headers });

  // Invented answers for the local stack's sample household. `dev` is false in
  // every production build, so production always searches.
  const sample = dev && (body as { sample?: unknown }).sample === true;
  if (req.op === 'classify') {
    try {
      return json({ sorted: sample ? sampleClassify(req.payees) : await classifyPayees(req.payees) }, { headers });
    } catch (e) {
      return json({ error: `The names could not be sorted: ${e instanceof Error ? e.message.slice(0, 200) : String(e)}` }, { status: 502, headers });
    }
  }
  const results = await lookUpPayees(req.payees, {
    refresh: req.refresh,
    ...(sample ? { search: async (p: { key: string; name: string }, now: Date) => sampleLookups([p], now)[0] } : {}),
  });
  return json({ results, ...(sample ? { sample: true } : {}) }, { headers });
};
