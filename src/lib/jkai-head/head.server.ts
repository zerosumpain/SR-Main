// The read behind jkai's head, kept for a moment: every open tab asks. OWNER
// ONLY; the route gates.
import { sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { OWNER_PRINCIPAL } from '$lib/server/area-predicates';
import { dreamingNow } from '$lib/daydream/dreaming.server';
import { loadJkaiAsks } from '$lib/today/waiting.server';
import { chatSays, headSays, type ChatSays, type HeadSays, type RecentChat } from './head';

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

/**
 * His own turns of the last few hours, asked on the website: what is being
 * answered and what has been. Not kept, because the page asks every few seconds
 * while one is on its way. One whose lease has gone stale died with its process.
 */
export async function loadChat(): Promise<ChatSays[]> {
  const res = await db.execute(sql`SELECT t.job_id, t.conversation_id, t.started_at, coalesce(t.ended_at, t.updated_at) AS ended_at,
      CASE WHEN t.status = 'running' AND t.updated_at < now() - interval '2 minutes' THEN 'interrupted' ELSE t.status END AS status,
      coalesce((SELECT left(q.content, 400) FROM orchestrator_chats q WHERE q.conversation_id = t.conversation_id AND q.role = 'user'
        AND q.created_at <= t.started_at + interval '5 seconds' ORDER BY q.created_at DESC LIMIT 1), '') AS question,
      coalesce((SELECT left(a.content, 16000) FROM orchestrator_chats a WHERE a.conversation_id = t.conversation_id AND a.role = 'assistant'
        AND a.created_at >= t.started_at AND a.created_at <= coalesce(t.ended_at, t.updated_at) + interval '30 seconds' ORDER BY a.created_at DESC LIMIT 1), '') AS answer
    FROM jkai_turns t JOIN jkai_conversations c ON c.id = t.conversation_id
    WHERE t.principal_id = ${OWNER_PRINCIPAL} AND c.principal_id = ${OWNER_PRINCIPAL} AND c.source <> 'daydream'
      AND t.surface = 'web' AND t.started_at > now() - interval '6 hours'
    ORDER BY t.started_at DESC LIMIT 5`);
  return chatSays((res.rows as Array<Record<string, unknown>>).map((r) => ({
    jobId: String(r.job_id), thread: String(r.conversation_id), status: String(r.status), question: String(r.question), answer: String(r.answer),
    startedAt: new Date(r.started_at as string).toISOString(), endedAt: r.status === 'running' ? null : new Date(r.ended_at as string).toISOString(),
  })));
}

/** The chats he was last in, for going back to one from the bubble. */
export async function loadRecent(): Promise<RecentChat[]> {
  const res = await db.execute(sql`SELECT c.id, c.title, c.updated_at FROM jkai_conversations c
    WHERE c.principal_id = ${OWNER_PRINCIPAL} AND c.source = 'web' AND coalesce(c.title, '') <> ''
    ORDER BY c.updated_at DESC LIMIT 5`);
  return (res.rows as Array<Record<string, unknown>>).map((r) => ({ id: String(r.id), title: String(r.title).slice(0, 120), at: new Date(r.updated_at as string).toISOString() }));
}
