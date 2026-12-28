// The read behind jkai's head, kept for a moment: every open tab asks. OWNER
// ONLY; the route gates.
import { dreamingNow } from '$lib/daydream/dreaming.server';
import { loadJkaiAsks } from '$lib/today/waiting.server';
import { headSays, type HeadSays } from './head';

const KEEP_MS = 20_000;
let kept: { at: number; says: Promise<HeadSays[]> } | null = null;

export function loadHead(now = Date.now()): Promise<HeadSays[]> {
  if (kept && now - kept.at < KEEP_MS) return kept.says;
  const says = Promise.all([loadJkaiAsks(), dreamingNow().catch(() => null)]).then(([w, dream]) => headSays({ ...w, dream }));
  const entry = { at: now, says };
  kept = entry;
  says.catch(() => kept === entry && (kept = null));
  return says;
}
