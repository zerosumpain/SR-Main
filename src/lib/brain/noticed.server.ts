// src/lib/brain/noticed.server.ts
//
// What he keeps asking about, counted from his own threads over two months: a
// nudge to say an ambition. No model. Evidence only, the subject in his own
// words, never a sentence for him, and never health or anybody's name.

import { and, asc, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { conversations, orchestratorChats } from '$lib/db/schema';
import { OWNER_INTEL_SCOPE, spaceIn } from '$lib/intel-client/scope';
import { forTheWall, tellingWords } from '$lib/daydream/mail-words';
import { listAmbitions } from './ambitions.server';

export interface Thread {
  id: string;
  title: string;
  /** What he wrote in it. Never an answer of jkai's. */
  messages: string[];
}

const DAYS = 60;
const THREADS_MIN = 3;
const SHOWN = 3;
/** Words that are how things are asked, and not what is asked about. */
const ASKING = new Set(
  ('about actually after again also anything back because been before being best better build built change changed check could create does doing done down even every find first fix from getting give going good great have help here how into just keep know last latest like list long look looking make made many maybe mean more most move much must need needs new next nothing now off okay once only other over page please put quick read really right same see seems send set should show some something sort start still stop sure take tell than thanks that them then there these they thing things think this those time today tomorrow tonight try turn update use used using very want wanted way week well were what when where which while who why will with work working would yes yesterday year month day days').split(' '),
);
const HEALTH =
  /^(health|healthy|weight|sleep|sleeping|slept|heart|blood|pressure|diet|calories?|pain|painful|anxiety|anxious|depress\w*|stress|stressed|mood|therap\w*|symptoms?|medication|meds|tablets?|pills?|injur\w*|illness|sick|doctor|nurse|hospital|clinic|dentist|diagnos\w*|recovery|strain|hrv|pregnan\w*|smok\w*|drink\w*|alcohol|adhd|autis\w*|diabet\w*|cancer|migraines?|knee|hip|shoulder)$/;

/** "piano" and "pianos" are one word. */
const stem = (w: string) => (w.length > 4 ? w.replace(/s$/, '') : w);

export function keepsAsking(threads: readonly Thread[], o: { names: readonly string[]; covered: readonly string[] }): Array<{ text: string; href: string }> {
  const never = new Set(o.names.flatMap((n) => tellingWords(n).concat(n.toLowerCase().split(/\s+/))).map(stem));
  const have = new Set(o.covered.flatMap((c) => tellingWords(c)).map(stem));
  const fine = (w: string) => !ASKING.has(w) && !/\d/.test(w) && !HEALTH.test(w) && forTheWall({ category: null, words: w }) && !never.has(stem(w));

  // Which threads each word of his comes up in, and how he wrote it first.
  const at = new Map<string, Set<string>>();
  const written = new Map<string, string>();
  for (const t of threads) {
    for (const w of tellingWords(t.messages.join(' ')).filter(fine)) {
      const k = stem(w);
      if (!written.has(k)) written.set(k, w);
      at.set(k, (at.get(k) ?? new Set()).add(t.id));
    }
  }
  // A word in half of everything is how he talks, not a subject.
  const most = threads.length >= 12 ? threads.length / 2 : threads.length;
  const found = [...at].filter(([, ids]) => ids.size >= THREADS_MIN && ids.size <= most).sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]));
  const together = (a: Set<string>, b: Set<string>) => [...a].filter((id) => b.has(id)).length;

  const out: Array<{ text: string; href: string }> = [];
  const used: Set<string>[] = [];
  for (const [word, ids] of found) {
    if (out.length >= SHOWN) break;
    // The same threads as a subject already listed: the same subject.
    if (used.some((u) => together(ids, u) / ids.size >= 0.75)) continue;
    const words = [word, ...found.filter(([w, x]) => w !== word && together(ids, x) / Math.max(ids.size, x.size) >= 0.75).map(([w]) => w)].slice(0, 3);
    used.push(ids);
    if (words.some((w) => have.has(w))) continue;
    // Newest thread first, as they are given: the words in the order he used them there.
    const newest = threads.find((t) => ids.has(t.id))!;
    const line = newest.messages.join(' ').toLowerCase();
    const place = (w: string) => (line.indexOf(w) < 0 ? line.length : line.indexOf(w));
    out.push({ text: `${words.sort((a, b) => place(a) - place(b)).map((w) => written.get(w)!).join(' ')}, in ${ids.size} chats`, href: `/jkai?c=${encodeURIComponent(newest.id)}` });
  }
  return out;
}

async function hisThreads(since: Date): Promise<Thread[]> {
  const rows = await db
    .select({ id: conversations.id, title: conversations.title, content: orchestratorChats.content })
    .from(orchestratorChats)
    .innerJoin(conversations, eq(conversations.id, orchestratorChats.conversationId))
    .where(
      and(
        // His own threads and his own turns: a heartbeat's `user` row is the engine talking to itself.
        eq(conversations.principalId, 'owner'),
        eq(orchestratorChats.role, 'user'),
        sql`${orchestratorChats.metadata}->'heartbeat' IS NULL`,
        gte(orchestratorChats.createdAt, since),
      ),
    )
    .orderBy(desc(conversations.updatedAt), asc(orchestratorChats.createdAt))
    .limit(3000);
  const threads = new Map<string, Thread>();
  for (const r of rows) {
    const t = threads.get(r.id) ?? { id: r.id, title: r.title ?? '', messages: [] };
    // A pasted page is not him asking.
    t.messages.push(r.content.slice(0, 600));
    threads.set(r.id, t);
  }
  return [...threads.values()];
}

/** Everybody his graph knows. Without them a name could be listed, so this throws. */
async function names(): Promise<string[]> {
  const res = await db.execute(sql`SELECT e.name FROM intel_entities e JOIN intel_entity_types t ON t.id = e.type_id WHERE lower(t.name) = 'person' AND e.merged_into_id IS NULL AND ${spaceIn(sql.raw('e.space_id'), OWNER_INTEL_SCOPE)}`);
  return (res.rows as Array<{ name: string }>).map((r) => r.name);
}

export async function noticed(now = new Date()): Promise<Array<{ text: string; href: string }>> {
  const [threads, people, ambitions] = await Promise.all([
    hisThreads(new Date(now.getTime() - DAYS * 86_400_000)),
    names(),
    // Dropped ones too: he has said no to those.
    listAmbitions(),
  ]);
  return keepsAsking(threads, { names: people, covered: ambitions.map((a) => `${a.words} ${a.under.wants ?? ''}`) });
}
