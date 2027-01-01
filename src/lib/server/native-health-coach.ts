import { json } from '@sveltejs/kit';
import { BRIEFING_PAGE_BASE } from '$lib/briefing/native';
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
const COACH_PAGE = new URL('/health/coach', BRIEFING_PAGE_BASE).href;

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

/** As much of the coach's answer as the day's messages need. */
export interface CoachSaid {
  brief: {
    day?: string;
    /** Whether he has said how he feels today. */
    checked?: boolean;
    /** What yesterday and the night mean for today. Absent from an SR-Health older than this. */
    morning?: { title: string; lines: Array<{ label: string; text: string }>; waiting: boolean };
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

export interface BriefTraining {
  day: string;
  title: string;
  /** As the seven o'clock message carries it. Markdown: the sender makes it WhatsApp's. */
  text: string;
}

/** The coach's lines for the morning message. PURE, and nothing is added to what SR-Health wrote but where to answer. */
export function trainingWords({ brief: b }: CoachSaid): BriefTraining | null {
  if (!b.morning || !b.day) return null;
  const title = `Training today: ${b.morning.title}`;
  const ask = b.checked ? '' : `Say how you feel and it’ll allow for it: ${COACH_PAGE}`;
  return { day: b.day, title, text: [`**🏃 ${title}**`, ...b.morning.lines.map((l) => `**${l.label}:** ${l.text}`), ask].filter(Boolean).join('\n') };
}
