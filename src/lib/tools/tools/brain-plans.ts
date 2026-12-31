// The plans jkai can offer, and the record of what it has done (`$lib/brain`).
//
// Offering is not doing. A plan runs when he presses its card, or by itself only
// under the rules in `plans.ts`: nothing here can approve one.

import { and, desc, gte, inArray, isNotNull } from 'drizzle-orm';
import { normalisePrincipal } from '../invoke-contract';
import { fallbackPrincipal } from '../in-process-principal';
import { register, type ToolExecContext } from '../registry-internal';
import { refuseUnlessOwner } from './owner-only';

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const failure = (what: string, err: unknown) => ({ success: false as const, error: `${what}: ${err instanceof Error ? err.message : String(err)}`.slice(0, 600) });

/** He is in this chat and it is his: only then may his asking start a plan. */
const inHisChat = (ctx?: ToolExecContext): boolean => {
  const p = normalisePrincipal(ctx?.principal ?? fallbackPrincipal(ctx));
  return p.principalId === 'owner' && p.attended && !!ctx?.conversationId;
};

const STEP = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['read', 'think', 'research', 'act', 'ask', 'wait'] },
    title: { type: 'string', description: 'What this step does, as he would read it.' },
    detail: { type: 'string', description: 'More on it, when the title is not enough. For think and later steps, what to work out or write.' },
    tool: { type: 'string', description: 'For read and act: the exact tool name.' },
    args: { type: 'object', description: 'For read and act: the exact arguments. An act with these runs with these and nothing else.' },
    limits: { type: 'object', description: 'For an act whose arguments are worked out later and can be taken back: every argument named, each with is, in, max, starts or any.' },
    maxUses: { type: 'number', description: 'With limits: the most calls it may make, up to 10.' },
    later: { type: 'boolean', description: 'For an act whose words can only be written after earlier steps. It stops then and shows him the exact words.' },
    question: { type: 'string', description: 'For ask: the question to him. For research: the question to look into, with no name, place, money or health of his in it.' },
    runAfter: { type: 'string', description: 'Not before this date and time.' },
    waitFor: { type: 'object', description: 'For wait, an event: { type, match, by }, where by is the latest it waits.' },
  },
  required: ['kind', 'title'],
} as const;

register({
  name: 'plan_offer',
  effect: 'mutate',
  confirm: 'never',
  description:
    'Offer John a plan: work of up to 12 steps that carries on after he leaves the chat. It goes on his one list for him to press Do it; reading, thinking and asking start by themselves. Set start only when he has just asked you, in this chat, to do it now. A step that messages somebody, spends, deletes or publishes never starts without his press. Every act must be one code can check afterwards; building a workflow or a watch, changing when one runs and switching one off all can. Unlocking or opening anything, keys and passwords, making tools and builds can never be in a plan. Offering is not doing: never say it is done.',
  parameters: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'The act itself, as a sentence: "Put two practice sessions in the diary".' },
      why: { type: 'string', description: 'One line: why this.' },
      steps: { type: 'array', items: STEP, description: 'In order. Each waits for the one before.' },
      ambition_id: { type: 'string', description: 'The ambition it serves, if any.' },
      checked: { type: 'array', items: { type: 'string' }, description: 'What you checked before offering it, a line each.' },
      touches: { type: 'array', items: { type: 'string' }, description: 'What it will touch, a line each: the diary, a file, a person.' },
      start: { type: 'boolean', description: 'He asked in this chat for this to be done now.' },
      replaces: { type: 'string', description: 'The id of the offered plan this one takes the place of. Always set it when he asks for a plan to be changed; plan_look has the ids.' },
      note: { type: 'string', description: 'The id of the daydream note it came from, if any.' },
    },
    required: ['title', 'why', 'steps'],
  },
  category: 'Plans',
  toolset: 'plans',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('plan_offer', ctx);
    if (refused) return refused;
    try {
      const [{ offerPlan }, { isHeld }] = await Promise.all([import('$lib/brain/plans.server'), import('$lib/brain/hold.server')]);
      const note = text(args.note);
      const plan = await offerPlan({
        ambitionId: text(args.ambition_id) || undefined,
        origin: { ...(ctx?.conversationId ? { thread: ctx.conversationId } : {}), ...(note ? { note } : {}) },
        title: text(args.title),
        why: text(args.why),
        steps: Array.isArray(args.steps) ? args.steps : [],
        checked: Array.isArray(args.checked) ? args.checked.map(String) : [],
        touches: Array.isArray(args.touches) ? args.touches.map(String) : [],
        ...(args.start === true && inHisChat(ctx) ? { asked: true as const } : {}),
        replaces: text(args.replaces) || undefined,
      });
      const says =
        plan.state === 'offered'
          ? 'It is on his list, waiting for him to press Do it. Nothing has been done yet. Tell him what it will do.'
          : (await isHeld())
            ? 'He has everything on hold, so nothing has started. It starts when he presses Carry on. Tell him so.'
            : 'It has started. It is not done until its steps say so; plan_look shows where it has got to.';
      return { success: true, data: { id: plan.id, state: plan.state, title: plan.title, steps: plan.steps.map((s) => s.title), says } };
    } catch (err) {
      return failure('It was not offered', err);
    }
  },
});

register({
  name: 'plan_look',
  effect: 'read',
  description:
    'Where John’s plans have got to: those offered and waiting for him, running, or stopped for his answer, with every step, what was seen afterwards and why it stopped. Give an id for one plan, finished ones included. Read-only; only he can approve, stop or answer one, on its card.',
  parameters: { type: 'object', properties: { id: { type: 'string', description: 'One plan. Leave out for all that are open.' } }, required: [] },
  category: 'Plans',
  toolset: 'plans',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('plan_look', ctx);
    if (refused) return refused;
    try {
      const { loadPlan, openPlans } = await import('$lib/brain/plans.server');
      const id = text(args.id);
      const one = id ? await loadPlan(id) : null;
      if (id && !one) return { success: false, error: 'There is no plan with that id.' };
      const plans = (one ? [one] : await openPlans()).map((p) => ({
        id: p.id,
        title: p.title,
        why: p.why,
        state: p.state,
        ...(p.asks ? { waitingForHim: p.asks.text } : {}),
        steps: p.steps.map((s) => ({ title: s.title, state: s.state, ...(s.exact.length ? { exactly: s.exact } : {}), ...(s.proof ? { seen: s.proof } : {}), ...(s.undo ? { undoId: s.undo } : {}) })),
      }));
      return { success: true, data: { plans } };
    } catch (err) {
      return failure('The plans could not be read', err);
    }
  },
});

register({
  name: 'what_i_did',
  effect: 'read',
  description:
    'What jkai has changed and finished lately, newest first: every change it made through a tool (what, when, whether it worked, and an undo id where he can take it back), and the pieces of work it finished. Use for "what did you do", "did you actually do that" and "what have you been up to". A change that is not listed here was not made. Read-only.',
  parameters: { type: 'object', properties: { days: { type: 'number', minimum: 1, maximum: 30, description: 'How far back. Default 2.' } }, required: [] },
  category: 'Plans',
  toolset: 'plans',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('what_i_did', ctx);
    if (refused) return refused;
    const days = typeof args.days === 'number' && Number.isFinite(args.days) ? Math.max(1, Math.min(30, args.days)) : 2;
    const since = new Date(Date.now() - days * 86_400_000);
    try {
      const [{ db }, { jkaiAct, jkaiRun }] = await Promise.all([import('$lib/db'), import('$lib/db/schema')]);
      const [acts, runs] = await Promise.all([
        db.select().from(jkaiAct).where(gte(jkaiAct.at, since)).orderBy(desc(jkaiAct.id)).limit(60),
        db
          .select()
          .from(jkaiRun)
          .where(and(gte(jkaiRun.startedAt, since), isNotNull(jkaiRun.endedAt), inArray(jkaiRun.state, ['done', 'failed', 'stopped'])))
          .orderBy(desc(jkaiRun.startedAt))
          .limit(30),
      ]);
      return {
        success: true,
        data: {
          changes: acts.map((a) => ({
            at: a.at.toISOString(),
            with: a.tool.replace(/_/g, ' '),
            said: a.said ?? '',
            outcome: a.undoneAt ? 'taken back since' : a.state === 'done' ? 'done' : a.state === 'failed' ? 'did not work' : 'started, and may or may not have happened',
            ...(a.state === 'done' && a.undo && !a.undoneAt ? { undoId: a.id } : {}),
            ...(a.planId ? { planId: a.planId } : {}),
          })),
          finished: runs.map((r) => ({ at: r.startedAt.toISOString(), what: r.title, outcome: r.state, ...(r.detail ? { came: r.detail } : {}), ...(r.error ? { why: r.error } : {}) })),
        },
      };
    } catch (err) {
      return failure('The record could not be read', err);
    }
  },
});
