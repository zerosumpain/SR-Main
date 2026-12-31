import { json } from '@sveltejs/kit';
import { getFromExtracted } from '$lib/server/extracted-app';
import { isUpstreamNotFound } from './native-trails';

/**
 * The pages behind the phone's health page: one about each measure, the year's
 * training, an outing beside the ones like it, and the segments.
 *
 * SR-Health decides every number and every sentence in them
 * (`src/lib/health/reads/contract.ts` there) and the phone draws them. Nothing
 * here reads one, so the type is `unknown` on purpose: a contract copied into
 * the middle is a third place for the same decision to live.
 */
const CACHE_MS = 60_000;
/** Every measure and a good few outings; the oldest makes way. */
const MOST = 60;
const kept = new Map<string, { at: number; value: unknown }>();

export async function getNativeHealthRead(path: string, { fresh = false }: { fresh?: boolean } = {}): Promise<unknown> {
  const held = kept.get(path);
  if (!fresh && held && Date.now() - held.at < CACHE_MS) return held.value;
  // As long as the hub is given: the first of these reads a year of days.
  const value = await getFromExtracted<unknown>('health', path, { timeoutMs: 15_000 });
  kept.delete(path);
  kept.set(path, { at: Date.now(), value });
  if (kept.size > MOST) kept.delete(kept.keys().next().value as string);
  return value;
}

/** After a write that changes them. */
export function forgetNativeHealthReads(...paths: string[]): void {
  for (const path of paths) kept.delete(path);
}

/** A measure's name as it is written in a path; whether there is such a one is SR-Health's to say. */
export const isMeasure = (key: string) => /^[a-z][a-z0-9]{1,15}$/.test(key);

/**
 * What a route answers with: the read, that there is no such thing, or that
 * Health is not answering. The phone leaves out what it cannot have, so each of
 * these fails alone. `?fresh=1`, a pull to refresh, skips the minute's cache.
 */
export async function answerWithRead(path: string, url: URL, missing: string): Promise<unknown> {
  try {
    return await getNativeHealthRead(path, { fresh: url.searchParams.get('fresh') === '1' });
  } catch (error) {
    if (isUpstreamNotFound(error)) return json({ error: missing }, { status: 404 });
    console.error('[native] health read unavailable', error);
    return json({ error: 'Health is not answering right now.' }, { status: 503 });
  }
}
