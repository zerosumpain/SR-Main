/** A request from the run page, answered with the server's own words when it refuses. */
import type { RunView } from '$lib/research/view.server';

export type Sent = { ok: true; data: Record<string, any> } | { ok: false; error: string };

export async function send(url: string, method = 'GET', body?: unknown): Promise<Sent> {
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
    if (res.ok) return { ok: true, data };
    // The site's own limiter answers in its own words, and with how long to wait.
    if (res.status === 429 && data.retryAfterMs) {
      const s = Math.ceil(data.retryAfterMs / 1000);
      return { ok: false, error: `Too many changes at once. Try again in ${s} ${s === 1 ? 'second' : 'seconds'}.` };
    }
    return { ok: false, error: String(data.error ?? data.message ?? `That did not work (${res.status}).`) };
  } catch {
    return { ok: false, error: 'The site did not answer. Check the network and try again.' };
  }
}

/**
 * Take a question further. A run made of steps gets it in its next round; an
 * older or quick run cannot be added to, so a short run of its own follows on.
 */
export async function lookInto(run: Pick<RunView, 'id' | 'engine' | 'topic' | 'goals'>, question: string): Promise<Sent & { href?: string; said?: string }> {
  if (run.engine === 'steps') {
    const sent = await send(`/api/research/${run.id}/ask`, 'POST', { question });
    if (!sent.ok) return sent;
    return { ...sent, said: sent.data.started ? 'Added. It has started another round.' : 'Added. It will look into this next.' };
  }
  const sent = await send('/api/research', 'POST', {
    topic: question,
    depth: 'brief',
    parentSessionId: run.id,
    seedContext: { type: 'gap', parentTopic: run.topic, parentGoals: run.goals, gapDescription: question },
  });
  return sent.ok ? { ...sent, href: `/research/${sent.data.id}` } : sent;
}
