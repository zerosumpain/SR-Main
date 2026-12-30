// What he is working towards, for jkai in his chat: `ambition_say` keeps one in
// his own words, `ambitions` reads them, `ambition_note` notes something he said
// that bears on one (`$lib/brain`). Owner only, and the two that write only in a
// turn he is there for.

import { and, desc, eq, sql } from 'drizzle-orm';
import { register, type ToolExecContext } from '../registry-internal';
import { normalisePrincipal } from '../invoke-contract';
import { db } from '$lib/db';
import { conversations, orchestratorChats } from '$lib/db/schema';
import { saidIn } from '$lib/brain/ambitions';
import { refuseUnlessOwner } from './owner-only';

const NOT_HIS_WORDS = 'Ask him to say it in his own words';

/** His chat, with him there. Anything else is refused before anything is read. */
function inHisChat(name: string, ctx?: ToolExecContext): { thread: string } | { success: false; error: string } {
  const refused = refuseUnlessOwner(name, ctx);
  if (refused) return { success: false, error: refused.error! };
  const there = !!ctx?.principal && normalisePrincipal(ctx.principal).attended;
  if (!there || !ctx?.conversationId) return { success: false, error: `${name} only works in his own chat while he is there.` };
  return { thread: ctx.conversationId };
}

/** Whether he wrote these words, letter for letter, in this thread. */
async function heWrote(thread: string, words: string): Promise<boolean> {
  const rows = await db
    .select({ content: orchestratorChats.content })
    .from(orchestratorChats)
    .innerJoin(conversations, eq(conversations.id, orchestratorChats.conversationId))
    .where(
      and(
        eq(orchestratorChats.conversationId, thread),
        eq(conversations.principalId, 'owner'),
        eq(orchestratorChats.role, 'user'),
        sql`${orchestratorChats.metadata}->'heartbeat' IS NULL`,
        sql`strpos(${orchestratorChats.content}, ${words}) > 0`,
      ),
    )
    .orderBy(desc(orchestratorChats.createdAt))
    .limit(20);
  return rows.some((r) => saidIn(r.content, words));
}

const failed = (err: unknown) => ({ success: false, error: (err instanceof Error ? err.message : 'It could not be saved.').slice(0, 600) });
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

register({
  name: 'ambition_say',
  effect: 'mutate',
  confirm: 'never',
  description:
    "Keep something John is working towards, so jkai thinks about it on its own from now on. Only when he says he wants it kept or worked on. 'words' must be copied exactly from a message he wrote in this chat, the whole sentence, every character: never tidy, shorten, correct or suggest it. If he has not said it as a sentence, ask him to say it in his own words. Five at most can be active.",
  parameters: {
    type: 'object',
    properties: { words: { type: 'string', description: 'His sentence, copied letter for letter from his message.' } },
    required: ['words'],
  },
  category: 'Ambitions',
  toolset: 'ambitions',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const here = inHisChat('ambition_say', ctx);
    if ('success' in here) return here;
    const words = str(args.words);
    try {
      if (!words || !(await heWrote(here.thread, words))) return { success: false, error: NOT_HIS_WORDS };
      const { sayAmbition } = await import('$lib/brain/ambitions.server');
      const a = await sayAmbition(words, { thread: here.thread });
      const { lookAtSaid } = await import('$lib/brain/look.server');
      await lookAtSaid(a);
      return { success: true, data: { id: a.id, words: a.words, message: 'Kept, in his words. The first look has begun, or will as soon as there is room for it.' } };
    } catch (err) {
      return failed(err);
    }
  },
});

register({
  name: 'ambitions',
  effect: 'read',
  description:
    "What John is working towards: each ambition in his own words, where it stands, the limits he gave, the questions still open (with their ids) and when it is looked at next. Use for \"what am I working on\", \"how is that going\" or before noting something that bears on one. Read-only.",
  parameters: {
    type: 'object',
    properties: { all: { type: 'boolean', description: 'Include resting, met and dropped ones. Default false.' } },
    required: [],
  },
  category: 'Ambitions',
  toolset: 'ambitions',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('ambitions', ctx);
    if (refused) return refused;
    try {
      const { listAmbitions, viewsOf } = await import('$lib/brain/ambitions.server');
      const views = await viewsOf(await listAmbitions(args.all === true ? {} : { states: ['active'] }));
      return {
        success: true,
        data: {
          count: views.length,
          ambitions: views.map((a) => ({
            id: a.id,
            words: a.words,
            state: a.state,
            line: a.line,
            now: a.under.now ?? null,
            limits: a.under.limits ?? null,
            measure: a.under.measure ?? null,
            open: (a.under.asks ?? []).filter((q) => q.state !== 'known').map((q) => ({ id: q.id, text: q.text, for: q.state === 'him' ? 'him' : 'jkai to find out' })),
            nextLookAt: a.nextLookAt,
          })),
        },
      };
    } catch (err) {
      return failed(err);
    }
  },
});

const KINDS = ['limit', 'answer', 'close'] as const;

register({
  name: 'ambition_note',
  effect: 'mutate',
  confirm: 'never',
  description:
    "Note something John said in this chat that bears on one of his ambitions. kind 'limit': something that rules an answer out. 'answer': he answered one of its open questions. 'close': one of its open questions no longer matters. 'text' is your short note of what he said, never more than he said. It never ends an ambition. Take the ids from ambitions.",
  parameters: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'The ambition.' },
      kind: { type: 'string', enum: [...KINDS] },
      text: { type: 'string', description: 'What he said, short and plain.' },
      ask: { type: 'string', description: 'The open question, for answer and close.' },
    },
    required: ['id', 'kind', 'text'],
  },
  category: 'Ambitions',
  toolset: 'ambitions',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const here = inHisChat('ambition_note', ctx);
    if ('success' in here) return here;
    const kind = KINDS.find((k) => k === args.kind);
    if (!kind || !str(args.id)) return { success: false, error: 'id and a kind of limit, answer or close are required.' };
    try {
      const { noteFromChat } = await import('$lib/brain/ambitions.server');
      const a = await noteFromChat(str(args.id), { kind, text: str(args.text), ask: str(args.ask) || undefined, thread: here.thread });
      if (kind === 'answer') await import('$lib/brain/look.server').then((m) => m.lookAtSaid(a, true));
      return { success: true, data: { message: 'Noted.' } };
    } catch (err) {
      return failed(err);
    }
  },
});
