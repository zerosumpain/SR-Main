import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { describeOpencodeGo } from '$lib/server/models/opencode-go-status';

/**
 * The OpenCode Go models and how much of the plan is left, for the model
 * pickers and /admin/connections/credentials. `?fresh=1` asks OpenCode now instead of using the
 * last minute's answer, which is what "Test connection" does. Neither spends
 * anything, and nothing about the key is returned.
 */
export const GET: RequestHandler = async ({ url }) =>
  json(await describeOpencodeGo({ fresh: url.searchParams.get('fresh') === '1' }));
