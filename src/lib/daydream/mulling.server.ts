// src/lib/daydream/mulling.server.ts
//
// What SR-Jkai-Core has written on his chats (`jkai/thinking/mull` there): where
// each got to, stamped on his last message, and the questions still being mulled
// over, each on a row in its chat. Read only, and only his own threads.

import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { conversations, orchestratorChats } from '$lib/db/schema';
import { ownerThread } from '$lib/jkai/owner-threads';

/** Where a thread got to, for a SELECT or WHERE that has `jkai_conversations` in it. */
export const gotToOf = sql<{ done?: boolean; gist?: string } | null>`(SELECT g.metadata->'gotTo' FROM ${orchestratorChats} g WHERE g.conversation_id = ${conversations}.id AND g.role = 'user' AND g.metadata->'gotTo' IS NOT NULL ORDER BY g.created_at DESC LIMIT 1)`;

export function gotToWords(g: { done?: boolean; gist?: string } | null | undefined): string {
  if (!g?.gist) return '';
  const gist = g.gist.replace(/\s+/g, ' ').trim().slice(0, 300);
  return g.done ? `Already dealt with: ${gist}` : `Where it got to: ${gist}`;
}

export interface Mulling {
  id: string;
  question: string;
  href: string;
  since: string;
  looks: number;
  found: number;
}
export async function loadMulling(): Promise<Mulling[]> {
  const rows = await db.select({ id: orchestratorChats.id, conversationId: orchestratorChats.conversationId, mull: sql<Record<string, unknown>>`${orchestratorChats.metadata}->'mull'` })
    .from(orchestratorChats).innerJoin(conversations, eq(conversations.id, orchestratorChats.conversationId))
    .where(and(ownerThread, sql`${orchestratorChats.metadata}->'mull'->>'state' = 'open'`))
    .orderBy(desc(orchestratorChats.createdAt)).limit(20);
  return rows.map((r) => {
    const passes = Array.isArray(r.mull.passes) ? (r.mull.passes as Array<{ came?: string }>) : [];
    return { id: r.id, question: String(r.mull.question ?? ''), href: `/jkai?c=${encodeURIComponent(r.conversationId ?? '')}`, since: String(r.mull.since ?? ''), looks: passes.length, found: passes.filter((p) => p.came === 'told').length };
  }).filter((m) => m.question);
}
