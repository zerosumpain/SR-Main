// src/lib/daydream/dreaming.server.ts
//
// Which daydream is under way this minute, for jkai's head on every page
// ($lib/jkai-head). The engine runs in the worker and the pages are served by
// the web process, so it is a setting rather than a variable. Most runs decide
// in a moment that there is nothing to do; only one still going after a few
// seconds is worth a word, so those never write.

import { deleteSetting, getSetting, setSetting } from '$lib/server/models/settings';

const KEY = 'jkai.dreaming_now';
const WORTH_SAYING_MS = 4_000;
const REFRESH_MS = 60_000;
/** Not refreshed for this long: the process died, and nobody is dreaming. */
const STALE_MS = 3 * REFRESH_MS;

export interface Dreaming {
  name: string;
  since: string;
}

const under = new Map<string, string>();
let writing: Promise<void> = Promise.resolve();

function write(): void {
  writing = writing
    .then(() => (under.size ? setSetting(KEY, { at: Date.now(), runs: [...under].map(([name, since]) => ({ name, since })) }) : deleteSetting(KEY)))
    .catch((err) => console.warn('[daydream] could not say it is dreaming:', err instanceof Error ? err.message : err));
}

/** Called as a run begins; call what it returns when the run ends. */
export function dreaming(name: string): () => void {
  const since = new Date().toISOString();
  let every: ReturnType<typeof setInterval> | undefined;
  const first = setTimeout(() => {
    under.set(name, since);
    write();
    every = setInterval(write, REFRESH_MS);
    every.unref?.();
  }, WORTH_SAYING_MS);
  first.unref?.();
  return () => {
    clearTimeout(first);
    clearInterval(every);
    if (under.delete(name)) write();
  };
}

/** The daydream that has been going longest, or null. */
export async function dreamingNow(now = Date.now()): Promise<Dreaming | null> {
  const kept = await getSetting<{ at?: number; runs?: Dreaming[] }>(KEY);
  if (!kept?.at || now - kept.at > STALE_MS || !Array.isArray(kept.runs)) return null;
  return [...kept.runs].sort((a, b) => a.since.localeCompare(b.since))[0] ?? null;
}
