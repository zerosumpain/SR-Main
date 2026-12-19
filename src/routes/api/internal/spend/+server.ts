import { json } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { hasSpendReadToken, viaCloudflare } from '$lib/server/spend-auth';
import { loadSpend } from '$lib/spend/load.server';
import type { RequestHandler } from './$types';

// SR-Spend's read of the owner's bank. The page lives in that app (Main is
// closed to new projects); the reading stays here, beside the one TrueLayer
// credential. See $lib/server/spend-auth for who may call it and why.

const WINDOWS = new Set([30, 90, 180, 365]);
const IP = /^[0-9a-f.:]{3,45}$/i;
const headers = { 'cache-control': 'private, no-store' };

export const POST: RequestHandler = async ({ request }) => {
  // Same answer for both refusals: a caller from outside learns nothing about
  // which condition it failed.
  if (viaCloudflare(request) || !hasSpendReadToken(request)) {
    return json({ error: 'Not found' }, { status: 404, headers });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'Expected a JSON body' }, { status: 400, headers });
  }
  const days = Number(body.days);
  if (!WINDOWS.has(days)) return json({ error: 'days must be 30, 90, 180 or 365' }, { status: 400, headers });
  const psuIp = typeof body.psuIp === 'string' && IP.test(body.psuIp.trim()) ? body.psuIp.trim() : null;

  // The invented household, for the local stack only: `dev` is false in every
  // production build, so production always reads the bank.
  if (dev && body.sample === true) {
    const { sampleSpend } = await import('$lib/spend/sample');
    return json({ ...sampleSpend(new Date(), days), sample: true }, { headers });
  }

  const spend = await loadSpend({ days, fresh: body.fresh === true, psuIp });
  return json(spend, { headers });
};
