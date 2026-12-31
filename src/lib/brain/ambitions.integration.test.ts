/**
 * The store and a whole look against Postgres, with the models, the toolboxes
 * and the names handed in: what each of the three calls is given, what is kept
 * of what comes back, and that his sentence is never touched.
 *
 * Excluded from the ordinary merge gate with the other integration tests. Run:
 *   npx vitest run src/lib/brain/ambitions.integration.test.ts
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, inArray, like, sql } from 'drizzle-orm';

const h = vi.hoisted(() => ({
  /** Each model call: what it was given. */
  calls: [] as Array<{ system: string; user: string; tools: string[] }>,
  sets: [] as string[],
  settle: {} as object,
  /** What the small call before a first look answers. */
  frame: {} as object,
  /** Every pass asks for one tool first, and the page it reads has an offer on it that ends then. */
  offer: '',
  namesFail: false,
  pushes: [] as Array<{ title: string; body: string }>,
  /** What runs by itself for the ambition, as its own test has it (./flows.integration). */
  flows: [] as Array<{ id: string; text: string; href: string }>,
}));

// The engine has its own test (./research.integration). Here nothing has been asked of it.
vi.mock('./research.server', () => ({ startResearch: async () => null, researchFor: async () => [] }));
vi.mock('./flows.server', () => ({
  flowsFor: async () => h.flows.map((f) => ({ id: f.id })),
  flowCards: async () => h.flows,
  switchOffFor: async () => [],
  pausedFor: async () => [],
}));
vi.mock('$env/dynamic/private', () => ({ env: process.env }));
vi.mock('$lib/daydream/model', () => ({ resolveDaydreamModel: async () => ({ provider: 'test', modelId: 'test' }) }));
vi.mock('$lib/daydream/budget', () => ({ quotaGuard: () => ({ check: async () => ({ allowed: true }) }) }));
vi.mock('$lib/brain/outside.server', () => ({
  his: async () => {
    if (h.namesFail) throw new Error('the graph is down');
    return { people: ['Ada Example'], named: [] };
  },
}));
vi.mock('$lib/server/notify', () => ({ notifyOwner: vi.fn(async (m: { title: string; body: string }) => (h.pushes.push(m), { raised: true })) }));
vi.mock('$lib/daydream/think/tools', () => ({
  renderCard: (c: { id: string; text: string }) => `[${c.id}] ${c.text}`,
  createToolbox: ({ set }: { set: string }) => {
    h.sets.push(set);
    const cards = new Map<string, { id: string; tool: string; args: object; text: string }>();
    const seed = (tool: string, args: object, text: string) => {
      const card = { id: `C${cards.size + 1}`, tool, args, text };
      cards.set(card.id, card);
      return card;
    };
    return {
      cards,
      seed,
      definitions: async () => [{ type: 'function', function: { name: set === 'research' ? 'research_web_search' : 'intel_search' } }],
      call: async (name: string) => {
        const card = seed(name, {}, `The stool is on offer until ${h.offer}. https://example.org/stools`);
        return { card, content: card.text };
      },
    };
  },
}));
vi.mock('$lib/llm/client', () => ({
  getLLMClient: async () => ({
    model: 'test',
    client: {
      chat: {
        completions: {
          create: async (req: { messages: Array<{ content: string }>; tools?: Array<{ function: { name: string } }> }) => {
            const [system, user] = [req.messages[0].content, req.messages[1].content];
            h.calls.push({ system, user, tools: (req.tools ?? []).map((t) => t.function.name) });
            const last = req.messages.at(-1) as { role?: string };
            if (h.offer && system.startsWith('You research') && last.role !== 'tool') return { choices: [{ message: { content: '', tool_calls: [{ id: 't1', function: { name: 'research_web_search', arguments: '{}' } }] } }], usage: {} };
            const content = system.startsWith('You keep') ? JSON.stringify(h.settle) : system.startsWith('You begin') ? JSON.stringify(h.frame) : 'Nothing much.';
            return { choices: [{ message: { content }, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 0 } } };
          },
        },
      },
    },
  }),
}));

import { db } from '$lib/db';
import { conversations, jkaiAct, jkaiAmbition, jkaiAmbitionLog, jkaiPlan, jkaiRun, orchestratorChats } from '$lib/db/schema';
import { executeTool } from '$lib/tools/registry';
import { ownerActionPrincipal, unattendedPrincipal } from '$lib/tools/in-process-principal';
import { oneAtATime } from './alone.fixture';
import {
  answerAsk, changeAmbition, dueAmbition, getAmbition, loadAmbitionPage, rewordAmbition, sayAmbition, setAmbitionState,
} from './ambitions.server';
import { lookAt } from './look.server';

/** Every ambition here ends with this, so only these are cleared up. */
const TAG = '(itest ambitions)';
const PIANO = `Play a whole peice on the piano, without stoping!! ${TAG}`;
const THREAD = 'itest-ambitions-thread';
const mine = () => db.select().from(jkaiAmbition).where(like(jkaiAmbition.words, `%${TAG}`));

async function clear(): Promise<void> {
  const ids = (await mine()).map((a) => a.id);
  if (ids.length) {
    await db.delete(jkaiRun).where(inArray(jkaiRun.ambitionId, ids));
    await db.delete(jkaiPlan).where(inArray(jkaiPlan.ambitionId, ids));
    await db.delete(jkaiAmbition).where(inArray(jkaiAmbition.id, ids));
  }
  await db.delete(orchestratorChats).where(eq(orchestratorChats.conversationId, THREAD));
  await db.delete(conversations).where(eq(conversations.id, THREAD));
  await db.delete(jkaiAct).where(sql`${jkaiAct.args}->>'words' LIKE ${`%${TAG.slice(1, -1)}%`}`);
}

await clear();
await oneAtATime();
afterAll(clear);
beforeEach(async () => {
  await clear();
  h.calls = [];
  h.sets = [];
  h.settle = {};
  h.frame = {};
  h.namesFail = false;
  h.offer = '';
  h.pushes = [];
  h.flows = [];
});

const logOf = async (id: string) => (await db.select().from(jkaiAmbitionLog).where(eq(jkaiAmbitionLog.ambitionId, id)).orderBy(jkaiAmbitionLog.id)).map((r) => [r.kind, r.text]);
const later = (hours: number) => new Date(Date.now() + hours * 3_600_000);

describe('the store', () => {
  it('keeps his sentence letter for letter and invents nothing', async () => {
    const a = await sayAmbition(`  ${PIANO}\n`);
    expect(a.words).toBe(PIANO);
    expect(Object.keys(a.under)).toEqual(['touchedAt']);
    expect(await logOf(a.id)).toEqual([['said', PIANO]]);
    expect((await dueAmbition(later(0)))?.lastLookAt).toBeNull();
  });

  it('refuses the sixth, and takes one more once one is rested', async () => {
    const made: string[] = [];
    let refused = '';
    for (let i = 0; i < 6 && !refused; i++) {
      await sayAmbition(`Learn piece number ${i} ${TAG}`).then((a) => made.push(a.id), (e: Error) => (refused = e.message));
    }
    expect(refused).toMatch(/^Five is the most at once\. Rest one first\.\n• /);
    await setAmbitionState(made[0], 'resting');
    await expect(sayAmbition(`Learn the last piece ${TAG}`)).resolves.toBeTruthy();
    await expect(setAmbitionState(made[0], 'active')).rejects.toThrow(/Five is the most/);
  });

  it('is ended only by him: a yes to whether it is done', async () => {
    const a = await sayAmbition(PIANO);
    await changeAmbition(a.id, async (x) => ({ patch: { under: { ...x.under, asks: [{ id: 'done', text: 'You’ve reached it. Is this one done?', state: 'him', at: new Date().toISOString() }] } } }));
    await answerAsk(a.id, 'done', 'Yes, it is');
    expect((await getAmbition(a.id))!.state).toBe('met');
  });

  it('takes a reworded sentence as typed', async () => {
    const a = await sayAmbition(PIANO);
    const again = await rewordAmbition(a.id, ` Play two pieces ${TAG} `);
    expect(again.words).toBe(`Play two pieces ${TAG}`);
  });
});

describe('a look', () => {
  const withQuestion = async (outside: string) => {
    const a = await sayAmbition(PIANO);
    await changeAmbition(a.id, async (x) => ({ patch: { under: { ...x.under, outside, now: 'Not started.' } } }));
    return a;
  };
  const by = (start: string) => h.calls.filter((c) => c.system.startsWith(start));

  it('gives the web only the scrubbed question, and settle no tools', async () => {
    const a = await withQuestion('How would Ada Example learn a whole piano piece without stopping?');
    h.settle = { words: 'Become a pianist', now: 'You have the first page.', ask: 'Which piece do you want to play?', findings: [{ text: 'Made this up entirely.' }] };
    const out = await lookAt(a, new Date());

    expect(out).toMatchObject({ looked: true, said: 'Asked you one thing' });
    expect(out.weighed).toBeGreaterThan(0);
    expect(h.sets).toEqual(['private', 'research']);
    const [inside] = by('You are looking');
    const [web] = by('You research');
    const [settle] = by('You keep');
    expect(inside.tools).toEqual(['intel_search']);
    expect(web.tools).toEqual(['research_web_search']);
    expect(web.user).toContain('How would someone learn a whole piano piece without stopping?');
    for (const secret of ['Ada', 'peice', 'Not started']) expect(web.user).not.toContain(secret);
    expect(settle.tools).toEqual([]);
    expect(settle.user).toContain(PIANO);

    const after = (await getAmbition(a.id))!;
    expect(after.words).toBe(PIANO);
    expect(after.under).toMatchObject({ now: 'You have the first page.', before: 'Not started.', asks: [{ state: 'him', text: 'Which piece do you want to play?' }] });
    expect(after.nextLookAt!.getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000);
    expect((await logOf(a.id)).at(-1)).toEqual(['look', 'Asked you one thing']);
    const page = (await loadAmbitionPage(a.id))!;
    expect(page.ambition.line).toBe('Needs your answer');
    expect(page.runs).toMatchObject([{ state: 'done', ambitionId: a.id }]);
  });

  it('goes outside the first time there is a question, whatever side it is on', async () => {
    const a = await withQuestion('How do adults learn a whole piano piece without stopping?');
    h.offer = '4 March 2033';
    // The second look's side needs no web.
    await db.insert(jkaiAmbitionLog).values({ ambitionId: a.id, kind: 'look', text: 'Nothing new' });
    await lookAt(a, new Date());
    expect(h.sets).toEqual(['private', 'research']);
    expect((await getAmbition(a.id))!.under.webAt).toBeTruthy();
    await db.delete(jkaiAmbitionLog).where(eq(jkaiAmbitionLog.ambitionId, a.id));
    await db.insert(jkaiAmbitionLog).values({ ambitionId: a.id, kind: 'look', text: 'Nothing new' });
    await db.update(jkaiAmbition).set({ nextLookAt: new Date(0) }).where(eq(jkaiAmbition.id, a.id));
    await lookAt(a, new Date());
    expect(h.sets).toEqual(['private', 'research', 'private']);
  });

  it('has a question for the web on the first look, worked out from his words alone', async () => {
    const a = await sayAmbition(PIANO);
    h.offer = '4 March 2033';
    h.frame = { outside: 'How do adults learn a whole piano piece without stopping?', measure: { kind: 'judged', words: 'Pieces played through', target: 0, by: '' } };
    await lookAt(a, new Date());
    const [begin] = by('You begin');
    expect(begin.tools).toEqual([]);
    expect(begin.user).toContain(PIANO);
    // Nothing of his record is in it: the diary is read after.
    expect(begin.user).not.toContain('stool');
    expect(h.sets).toEqual(['private', 'research']);
    expect(by('You research')[0].user).toContain('How do adults learn a whole piano piece without stopping?');
    expect((await getAmbition(a.id))!.under).toMatchObject({ outside: 'How do adults learn a whole piano piece without stopping?', measure: { kind: 'judged', words: 'Pieces played through' }, webAt: expect.any(String) });
  });

  it('does not count a search that brought nothing back, so it is asked again', async () => {
    const a = await withQuestion('How do adults learn a whole piano piece without stopping?');
    await lookAt(a, new Date());
    expect(h.sets).toEqual(['private', 'research']);
    // What it said from memory is not passed on.
    expect(by('You keep')[0].user).toContain('Nothing was looked up.');
    expect((await getAmbition(a.id))!.under.webAt).toBeUndefined();
  });

  it('says at once that an offer runs out, and not what for', async () => {
    const a = await withQuestion('Which stool is best for a digital piano?');
    // A Wednesday, before the round-up on Sunday.
    const now = new Date('2033-03-02T12:00:00Z');
    h.offer = '4 March 2033';
    h.settle = { findings: [{ text: 'The stool is on offer until 4 March 2033.', from: 'https://example.org/stools' }] };
    expect((await lookAt(a, now)).said).toBe('Found 1 thing');
    expect(h.pushes).toHaveLength(1);
    expect(JSON.stringify(h.pushes[0])).not.toMatch(/piano|stool/i);
  });

  it('hears what runs by itself for this only where there are no tools, and leads to it', async () => {
    h.flows = [{ id: 'W1', text: 'Watch for stools (workflowId w1). Found a stool at £120.', href: '/jkai/canvas/stools' }];
    h.settle = { findings: [{ text: 'A stool has come up at £120.', from: 'W1' }] };
    const a = await sayAmbition(PIANO);
    expect((await lookAt(a, new Date())).looked).toBe(true);
    const heard = h.calls.filter((c) => c.user.includes('Found a stool at £120'));
    expect(heard.map((c) => [c.system.startsWith('You keep'), c.tools])).toEqual([[true, []]]);
    expect(heard[0].user).toContain('workflow_update_schedule(');
    const page = (await loadAmbitionPage(a.id))!;
    expect(page.log.find((l) => l.kind === 'found')).toMatchObject({ text: 'A stool has come up at £120.', href: '/jkai/canvas/stools' });
  });

  it('is not begun by the clock while one is running', async () => {
    const a = await sayAmbition(PIANO);
    await db.insert(jkaiRun).values({ id: `itest-run-${a.id}`, process: 'thinking', station: 'think', title: 'x', ambitionId: a.id, state: 'running', aliveUntil: later(1) });
    expect(await lookAt(a, new Date())).toMatchObject({ looked: false, said: 'It is being looked at already.' });
  });

  it('puts a plan to him, and does nothing about it itself', async () => {
    const a = await sayAmbition(PIANO);
    h.settle = { plan: { title: 'Find the sheet music', why: 'You need it first.', steps: [{ kind: 'act', title: 'Add it to your list', tool: 'wishlist_add', args: { ask: 'Sheet music' } }] } };
    expect((await lookAt(a, new Date())).said).toBe('Offered a plan');
    const { ambition, plans } = (await loadAmbitionPage(a.id))!;
    expect(ambition.line).toBe('Needs your yes');
    expect(plans).toMatchObject([{ ambitionId: a.id, state: 'offered', title: 'Find the sheet music', steps: [{ state: 'todo', title: 'Add it to your list', exact: [{ value: 'Sheet music' }] }] }]);
  });

  it('sends nothing outside when the names cannot be read', async () => {
    h.namesFail = true;
    const a = await withQuestion('How do adults learn a whole piano piece without stopping?');
    h.settle = { outside: 'How do grown ups practise a whole piano piece?' };
    await lookAt(a, new Date());
    expect(h.sets).toEqual(['private']);
    expect(by('You research')).toEqual([]);
    expect((await getAmbition(a.id))!.under.outside).toBe('How do adults learn a whole piano piece without stopping?');
  });

  it('says nothing new when there is nothing, and cannot be run twice at once', async () => {
    const a = await sayAmbition(PIANO);
    const [one, two] = await Promise.all([lookAt(a, new Date()), lookAt(a, new Date())]);
    expect([one.looked, two.looked].sort()).toEqual([false, true]);
    expect((await logOf(a.id)).at(-1)).toEqual(['look', 'Nothing new']);
  });

  it('rests one that has been left alone, and asks once', async () => {
    const a = await sayAmbition(PIANO);
    const weeksAgo = (n: number) => new Date(Date.now() - (n * 7 + 3) * 86_400_000);
    await db.update(jkaiAmbition).set({ under: { touchedAt: new Date(Date.now() - 60 * 86_400_000).toISOString() } }).where(eq(jkaiAmbition.id, a.id));
    await db.insert(jkaiAmbitionLog).values([1, 2, 3, 4].map((i) => ({ ambitionId: a.id, at: weeksAgo(i), kind: 'found', text: `Thing ${i}` })));
    expect((await lookAt(a, new Date())).looked).toBe(false);
    expect(h.calls).toEqual([]);
    const after = (await getAmbition(a.id))!;
    expect([after.state, after.under.asks?.map((q) => q.text)]).toEqual(['resting', ['Do you still want this?']]);
    await answerAsk(a.id, 'still', 'Yes I do');
    expect(await getAmbition(a.id)).toMatchObject({ state: 'active', everyHours: 24 });
  });
});

describe('said in chat', () => {
  const say = (words: string, principal = ownerActionPrincipal('owner')) =>
    executeTool('ambition_say', { words }, { principal, principalId: 'owner', conversationId: THREAD, emit: () => {} });

  it('keeps only words he wrote in the thread, and only while he is there', async () => {
    await db.insert(conversations).values({ id: THREAD, principalId: 'owner', title: 'itest' });
    await db.insert(orchestratorChats).values([
      { id: `${THREAD}-1`, conversationId: THREAD, role: 'user', content: `I want this kept: ${PIANO}` },
      { id: `${THREAD}-2`, conversationId: THREAD, role: 'assistant', content: `Shall I keep: Learn the whole sonata ${TAG}` },
    ]);
    expect(await say(`Learn the whole sonata ${TAG}`)).toMatchObject({ success: false, error: 'Ask him to say it in his own words' });
    expect(await say(PIANO.replace('peice', 'piece'))).toMatchObject({ success: false });
    expect(await say(PIANO, unattendedPrincipal('heartbeat'))).toMatchObject({ success: false });
    expect(await mine()).toEqual([]);
    expect(await say(PIANO)).toMatchObject({ success: true, data: { words: PIANO } });
    expect((await mine())[0].conversationId).toBe(THREAD);
  });
});
