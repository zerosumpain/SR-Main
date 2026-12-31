import { json } from '@sveltejs/kit';
import { requestExtracted } from '$lib/server/extracted-app';
import { forgetNativeHealthReads } from './native-health-reads';

/**
 * The phone's writes to the coach and the goals. SR-Health checks every field
 * and writes every sentence, so its answer goes back as it came: a goal turned
 * down says why, and that sentence is the feature.
 *
 * A write clears what is kept of both, because each changes the other: saying a
 * knee hurts moves the week, and a new goal writes a new one.
 */
const MOST_BYTES = 8 * 1024;

export async function answerWithWrite(request: Request, method: 'POST' | 'PATCH', path: string): Promise<Response> {
  const text = await request.text();
  if (text.length > MOST_BYTES) return json({ error: 'That is too much to save.' }, { status: 413 });
  try {
    const answer = await requestExtracted('health', method, path, { headers: { 'content-type': 'application/json' }, body: Buffer.from(text), timeoutMs: 15_000, maxBytes: 1024 * 1024 });
    forgetNativeHealthReads('/api/health/coach', '/api/health/goals/summary');
    const body: unknown = JSON.parse(answer.body.toString('utf8'));
    // A refusal of the service lane is ours to fix and nothing the phone can act on.
    if (answer.status === 401 || answer.status === 403) throw new Error(`health${path} returned ${answer.status}`);
    return json(body, { status: answer.status });
  } catch (error) {
    console.error('[native] health write failed', error);
    return json({ error: 'Health is not answering right now.' }, { status: 503 });
  }
}

/** A goal's id as SR-Health makes them. Anything else never reaches a path. */
export const isGoalId = (id: string) => /^[A-Za-z0-9-]{1,64}$/.test(id);

/** As much of the coach's answer as the day's message needs. */
export interface CoachSaid {
  brief: {
    call: { word: string; line: string };
    verdict: { headline: { word: string; tone: string; line: string } | null };
    /** He has gone quiet and could be out. SR-Health decides, and says it in its own words. */
    nudge?: { title: string; line: string } | null;
  };
}

export interface CoachMessage {
  /** Set when the coach has something to say that comes before the figures. */
  title: string | null;
  body: string;
}

/**
 * The coach in two lines, for the day's one health notification: a telling-off
 * if there is one, then what to do. PURE. Praise waits for the page. Gone quiet,
 * he gets the way back and nothing else: a telling-off on top wouldn't help.
 */
export function coachWords({ brief: b }: CoachSaid): CoachMessage {
  if (b.nudge) return { title: b.nudge.title, body: `Coach: ${b.nudge.line}` };
  const h = b.verdict.headline;
  return { title: null, body: [...(h && h.tone !== 'good' ? [`${h.word}. ${h.line}`] : []), `Coach: ${b.call.word}. ${b.call.line}`].join('\n') };
}
