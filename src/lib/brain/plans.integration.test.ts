/**
 * Plans against Postgres: a step is run once, a yes covers exactly what was read,
 * and one that may have happened is never tried again. Every outside service and
 * the model are faked.
 *
 * Excluded from the ordinary merge gate with the other integration tests. Run:
 *   npx vitest run src/lib/brain/plans.integration.test.ts
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq, inArray, sql } from 'drizzle-orm';

const h = vi.hoisted(() => ({ held: false, replies: [] as string[], pushed: [] as Array<{ title: string; body: string }> }));
vi.mock('$env/dynamic/private', () => ({ env: process.env }));
// Hold itself is tested against the table in `brain.integration.test.ts`, which runs beside this.
vi.mock('./hold.server', () => ({ isHeld: async () => h.held, readHold: async () => ({ on: h.held, at: null }) }));
vi.mock('$lib/llm/client', () => ({ getLLMClient: async () => ({ client: {}, model: 'test' }) }));
vi.mock('$lib/llm/tool-loop', () => ({ runToolLoop: async () => ({ reply: h.replies.shift() ?? 'Thought about it.' }) }));
vi.mock('$lib/daydream/model', () => ({ resolveDaydreamModel: async () => ({ provider: 'test' }) }));
vi.mock('$lib/server/notify', () => ({ notifyOwner: async (n: { title: string; body: string }) => (h.pushed.push(n), { raised: true, id: 'n' }) }));

import { db } from '$lib/db';
import { jkaiAct, jkaiAmbition, jkaiAmbitionLog, jkaiEvidenceResults, jkaiPlan, jkaiPlanStep, jkaiRun, platformEvents } from '$lib/db/schema';
import { loadToolRegistry } from '$lib/tools/load-registry';
import { register, unregister, type ToolDefinition } from '$lib/tools/registry-internal';
import { ownerActionPrincipal, unattendedPrincipal } from '$lib/tools/in-process-principal';
import { answerWaiting } from '$lib/today/waiting.server';
import { takeBack } from './acts.server';
import { oneAtATime } from './alone.fixture';
import { approvePlan, approveStep, declinePlan, keptPlan, failedPlans, lapseOffers, loadPlan, offerPlan, stopPlan, type OfferPlan, type OfferStep } from './plans.server';
import { runDueSteps } from './runner.server';

await oneAtATime();

const RUN = `itest-${crypto.randomUUID().slice(0, 8)}`;
const AMBITION = `${RUN}-ambition`;
const THREAD = `${RUN}-thread`;
const CHAT = `${RUN}-chat`;
const ids: string[] = [];

// ── The outside world, faked ────────────────────────────────────────────────

const world = {
  diary: [] as Array<{ id: string; uid: string; url: string; title: string; start: string; calendar: string }>,
  sent: [] as Array<Record<string, unknown>>,
  /** The diary takes the call and keeps nothing. */
  forgets: false,
  reads: 0,
};
const S = { type: 'string' };
const fake = (name: string, effect: 'read' | 'mutate' | 'destructive', properties: Record<string, unknown>, required: string[], handler: ToolDefinition['handler']): ToolDefinition => ({
  name, effect, confirm: effect === 'destructive' ? 'always' : 'never', description: name, category: 'Test', toolset: 'core',
  parameters: { type: 'object', properties, required }, handler,
});
const FAKES: ToolDefinition[] = [
  fake('apple_calendar_list', 'read', { dateRangeStart: S, dateRangeEnd: S }, [], async () => ({ success: true, data: { events: world.diary } })),
  fake('apple_calendar_create', 'mutate', { calendar: S, title: S, start: S }, ['calendar', 'title', 'start'], async (a) => {
    const uid = crypto.randomUUID();
    const entry = { id: `https://diary.invalid/${uid}`, uid, url: `https://diary.invalid/${uid}`, title: String(a.title), start: String(a.start), calendar: String(a.calendar) };
    if (!world.forgets) world.diary.push(entry);
    // The real one answers with the diary's own way of writing a time.
    return { success: true, data: { ...entry, id: uid, start: entry.start.replace(/[-:]/g, '').replace('.000', '') } };
  }),
  fake('apple_calendar_delete', 'destructive', { calendar: S, eventId: S }, ['eventId'], async (a) => {
    world.diary = world.diary.filter((e) => e.url !== a.eventId);
    return { success: true, data: {} };
  }),
  fake('whatsapp_send', 'destructive', { to: S, message: S }, ['to', 'message'], async (a) => {
    world.sent.push(a);
    return { success: true, data: { sent: true, messageId: `m${world.sent.length}` } };
  }),
  fake('publish_page', 'destructive', { slug: S, content: S }, ['slug', 'content'], async () => ({ success: true, data: {} })),
  fake('news_search', 'read', { query: S }, [], async () => ({ success: true, data: { seen: ++world.reads } })),
];

beforeAll(async () => {
  await loadToolRegistry();
  for (const t of FAKES) {
    unregister(t.name);
    register(t);
  }
  await db.insert(jkaiAmbition).values({
    id: AMBITION,
    words: 'Play a whole piece on the piano without stopping',
    ground: 'make',
    may: [{ id: 's1', label: 'Practice in the diary', tool: 'apple_calendar_create', limits: { calendar: { is: 'Practice' }, title: { starts: 'Piano' }, start: { any: true } }, on: true, perDay: 2 }],
  });
}, 120_000);

beforeEach(() => {
  h.held = false;
  h.replies = [];
  h.pushed = [];
  world.sent = [];
  world.forgets = false;
});

afterAll(async () => {
  if (ids.length) {
    await db.delete(jkaiAct).where(inArray(jkaiAct.planId, ids));
    await db.delete(jkaiRun).where(inArray(jkaiRun.planId, ids));
    await db.delete(jkaiPlan).where(inArray(jkaiPlan.id, ids));
  }
  // Calls made outside a plan's steps: the offer through the tool, the undo, and the bare grant calls.
  await db.delete(jkaiAct).where(sql`${jkaiAct.conversationId} = ${CHAT} OR ${jkaiAct.args}->>'eventId' LIKE 'https://diary.invalid/%' OR (${jkaiAct.tool} = 'whatsapp_send' AND ${jkaiAct.args}->>'to' = 'teacher')`);
  await db.delete(jkaiEvidenceResults).where(inArray(jkaiEvidenceResults.conversationId, [THREAD, CHAT]));
  await db.delete(platformEvents).where(sql`${platformEvents.payload}->>'title' = ${`Lesson ${RUN}`}`);
  await db.delete(jkaiAmbitionLog).where(eq(jkaiAmbitionLog.ambitionId, AMBITION));
  await db.delete(jkaiAmbition).where(eq(jkaiAmbition.id, AMBITION));
});

// ── Helpers ─────────────────────────────────────────────────────────────────

const offer = async (steps: OfferStep[], o: Partial<OfferPlan> = {}) => {
  const plan = await offerPlan({ origin: {}, title: `Practise the piano ${RUN}`, why: 'So the piece comes together.', steps, ...o });
  ids.push(plan.id);
  return plan;
};
const press = { by: 'session' as const };
const approve = async (steps: OfferStep[], o: Partial<OfferPlan> = {}) => {
  const plan = await offer(steps, o);
  return plan.state === 'offered' ? approvePlan(plan.id, plan.version, press) : plan;
};
const reload = async (id: string) => (await loadPlan(id))!;
const stepsOf = async (id: string) => (await keptPlan(id))!.steps;

const DIARY = { calendar: 'Practice', title: 'Piano scales', start: '2027-01-04T18:00:00Z' };
const create: OfferStep = { kind: 'act', title: 'Put practice in the diary', tool: 'apple_calendar_create', args: DIARY };
const send: OfferStep = { kind: 'act', title: 'Tell the teacher', tool: 'whatsapp_send', args: { to: 'teacher', message: 'Monday at six?' } };
const think: OfferStep = { kind: 'think', title: 'Work out what to practise' };

/** A step taken up by a worker, as the runner leaves it just before the tool. */
async function leased(steps: OfferStep[] = [send]) {
  const view = await approve(steps);
  const [step] = await stepsOf(view.id);
  await db.update(jkaiPlanStep).set({ state: 'running', leaseBy: 'w', leaseUntil: sql`now() + interval '1 minute'` }).where(eq(jkaiPlanStep.id, step.id));
  const { plan } = (await keptPlan(view.id))!;
  const planGrant = { planId: view.id, stepId: step.id, generation: plan.generation, specHash: plan.specHash, worker: 'w' };
  const registry = await loadToolRegistry();
  const run = (args: Record<string, unknown> = { to: 'teacher', message: 'Monday at six?' }, grant: typeof planGrant | undefined = planGrant) =>
    registry.executeTool('whatsapp_send', args, { emit: () => {}, principal: unattendedPrincipal('jkai-plan', ['whatsapp_send'], 'heartbeat'), principalId: 'owner', planGrant: grant });
  return { view, step, planGrant, run };
}

// ── A grant ─────────────────────────────────────────────────────────────────

describe('the grant', () => {
  it('lets the exact call through once, and nothing without it', async () => {
    const { run, planGrant } = await leased();
    expect((await run(undefined, undefined)).success).toBe(true);
    // Without a grant nothing changes: the call meets the ordinary rules.
    const registry = await loadToolRegistry();
    world.sent = [];
    const bare = await registry.executeTool('whatsapp_send', { to: 'teacher', message: 'x' }, { emit: () => {}, principal: unattendedPrincipal('itest', undefined, 'heartbeat') });
    expect([bare.success, world.sent.length]).toEqual([false, 0]);
    expect((await run(undefined, planGrant)).error).toContain('changed or stopped');
  });

  it('refuses a changed argument, a changed version, an ended lease, a stopped plan and a spent use', async () => {
    const changed = await leased();
    expect((await changed.run({ to: 'teacher', message: 'Tuesday?' })).error).toContain('not the ones in the plan');
    expect((await changed.run(undefined, { ...changed.planGrant, generation: changed.planGrant.generation + 1 })).success).toBe(false);
    expect((await changed.run(undefined, { ...changed.planGrant, specHash: 'x' })).success).toBe(false);
    expect((await changed.run(undefined, { ...changed.planGrant, worker: 'another' })).success).toBe(false);
    await db.update(jkaiPlanStep).set({ leaseUntil: sql`now() - interval '1 second'` }).where(eq(jkaiPlanStep.id, changed.step.id));
    expect((await changed.run()).success).toBe(false);
    await stopPlan(changed.view.id);

    const stopped = await leased();
    await stopPlan(stopped.view.id);
    expect((await stopped.run()).success).toBe(false);
    expect(world.sent).toHaveLength(0);

    const spent = await leased();
    expect((await spent.run()).success).toBe(true);
    expect((await spent.run()).success).toBe(false);
    expect(world.sent).toHaveLength(1);
  });
});

// ── What may start ──────────────────────────────────────────────────────────

describe('a yes', () => {
  it('is never silence, and never a changed plan', async () => {
    const plan = await offer([send]);
    expect(plan.state).toBe('offered');
    await expect(approvePlan(plan.id, '1.other', press)).rejects.toMatchObject({ status: 409 });
    await db.update(jkaiPlan).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(jkaiPlan.id, plan.id));
    await expect(approvePlan(plan.id, plan.version, press)).rejects.toMatchObject({ status: 409 });
    await lapseOffers();
    expect((await reload(plan.id)).state).toBe('declined');
    await runDueSteps(new Date());
    expect(world.sent).toHaveLength(0);
  });

  it('for a serious step is never a standing yes or the chat’s, and unlocking is refused at the offer', async () => {
    const plan = await offer([send], { ambitionId: AMBITION, origin: { thread: THREAD }, asked: true });
    expect(plan).toMatchObject({ state: 'offered', faceId: true });
    for (const by of ['chat', 'standing'] as const) await expect(approvePlan(plan.id, plan.version, { by, thread: THREAD })).rejects.toMatchObject({ status: 409 });
    await declinePlan(plan.id, plan.version);
    await expect(offer([{ kind: 'act', title: 'Unlock', tool: 'ha_call_service', args: { domain: 'lock', service: 'unlock', entity_id: 'lock.door' } }])).rejects.toMatchObject({ status: 400 });
  });

  it('to publishing is always his own press, and never to a post whose words are not on the card', async () => {
    const publish: OfferStep = { kind: 'act', title: 'Publish it', tool: 'publish_page', args: { slug: `${RUN}-page`, content: '<p>Scales</p>' } };
    const asked = { origin: { thread: THREAD }, asked: true as const };
    // Nothing is known to have been read, and still it waits: what the chat was given is not known here.
    expect((await offer([publish], asked)).state).toBe('offered');
    const live = { kind: 'act' as const, title: 'Put the draft live', tool: 'blog_update' };
    await expect(offer([{ ...live, args: { id: 12, status: 'published' } }])).rejects.toMatchObject({ status: 400 });
    expect((await offer([{ ...live, args: { id: 12, status: 'published', content: 'Scales, then a tune.' } }])).steps[0].exact).toContainEqual({ label: 'Words', value: 'Scales, then a tune.' });
  });

  it('offered by the tool, starts at once only when he asked in a chat he is in', async () => {
    const registry = await loadToolRegistry();
    const offered = async (principal: ReturnType<typeof unattendedPrincipal>, start: boolean) => {
      const args = { title: `Practise the piano ${RUN}`, why: 'You asked.', start, steps: [create] };
      const out = await registry.executeTool('plan_offer', args, { emit: () => {}, conversationId: CHAT, principal });
      const data = out.data as { id: string; state: string };
      ids.push(data.id);
      await stopPlan(data.id);
      return data.state;
    };
    expect(await offered(unattendedPrincipal('itest', ['plan_offer']), true)).toBe('offered');
    expect(await offered(ownerActionPrincipal('itest'), false)).toBe('offered');
    expect(await offered(ownerActionPrincipal('itest'), true)).toBe('running');
  });

  it('counts once, however many places it is pressed in', async () => {
    const plan = await offer([send]);
    const pressed = await Promise.allSettled([approvePlan(plan.id, plan.version, press), approvePlan(plan.id, plan.version, { by: 'device' }), approvePlan(plan.id, plan.version, press)]);
    expect(pressed.filter((p) => p.status === 'fulfilled')).toHaveLength(1);
    await Promise.all([runDueSteps(new Date()), runDueSteps(new Date())]);
    expect(world.sent).toHaveLength(1);
  });

  it('to deleting an entry names the entry, not only its number', async () => {
    const [event] = (world.diary = [{ id: 'https://diary.invalid/x', uid: 'x', url: 'https://diary.invalid/x', title: 'Old lesson', start: '2027-01-04T18:00:00Z', calendar: 'Practice' }]);
    const plan = await offer([{ kind: 'act', title: 'Tidy the diary', tool: 'apple_calendar_delete', args: { calendar: 'Practice', eventId: event.id } }]);
    expect(plan.steps[0].exact[0]).toMatchObject({ label: 'Which one', value: expect.stringContaining('Old lesson, Monday') });
    await declinePlan(plan.id, plan.version);
    world.diary = [];
  });

  it('to a plan does not publish what was written after private things were read: that is asked again', async () => {
    const page: OfferStep = { kind: 'act', title: 'Publish it', tool: 'publish_page', args: { slug: `${RUN}-own`, content: '<p>Scales</p>' } };
    const plan = await approve([{ kind: 'read', title: 'Look at the week', tool: 'apple_calendar_list', args: {} }, page], { origin: { thread: CHAT } });
    await runDueSteps(new Date());
    const stopped = await reload(plan.id);
    expect(stopped).toMatchObject({ state: 'waiting', faceId: true, asks: { kind: 'yes', step: stopped.steps[1].id } });
    expect(stopped.steps[0].state).toBe('done');
    await stopPlan(plan.id);
  });

  it('closes the offer it replaces', async () => {
    const old = await offer([send]);
    await offer([send], { replaces: old.id });
    expect((await reload(old.id)).state).toBe('declined');
  });

  it('answered on the one list is the same yes, signed for when the step is serious', async () => {
    const plan = await offer([send]);
    const answer = (op: string, version: string | null = plan.version) => answerWaiting({ id: `prop:${plan.id}`, op, text: '', version });
    expect((await answer('do')).status).toBe(400);
    expect((await answer('sign', '1.other')).status).toBe(409);
    expect((await answer('sign')).status).toBe(200);
    await runDueSteps(new Date());
    expect((await reload(plan.id)).state).toBe('done');
    expect(world.sent).toEqual([{ to: 'teacher', message: 'Monday at six?' }]);
  });
});

// ── Running ─────────────────────────────────────────────────────────────────

describe('running', () => {
  it('runs a step once however many workers look, proves it, and can take it back', async () => {
    const before = world.diary.length;
    const plan = await approve([think, create]);
    await Promise.all([runDueSteps(new Date()), runDueSteps(new Date()), runDueSteps(new Date())]);
    await runDueSteps(new Date());
    const done = await reload(plan.id);
    expect(done.state).toBe('done');
    expect(done.steps[1]).toMatchObject({ state: 'done', proof: 'I read the entry back from your diary.' });
    expect(world.diary).toHaveLength(before + 1);
    const acts = await db.select().from(jkaiAct).where(and(eq(jkaiAct.planId, plan.id), eq(jkaiAct.tool, 'apple_calendar_create')));
    expect(acts).toHaveLength(1);
    expect(acts[0]).toMatchObject({ stepId: done.steps[1].id, id: done.steps[1].undo });
    expect((await takeBack(acts[0].id)).ok).toBe(true);
    expect(world.diary).toHaveLength(before);
  });

  it('starts by itself inside a standing yes, and not outside it', async () => {
    const inside = await offer([create], { ambitionId: AMBITION });
    expect(inside.state).toBe('running');
    await runDueSteps(new Date());
    expect((await reload(inside.id)).state).toBe('done');
    const outside = await offer([{ ...create, args: { ...DIARY, calendar: 'Work' } }], { ambitionId: AMBITION });
    expect(outside.state).toBe('offered');
    await declinePlan(outside.id);
  });

  it('starts nothing while on hold', async () => {
    const plan = await approve([send]);
    h.held = true;
    await runDueSteps(new Date());
    expect([(await reload(plan.id)).steps[0].state, world.sent.length]).toEqual(['todo', 0]);
    await stopPlan(plan.id);
  });

  it('never tries again what may have happened: a check that disagrees, or a worker that went away', async () => {
    world.forgets = true;
    const unseen = await approve([create, send]);
    await runDueSteps(new Date());
    world.forgets = false;
    await runDueSteps(new Date());
    const failed = await reload(unseen.id);
    expect(failed.state).toBe('failed');
    expect(failed.steps.map((s) => s.state)).toEqual(['unsure', 'skipped']);
    expect(h.pushed).toEqual([expect.objectContaining({ title: 'A plan has stopped', body: 'It is on your list.' })]);

    const { view, step, run } = await leased();
    expect((await run()).success).toBe(true);
    await db.update(jkaiPlanStep).set({ leaseUntil: sql`now() - interval '1 second'` }).where(eq(jkaiPlanStep.id, step.id));
    await runDueSteps(new Date());
    await runDueSteps(new Date());
    expect((await reload(view.id)).steps[0].state).toBe('unsure');
    expect(world.sent).toHaveLength(1);
  });

  it('takes an act up again when its worker went away before its use was spent, and does it once', async () => {
    const { view, step } = await leased();
    await db.update(jkaiPlanStep).set({ leaseUntil: sql`now() - interval '1 second'` }).where(eq(jkaiPlanStep.id, step.id));
    await Promise.all([runDueSteps(new Date()), runDueSteps(new Date())]);
    await runDueSteps(new Date());
    expect((await reload(view.id)).state).toBe('done');
    expect(world.sent).toHaveLength(1);
  });

  it('tells him of an act that may have happened even when he had stopped the plan', async () => {
    const { view, step, run } = await leased();
    expect((await run()).success).toBe(true);
    await stopPlan(view.id);
    expect((await reload(view.id)).steps[0].state).toBe('running');
    await db.update(jkaiPlanStep).set({ leaseUntil: sql`now() - interval '1 second'` }).where(eq(jkaiPlanStep.id, step.id));
    await runDueSteps(new Date());
    expect((await failedPlans()).map((p) => p.id)).toContain(view.id);
    expect(h.pushed).toEqual([]);
  });

  it('is waiting, not at work, while its next step is days away', async () => {
    const plan = await approve([think, { ...think, runAfter: new Date(Date.now() + 3 * 86_400_000).toISOString() }]);
    await runDueSteps(new Date());
    const [run] = await db.select().from(jkaiRun).where(eq(jkaiRun.planId, plan.id));
    expect(run).toMatchObject({ state: 'waiting', endedAt: null });
    await stopPlan(plan.id);
  });

  it('stops to show words written later, and sends exactly what he read', async () => {
    h.replies = ['Ask for Monday.', '{"to":"teacher","message":"Could we do Monday at six?"}', '{"to":"teacher","message":"Something else"}'];
    const plan = await approve([think, { kind: 'act', title: 'Write to the teacher', tool: 'whatsapp_send', later: true }]);
    await runDueSteps(new Date());
    const waiting = await reload(plan.id);
    expect(world.sent).toHaveLength(0);
    expect(waiting).toMatchObject({ state: 'waiting', faceId: true, asks: { kind: 'yes' } });
    expect(waiting.steps[1].exact).toContainEqual(expect.objectContaining({ value: 'Could we do Monday at six?' }));
    expect(h.pushed).toHaveLength(1);
    // The version he read before the words were there is no yes to them.
    await expect(approveStep(plan.id, plan.version, waiting.asks!.step, press)).rejects.toMatchObject({ status: 409 });
    await approveStep(plan.id, waiting.version, waiting.asks!.step, press);
    await runDueSteps(new Date());
    expect((await reload(plan.id)).state).toBe('done');
    expect(world.sent).toEqual([{ to: 'teacher', message: 'Could we do Monday at six?' }]);
  });

  it('asks a question, waits for his words, and carries on with them', async () => {
    const plan = await approve([{ kind: 'ask', title: 'Ask which evening', question: 'Which evening suits you?' }, think]);
    await runDueSteps(new Date());
    expect((await reload(plan.id)).asks).toMatchObject({ kind: 'words', text: 'Which evening suits you?' });
    await runDueSteps(new Date());
    expect((await reload(plan.id)).steps[1].state).toBe('todo');
    expect((await answerWaiting({ id: `prop:${plan.id}`, op: 'answer', text: 'Monday', version: null })).status).toBe(200);
    await runDueSteps(new Date());
    expect((await reload(plan.id)).state).toBe('done');
  });

  it('fills a bounded act inside its limits, and runs nothing written outside them', async () => {
    const before = world.diary.length;
    const bounded: OfferStep = { kind: 'act', title: 'Put practice in the diary', tool: 'apple_calendar_create', limits: { calendar: { is: 'Practice' }, title: { starts: 'Piano' }, start: { any: true } }, maxUses: 2 };
    const written = JSON.stringify([DIARY, { ...DIARY, title: 'Piano pieces' }]);
    h.replies = [written];
    const inside = await approve([bounded]);
    await runDueSteps(new Date());
    expect((await reload(inside.id)).state).toBe('done');
    expect(world.diary).toHaveLength(before + 2);

    h.replies = Array(3).fill(JSON.stringify([{ ...DIARY, calendar: 'Work' }]));
    const outside = await approve([bounded]);
    for (let i = 0; i < 3; i++) await runDueSteps(new Date());
    expect((await reload(outside.id)).state).toBe('failed');
    expect(world.diary).toHaveLength(before + 2);
  });

  it('waits for an event that matches, and gives up at the latest time', async () => {
    const wait = (by: Date): OfferStep => ({ kind: 'wait', title: 'Wait for the teacher', waitFor: { type: 'news.item', match: [{ key: 'title', op: 'contains', value: RUN }], by: by.toISOString() } });
    const plan = await approve([wait(new Date(Date.now() + 86_400_000))]);
    await runDueSteps(new Date());
    expect((await reload(plan.id)).steps[0].state).toBe('waiting');
    await db.insert(platformEvents).values({ id: crypto.randomUUID(), type: 'news.item', payload: { title: `Lesson ${RUN}` }, dispatchedAt: new Date() });
    await db.update(jkaiPlanStep).set({ leaseUntil: null }).where(eq(jkaiPlanStep.planId, plan.id));
    await runDueSteps(new Date());
    expect((await reload(plan.id)).state).toBe('done');

    const late = await approve([{ kind: 'wait', title: 'Wait', waitFor: { type: 'news.item', match: [{ key: 'title', op: 'equals', value: 'never' }], by: new Date(Date.now() - 1000).toISOString() } }]);
    await runDueSteps(new Date());
    expect((await reload(late.id)).state).toBe('failed');

    // More came than one look takes, and the one it wants is the last of them.
    const busy = await approve([{ ...wait(new Date(Date.now() + 86_400_000)), waitFor: { type: 'news.item', match: [{ key: 'last', op: 'equals', value: RUN }], by: new Date(Date.now() + 86_400_000).toISOString() } }]);
    const from = Date.now() + 1000;
    await db.insert(platformEvents).values(Array.from({ length: 600 }, (_, i) => ({ id: crypto.randomUUID(), type: 'news.item', payload: { title: `Lesson ${RUN}`, ...(i === 599 ? { last: RUN } : {}) }, createdAt: new Date(from + i), dispatchedAt: new Date() })));
    for (let i = 0; i < 2; i++) {
      await runDueSteps(new Date());
      await db.update(jkaiPlanStep).set({ leaseUntil: null }).where(eq(jkaiPlanStep.planId, busy.id));
    }
    expect((await reload(busy.id)).state).toBe('done');
  });

  it('tries a read three times and then stops', async () => {
    const real = FAKES.find((t) => t.name === 'news_search')!;
    unregister('news_search');
    let calls = 0;
    register({ ...real, handler: async () => ({ success: false, error: `down ${++calls}` }) });
    const plan = await approve([{ kind: 'read', title: 'Look at the news', tool: 'news_search', args: {} }]);
    for (let i = 0; i < 4; i++) await runDueSteps(new Date());
    unregister('news_search');
    register(real);
    expect([calls, (await reload(plan.id)).state]).toEqual([3, 'failed']);
  });
});
