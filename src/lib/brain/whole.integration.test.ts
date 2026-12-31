/**
 * An ambition from the moment he says it to the record of what was done for it,
 * against Postgres and through the doors he uses: the routes and the one list.
 * The model is scripted, and the diary, the mail and the web are faked. The rest
 * is the real thing: the toolboxes, the names that stay at home, the grant, the
 * runner, the proof and Undo.
 *
 * It sets the real `jkai.hold` row and puts it back, and the runner takes up any
 * plan that is due, so it takes turns with the others here (`alone.fixture`).
 * Excluded from the ordinary merge gate with the other integration tests. Run:
 *   npx vitest run src/lib/brain/whole.integration.test.ts
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, inArray, like, sql } from 'drizzle-orm';

interface Asked {
  system: string;
  /** Everything it was given, tool results included. */
  all: string;
  tools: string[];
}
const h = vi.hoisted(() => {
  process.env.AUTH_ALLOWED_EMAILS = 'owner@example.org';
  return { calls: [] as Asked[], settle: {} as object, letters: [] as string[], wait: null as Promise<void> | null, pushed: [] as Array<{ title: string; body: string }> };
});
// The engine has its own test (./research.integration). Here nothing has been asked of it.
vi.mock('./research.server', () => ({ startResearch: async () => null, researchFor: async () => [] }));
vi.mock('$env/dynamic/private', () => ({ env: process.env }));
vi.mock('$lib/daydream/model', () => ({ resolveDaydreamModel: async () => ({ provider: 'test', modelId: 'test' }) }));
vi.mock('$lib/daydream/budget', () => ({ quotaGuard: () => ({ check: async () => ({ allowed: true }) }) }));
// The calendar he chose for what jkai puts in his diary.
vi.mock('$lib/daydream/act/act.server', async (orig) => ({ ...((await orig()) as object), actCalendar: async () => 'Practice' }));
vi.mock('$lib/server/notify', () => ({ notifyOwner: async (n: { title: string; body: string }) => (h.pushed.push(n), { raised: true, id: 'n' }) }));
vi.mock('$lib/llm/client', () => ({
  getLLMClient: async () => ({
    model: 'test',
    client: {
      chat: {
        completions: {
          create: async (req: { messages: Array<{ role: string; content: string }>; tools?: Array<{ function: { name: string } }> }) => {
            const system = req.messages[0].content;
            h.calls.push({ system, all: JSON.stringify(req.messages), tools: (req.tools ?? []).map((t) => t.function.name) });
            const looked = req.messages.some((m) => m.role === 'tool');
            const use = (name: string, args: object) => ({ choices: [{ message: { content: '', tool_calls: [{ id: 't1', type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }], usage: {} });
            const say = (content: string) => ({ choices: [{ message: { content }, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 10 } });
            if (system.startsWith('You are looking')) return looked ? say('Two evenings are free.') : use('diary', { from: '2027-01-01', to: '2027-01-14' });
            if (system.startsWith('You research')) return looked ? say('Practise the joins between sections.') : use('research_web_search', { query: 'how to play a piano piece without stopping' });
            if (system.startsWith('You keep')) {
              await h.wait;
              return say(JSON.stringify(h.settle));
            }
            if (system.startsWith('You begin')) return say('{}');
            if (system.startsWith('You write the arguments for the tool gmail_send')) return say(h.letters.shift() ?? 'nothing');
            throw new Error(`nobody scripted this call: ${system.slice(0, 80)}`);
          },
        },
      },
    },
  }),
}));

import { db } from '$lib/db';
import { appSettings, intelEntities, intelEntityTypes, jkaiAct, jkaiAmbition, jkaiAmbitionLog, jkaiPlan, jkaiRun } from '$lib/db/schema';
import { answerWaiting, loadWaiting } from '$lib/today/waiting.server';
import { ownerActionPrincipal } from '$lib/tools/in-process-principal';
import { loadToolRegistry } from '$lib/tools/load-registry';
import { register, unregister, type ToolDefinition } from '$lib/tools/registry-internal';
import { oneAtATime } from './alone.fixture';
import { actsPage } from './acts.server';
import { getAmbition, loadAmbitionPage, noteFromChat, setMay, silenceOf } from './ambitions.server';
import { HOLD_KEY } from './hold.server';
import { lookAt } from './look.server';
import { approvePlan, declinePlan, lapseOffers, loadPlan, offerPlan } from './plans.server';
import { gatherRoundUp } from './roundup.server';
import { runDueSteps } from './runner.server';
import type { AmbitionView, PlanView } from './types';
import { loadBrain } from './view.server';
import { POST as ambitionsRoute } from '../../routes/api/brain/ambitions/+server';
import { POST as plansRoute } from '../../routes/api/brain/plans/+server';
import { POST as actsRoute } from '../../routes/api/brain/acts/+server';
import { POST as holdRoute } from '../../routes/api/brain/hold/+server';

await oneAtATime();

/** Every ambition here ends with this, so only these are cleared up. */
const TAG = '(itest whole)';
const PIANO = `Play a whole piece on the piano without stopping ${TAG}`;
const PERSON = 'Ada Example';
const VENUE = 'Hill Street Music';
const LINK = 'https://example.org/joins';

// ── The outside world, faked ────────────────────────────────────────────────

const world = {
  diary: [] as Array<{ id: string; uid: string; url: string; title: string; start: string; end?: string; location?: string; calendar: string }>,
  sent: [] as Array<Record<string, unknown>>,
  searched: [] as string[],
};
const S = { type: 'string' };
const fake = (name: string, effect: 'read' | 'mutate' | 'destructive', properties: Record<string, unknown>, required: string[], handler: ToolDefinition['handler']): ToolDefinition => ({
  name, effect, confirm: effect === 'destructive' ? 'always' : 'never', description: name, category: 'Test', toolset: 'core',
  parameters: { type: 'object', properties, required }, handler,
});
const FAKES: ToolDefinition[] = [
  fake('apple_calendar_list', 'read', { calendar: S, dateRangeStart: S, dateRangeEnd: S }, [], async () => ({ success: true, data: { events: world.diary } })),
  fake('apple_calendar_create', 'destructive', { calendar: S, title: S, start: S, end: S }, ['calendar', 'title'], async (a) => {
    const uid = crypto.randomUUID();
    const url = `https://diary.invalid/${uid}`;
    const entry = { id: url, uid, url, title: String(a.title), start: String(a.start), end: String(a.end), calendar: String(a.calendar) };
    world.diary.push(entry);
    // The real one answers with the diary's own way of writing a time.
    return { success: true, data: { ...entry, id: uid, start: entry.start.replace(/[-:]/g, '').replace('.000', '') } };
  }),
  fake('apple_calendar_delete', 'destructive', { calendar: S, eventId: S }, ['calendar', 'eventId'], async (a) => {
    world.diary = world.diary.filter((e) => e.url !== a.eventId);
    return { success: true, data: {} };
  }),
  fake('gmail_send', 'destructive', { to: S, subject: S, bodyText: S }, ['to', 'subject'], async (a) => {
    world.sent.push(a);
    return { success: true, data: { messageId: `m${world.sent.length}` } };
  }),
  fake('research_web_search', 'read', { query: S }, ['query'], async (a) => {
    world.searched.push(JSON.stringify(a));
    return { success: true, data: { answer: `Practise the joins between sections. ${LINK}` } };
  }),
];

const mine = async () => (await db.select({ id: jkaiAmbition.id }).from(jkaiAmbition).where(like(jkaiAmbition.words, `%${TAG}`))).map((a) => a.id);
const personType = `itest-whole-type`;
let heldBefore: unknown = null;

async function clear(): Promise<void> {
  const ids = await mine();
  if (ids.length) {
    await db.delete(jkaiAct).where(inArray(jkaiAct.ambitionId, ids));
    await db.delete(jkaiRun).where(inArray(jkaiRun.ambitionId, ids));
    await db.delete(jkaiPlan).where(inArray(jkaiPlan.ambitionId, ids));
    await db.delete(jkaiAmbition).where(inArray(jkaiAmbition.id, ids));
  }
  // Undo is a call of its own, for no ambition.
  await db.delete(jkaiAct).where(sql`${jkaiAct.args}->>'eventId' LIKE 'https://diary.invalid/%'`);
}

beforeAll(async () => {
  await loadToolRegistry();
  for (const t of FAKES) {
    unregister(t.name);
    register(t);
  }
  heldBefore = (await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, HOLD_KEY)))[0]?.value ?? null;
  await clear();
  await db.insert(intelEntityTypes).values({ id: personType, name: 'person' }).onConflictDoNothing();
  const [type] = await db.select({ id: intelEntityTypes.id }).from(intelEntityTypes).where(eq(intelEntityTypes.name, 'person'));
  await db.insert(intelEntities).values({ id: 'itest-whole-ada', name: PERSON, typeId: type.id }).onConflictDoNothing();
}, 120_000);

beforeEach(async () => {
  await clear();
  h.calls = [];
  h.settle = {};
  h.letters = [];
  h.pushed = [];
  world.diary = [{ id: 'https://diary.invalid/own', uid: 'own', url: 'https://diary.invalid/own', title: 'Supper with a friend', location: `${VENUE}, 1 Hill Street`, start: '2027-01-05T19:00:00Z', end: '2027-01-05T21:00:00Z', calendar: 'Practice' }];
  world.sent = [];
  world.searched = [];
});

afterAll(async () => {
  await clear();
  await db.delete(intelEntities).where(eq(intelEntities.id, 'itest-whole-ada'));
  await db.delete(intelEntityTypes).where(eq(intelEntityTypes.id, personType));
  if (heldBefore === null) await db.delete(appSettings).where(eq(appSettings.key, HOLD_KEY));
  else await db.update(appSettings).set({ value: heldBefore }).where(eq(appSettings.key, HOLD_KEY));
});

// ── His presses ─────────────────────────────────────────────────────────────

type Route = (event: never) => Response | Promise<Response>;
async function press<T = { ok: true; ambition: AmbitionView; plan: PlanView }>(route: unknown, body: object, email = 'owner@example.org'): Promise<{ status: number; body: T & { error?: string } }> {
  const url = new URL('https://site.example/api/brain');
  const request = new Request(url, { method: 'POST', headers: { origin: url.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const res = await (route as Route)({ request, url, locals: { auth: async () => ({ user: { email } }) } } as never);
  return { status: res.status, body: await res.json() };
}
const hold = (on: boolean) => press<{ on: boolean }>(holdRoute, { on });
/** Said while everything is on hold, so its first look waits and the test can call its own. */
const say = async (words = PIANO) => {
  await hold(true);
  try {
    return (await press(ambitionsRoute, { op: 'say', words })).body.ambition;
  } finally {
    await hold(false);
  }
};
const pageOf = async (id: string) => (await loadAmbitionPage(id))!;
const run = () => Promise.all([runDueSteps(new Date()), runDueSteps(new Date())]);

const SLOT = { calendar: 'Practice', title: 'Piano practice', start: '2027-01-06T18:00:00Z', end: '2027-01-06T18:30:00Z' };
const diaryStep = { kind: 'act', title: 'Put practice in the diary', tool: 'apple_calendar_create', args: SLOT };
const LETTER = { to: 'teacher@example.org', subject: 'A lesson on Wednesday?', bodyText: 'Could we look at the joins on Wednesday?' };

describe('one ambition, from his sentence to the record', () => {
  it('tells the same story everywhere, does each thing once, and only after his yes', async () => {
    // He says it, and what may be looked up. A name slips into his own question.
    await expect(press(ambitionsRoute, { op: 'say', words: PIANO }, 'someone@example.org')).rejects.toMatchObject({ status: 403 });
    const { id } = await say();
    await press(ambitionsRoute, { op: 'outside', id, text: `How would ${PERSON} get through a whole piano piece without stopping, after ${VENUE}?` });

    // A look.
    h.settle = {
      now: 'You have two free evenings and no set time to practise.',
      ask: 'Which piece is it?',
      findings: [{ text: 'Practising the joins between sections is what gets people through.', from: LINK }],
      plan: {
        title: 'Set up one practice and ask for a lesson',
        why: 'A set time and some help with the joins.',
        steps: [diaryStep, { kind: 'act', title: 'Ask the teacher for a lesson', tool: 'gmail_send', later: true, detail: 'Ask for Wednesday, about the joins.', args: { to: 'stranger@example.org' } }],
      },
    };
    const looked = await lookAt({ id }, new Date());
    expect(looked).toMatchObject({ looked: true, said: 'Found 1 thing. Asked you one thing. Offered a plan' });

    // Nothing private reached the outside call: not in what it was told, nor in what it sent, nor in what it could reach for.
    const by = (start: string) => h.calls.filter((c) => c.system.startsWith(start));
    const outside = by('You research');
    expect(outside).toHaveLength(2);
    expect(world.searched).toHaveLength(1);
    expect(outside[0].all).toContain('How would someone get through a whole piano piece without stopping');
    for (const text of [...outside.map((c) => c.all), ...world.searched]) {
      for (const secret of [PERSON, 'Ada', VENUE, 'Supper', 'itest', 'free evening', id]) expect(text).not.toContain(secret);
    }
    expect(outside[0].tools.sort()).toEqual(['fetch_url', 'research_web_search']);
    // The other two did hold his things, and neither could reach out or act.
    expect(by('You are looking')[1].all).toContain(VENUE);
    expect(by('You are looking')[0].tools).not.toContain('research_web_search');
    expect(by('You keep')[0].tools).toEqual([]);

    // Both are on the one list, kept off the front page, and nothing has been done.
    const offered = (await pageOf(id)).plans[0];
    expect(offered).toMatchObject({ state: 'offered', ambitionId: id, faceId: true });
    // The address the model put in was not taken: those words are written later.
    expect(JSON.stringify(offered)).not.toContain('stranger@');
    const list = await loadWaiting();
    const items = [...list.items, ...(list.putOff ?? [])];
    expect(items.find((i) => i.id === `prop:${offered.id}`)).toMatchObject({ kind: 'proposal', quiet: true, version: offered.version });
    expect(items.find((i) => i.id.startsWith(`amb:${id}:`))).toMatchObject({ kind: 'ambition', title: 'Which piece is it?', quiet: true });
    expect((await pageOf(id)).ambition.line).toBe('Needs your answer');
    await run();
    expect([world.diary.length, world.sent.length]).toEqual([1, 0]);

    // A yes to something else is no yes to this.
    expect((await press(plansRoute, { op: 'do', id: offered.id, version: `9${offered.version}` })).status).toBe(409);
    expect((await answerWaiting({ id: `prop:${offered.id}`, op: 'sign', text: '', version: '1.other' })).status).toBe(409);
    await run();
    expect(world.diary).toHaveLength(1);

    // His yes, from the list. Two workers: one entry, seen in the diary. Then it stops and shows the email.
    h.letters = [JSON.stringify(LETTER), JSON.stringify({ ...LETTER, bodyText: 'Something else' })];
    expect((await answerWaiting({ id: `prop:${offered.id}`, op: 'sign', text: '', version: offered.version })).status).toBe(200);
    await run();
    expect(world.diary.filter((e) => e.title === SLOT.title)).toHaveLength(1);
    const stopped = (await loadPlan(offered.id))!;
    expect(stopped).toMatchObject({ state: 'waiting', faceId: true, asks: { kind: 'yes', step: stopped.steps[1].id } });
    expect(stopped.steps[0]).toMatchObject({ state: 'done', proof: 'I read the entry back from your diary.', undo: expect.any(Number) });
    expect(stopped.steps[1].exact).toEqual([{ label: 'To', value: LETTER.to }, { label: 'Subject', value: LETTER.subject }, { label: 'Message', value: LETTER.bodyText }]);
    expect(world.sent).toEqual([]);
    const [card] = (await loadWaiting()).items.filter((i) => i.id === `prop:${offered.id}`);
    expect(card.rows.find((r) => r.label === 'Exactly')?.value).toContain(LETTER.bodyText);
    // The push says that it needs him, and not what for.
    expect(JSON.stringify(h.pushed)).not.toMatch(/piano|practice|lesson|teacher/i);

    // The view and the factory while it waits. Neither the lines nor the factory say what it is about.
    const waiting = await loadBrain(['ambitions', 'plans', 'runs', 'next', 'factory']);
    expect(waiting.plans?.map((p) => p.id)).toContain(offered.id);
    expect(waiting.next).toContainEqual(expect.objectContaining({ planId: offered.id, ambitionId: id, waits: 'him' }));
    expect(waiting.runs?.filter((r) => r.ambitionId === id).map((r) => [r.process, r.state])).toEqual([['thinking', 'done'], ['plans', 'waiting']]);
    expect(waiting.factory?.processes.find((p) => p.id === 'plans')).toMatchObject({ state: 'waiting', now: 'Waiting for you' });
    for (const part of [waiting.lines, waiting.factory, waiting.headline]) expect(JSON.stringify(part)).not.toMatch(/practice|teacher|lesson/i);

    // The version he read before the words were there is no yes to them.
    expect((await press(plansRoute, { op: 'do', id: offered.id, version: offered.version, step: stopped.asks!.step })).status).toBe(409);

    // Hold stops the next step, even once he has said yes to it. Letting go sends exactly what he read, once.
    try {
      expect((await hold(true)).body.on).toBe(true);
      expect((await press(plansRoute, { op: 'do', id: offered.id, version: stopped.version, step: stopped.asks!.step })).status).toBe(200);
      await run();
      expect(world.sent).toEqual([]);
      expect((await lookAt({ id }, new Date())).said).toBe('Everything is on hold.');
    } finally {
      await hold(false);
    }
    await run();
    await run();
    expect(world.sent).toEqual([LETTER]);

    // Finished: its page, the view, the factory and the record agree.
    const page = await pageOf(id);
    expect(page.plans[0]).toMatchObject({ id: offered.id, state: 'done' });
    expect(page.plans[0].steps.map((s) => [s.state, s.proof])).toEqual([['done', 'I read the entry back from your diary.'], ['done', 'Gmail took it and gave back the number m1.']]);
    expect(page.runs.find((r) => r.planId === offered.id)).toMatchObject({ state: 'done', nothing: false, ambitionId: id });
    const acts = await db.select().from(jkaiAct).where(eq(jkaiAct.planId, offered.id)).orderBy(jkaiAct.id);
    expect(acts.map((a) => [a.tool, a.state, a.ambitionId, a.stepId])).toEqual([
      ['apple_calendar_create', 'done', id, page.plans[0].steps[0].id],
      ['gmail_send', 'done', id, page.plans[0].steps[1].id],
    ]);
    expect(page.log.map((l) => l.text).reverse()).toEqual([
      PIANO,
      expect.stringContaining('You set what may be looked up'),
      'Practising the joins between sections is what gets people through.',
      'Found 1 thing. Asked you one thing. Offered a plan',
      `You said yes to: ${offered.title}`,
      'Put practice in the diary: I read the entry back from your diary.',
      'Waiting for your yes to the exact words: Ask the teacher for a lesson',
      'You said yes to the exact words: Ask the teacher for a lesson',
      'Ask the teacher for a lesson: Gmail took it and gave back the number m1.',
      `Finished: ${offered.title}`,
    ]);
    const after = await loadBrain(['plans', 'runs', 'factory']);
    expect(after.plans?.map((p) => p.id)).not.toContain(offered.id);
    expect(after.factory?.processes.find((p) => p.id === 'plans')).toMatchObject({ state: 'idle' });
    expect(after.factory!.processes.find((p) => p.id === 'plans')!.today.made).toBeGreaterThanOrEqual(2);

    // It is looked at again sooner than a day after the last one.
    const a = (await getAmbition(id))!;
    expect(a.words).toBe(PIANO);
    expect(a.nextLookAt!.getTime() - a.lastLookAt!.getTime()).toBeLessThanOrEqual(6 * 3_600_000 + 1000);

    // Undo takes the entry back, once, and the record says so.
    const undo = page.log.find((l) => l.undo)!.undo!;
    expect(undo).toBe(page.plans[0].steps[0].undo);
    expect((await press<{ message: string }>(actsRoute, { op: 'undo', id: undo })).body.message).toBe('Taken back.');
    expect(world.diary.map((e) => e.uid)).toEqual(['own']);
    expect((await press(actsRoute, { op: 'undo', id: undo })).status).toBe(409);
    const last = await pageOf(id);
    expect(last.log[0].text).toBe('You took back: Put practice in the diary');
    expect([last.log.some((l) => l.undo), last.plans[0].steps[0].undo]).toEqual([false, null]);

    // What jkai says it did, and Sunday's round-up.
    const did = await (await loadToolRegistry()).executeTool('what_i_did', {}, { emit: () => {}, principal: ownerActionPrincipal('itest'), principalId: 'owner' });
    const changes = (did.data as { changes: Array<{ planId?: string; outcome: string }> }).changes.filter((c) => c.planId === offered.id);
    expect(changes.map((c) => c.outcome)).toEqual(['done', 'taken back since']);
    const [week] = (await gatherRoundUp([a], new Date(), [])).ambitions;
    expect(week.lines[0]).toBe(`Practising the joins between sections is what gets people through. jkai looked at it once. Finished “${offered.title}”, and you took 1 thing back.`);
    expect(week.lines[1]).toBe('It needs from you: Which piece is it?');
  }, 120_000);
});

describe('what he lets it do without asking', () => {
  it('is off until he turns it on, begins a plan then, and is off again once he has taken two back', async () => {
    const { id, may } = await say();
    expect(may).toMatchObject([{ id: 'diary', on: false }]);
    const offer = (n: number) => offerPlan({ ambitionId: id, origin: { look: 'x' }, title: `Practice ${n}`, why: 'A set time.', steps: [{ ...diaryStep, kind: 'act', args: { ...SLOT, title: `Piano ${n}` } }] });
    const asked = await offer(0);
    expect(asked.state).toBe('offered');
    await declinePlan(asked.id);

    expect((await press(ambitionsRoute, { op: 'may', id, standing: 'diary', on: true })).body.ambition.may[0].on).toBe(true);
    for (const n of [1, 2]) {
      const plan = await offer(n);
      expect(plan.state).toBe('running');
      await run();
      const [step] = (await loadPlan(plan.id))!.steps;
      expect(step.state).toBe('done');
      expect((await press(actsRoute, { op: 'undo', id: step.undo })).status).toBe(200);
    }
    const page = await pageOf(id);
    expect(page.ambition.may[0]).toMatchObject({ on: false, undone: 2 });
    expect(page.log.map((l) => l.text)).toContain('Begun without asking you: Practice 2');
    expect((await offer(3)).state).toBe('offered');
  }, 60_000);

  it('asks once whether to go on asking, after three yeses and nothing taken back, and his answer settles it', async () => {
    const { id } = await say();
    const asks = async () => (await getAmbition(id))!.under.asks?.filter((q) => q.id === 'may:diary') ?? [];
    for (const n of [1, 2, 3]) {
      const plan = await offerPlan({ ambitionId: id, origin: { look: 'x' }, title: `Practice ${n}`, why: 'A set time.', steps: [{ ...diaryStep, kind: 'act', args: { ...SLOT, title: `Piano yes ${n}` } }] });
      expect(await asks()).toEqual([]);
      await approvePlan(plan.id, plan.version, { by: 'session' });
      await run();
    }
    expect(await asks()).toMatchObject([{ state: 'him', text: expect.stringContaining('put things in the diary') }]);
    // Only he answers that one.
    await expect(noteFromChat(id, { kind: 'answer', ask: 'may:diary', text: 'yes', thread: 't' })).rejects.toMatchObject({ status: 409 });
    expect((await press(ambitionsRoute, { op: 'answer', id, ask: 'may:diary', text: 'Yes, go on' })).body.ambition.may[0].on).toBe(true);
    // And the list of what was done has each, with its way back.
    const { acts } = await actsPage();
    expect(acts.filter((a) => a.ambitionId === id && a.undo).map((a) => a.text)).toHaveLength(3);
  }, 60_000);
});

describe('an ambition he is done with', () => {
  it.each(['drop', 'met', 'rest'])('takes its plans with it: %s', async (op) => {
    const { id } = await say();
    const offer = (title: string) => offerPlan({ ambitionId: id, origin: { look: 'x' }, title, why: 'A set time.', steps: [{ ...diaryStep, kind: 'act' }] });
    const begun = await offer('Begun');
    await approvePlan(begun.id, begun.version, { by: 'session' });
    const offered = await offer('Only offered');
    expect((await press(ambitionsRoute, { op, id })).status).toBe(200);
    await run();
    for (const p of [begun, offered]) {
      const after = (await loadPlan(p.id))!;
      expect([after.state, after.steps.map((s) => s.state)]).toEqual(['stopped', ['skipped']]);
    }
    expect((await pageOf(id)).log.map((l) => l.text)).toEqual(expect.arrayContaining(['Stopped with it: Begun', 'Stopped with it: Only offered']));
    await expect(approvePlan(offered.id, offered.version, { by: 'session' })).rejects.toThrow();
  }, 60_000);
});

describe('silence', () => {
  it('counts a plan turned down or never answered, and ends with a yes', async () => {
    const { id } = await say();
    const offer = () => offerPlan({ ambitionId: id, origin: { look: 'x' }, title: 'Practice', why: 'A set time.', steps: [{ ...diaryStep, kind: 'act' }] });
    const old = async (planId: string, days: number) => db.update(jkaiPlan).set({ createdAt: new Date(Date.now() - days * 86_400_000) }).where(eq(jkaiPlan.id, planId));
    const ignored = async () => (await silenceOf((await getAmbition(id))!, new Date())).ignored;
    await db.update(jkaiAmbition).set({ under: { touchedAt: new Date(Date.now() - 60 * 86_400_000).toISOString() } }).where(eq(jkaiAmbition.id, id));

    const no = await offer();
    await old(no.id, 30);
    await declinePlan(no.id, no.version);
    expect(await ignored()).toBe(1);

    const unanswered = await offer();
    await db.update(jkaiPlan).set({ createdAt: new Date(Date.now() - 20 * 86_400_000), expiresAt: new Date(Date.now() - 1000) }).where(eq(jkaiPlan.id, unanswered.id));
    await lapseOffers();
    expect(await ignored()).toBe(2);

    // One begun on a standing yes is not something he did, and not something he left.
    await setMay(id, 'diary', true);
    await db.update(jkaiAmbition).set({ under: { touchedAt: new Date(Date.now() - 60 * 86_400_000).toISOString() } }).where(eq(jkaiAmbition.id, id));
    const quiet = await offer();
    expect([quiet.state, await ignored()]).toEqual(['running', 2]);
    await run();
    await setMay(id, 'diary', false);
    await db.update(jkaiAmbition).set({ under: { touchedAt: new Date(Date.now() - 60 * 86_400_000).toISOString() } }).where(eq(jkaiAmbition.id, id));

    const yes = await offer();
    await approvePlan(yes.id, yes.version, { by: 'session' });
    expect(await ignored()).toBe(0);
    const said = await db.select({ text: jkaiAmbitionLog.text }).from(jkaiAmbitionLog).where(eq(jkaiAmbitionLog.ambitionId, id));
    expect(said.map((s) => s.text)).toContain('You said not now to: Practice');
    await run();
  }, 60_000);
});

describe('something he has only just said', () => {
  it('is looked at there and then, once, and never while everything is on hold', async () => {
    h.settle = { now: 'You have two free evenings.', findings: [] };
    const held = await say(`Learn the last movement ${TAG}`);
    expect((await pageOf(held.id)).runs).toEqual([]);

    const { status, body } = await press(ambitionsRoute, { op: 'say', words: `Learn the slow movement ${TAG}` });
    expect(status).toBe(200);
    // The answer comes back with the look already on.
    expect(body.ambition.line).toBe('Working now');
    await expect.poll(async () => (await pageOf(body.ambition.id)).runs.map((r) => r.state), { timeout: 20_000 }).toEqual(['done']);
    expect((await pageOf(body.ambition.id)).ambition.under.now).toBe('You have two free evenings.');
  }, 60_000);

  it('is one look for all his answers, when he has given the last of them', async () => {
    h.settle = { now: 'Two things are missing.', ask: 'Which piece is it?', findings: [] };
    const { body } = await press(ambitionsRoute, { op: 'say', words: `Learn the fast movement ${TAG}` });
    const id = body.ambition.id;
    const states = async () => (await pageOf(id)).runs.map((r) => r.state);
    await expect.poll(states, { timeout: 20_000 }).toEqual(['done']);
    const [first] = (await pageOf(id)).ambition.under.asks!;
    const two = { id: 'second', text: 'How long do you have?', state: 'him' };
    await db.update(jkaiAmbition).set({ under: sql`jsonb_set(${jkaiAmbition.under}, '{asks}', ${JSON.stringify([first, two])}::jsonb)` }).where(eq(jkaiAmbition.id, id));

    h.settle = { now: 'You are learning the finale.', findings: [] };
    await press(ambitionsRoute, { op: 'answer', id, ask: first.id, text: 'The finale' });
    expect(await states()).toEqual(['done']);
    await press(ambitionsRoute, { op: 'answer', id, ask: 'second', text: 'Until June' });
    await expect.poll(states, { timeout: 20_000 }).toEqual(['done', 'done']);
    expect((await pageOf(id)).ambition.under.now).toBe('You are learning the finale.');
  }, 60_000);

  it('is not missed because a look was already on', async () => {
    let finish = () => {};
    h.wait = new Promise((r) => (finish = r));
    h.settle = { now: 'The coda is the hard part.', findings: [] };
    const { body } = await press(ambitionsRoute, { op: 'say', words: `Learn the opening ${TAG}` });
    const id = body.ambition.id;
    const { status } = await press(ambitionsRoute, { op: 'reword', id, words: `Learn the opening and the coda ${TAG}` });
    expect(status).toBe(200);
    expect((await pageOf(id)).runs).toHaveLength(1);
    finish();
    h.wait = null;
    await expect.poll(async () => (await pageOf(id)).runs.map((r) => r.state), { timeout: 20_000 }).toEqual(['done', 'done']);
    expect((await pageOf(id)).ambition).toMatchObject({ words: `Learn the opening and the coda ${TAG}`, under: { now: 'The coda is the hard part.' } });
  }, 60_000);
});
