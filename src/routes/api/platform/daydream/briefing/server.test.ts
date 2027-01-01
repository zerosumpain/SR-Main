import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { env } from '$env/dynamic/private';

/**
 * The briefing endpoint: SR-Workflows' morning briefing reads yesterday's
 * daydream section from here instead of from its own stale copy of the engine.
 */

const briefing = { day: '2026-09-30', facts: [], text: '', status: 'empty', counts: { sent: 0, held: 0, memoriesLearned: 0, wants: 0 } };
vi.mock('$lib/daydream/briefing', () => ({ buildDaydreamBriefing: vi.fn(async () => briefing) }));
const matter = { id: 'mail:m1', cards: ['mail:m1'], title: 'Send the form back', why: 'It closes tonight.', next: null, by: 'you', due: null, href: null, quiet: false };
const brief = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('$lib/today/brief.server', () => ({ briefForMessage: brief.load }));

const coach = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('$lib/server/native-health-reads', () => ({ getNativeHealthRead: coach.read }));

const { GET } = await import('./+server');

const TOKEN = 'c'.repeat(48);
const mutableEnv = env as Record<string, string | undefined>;
const original = env.JKAI_INVOKE_TOKEN;

beforeEach(() => {
  mutableEnv.JKAI_INVOKE_TOKEN = TOKEN;
  coach.read.mockResolvedValue({ brief: { day: '2026-10-01', checked: false, call: { word: 'Easy', line: '' }, verdict: { headline: null }, morning: { title: 'Easy, 40m', waiting: false, lines: [{ label: 'Last night', text: '5h asleep.' }, { label: 'Today', text: 'Go slower.' }] } } });
  brief.load.mockResolvedValue({ day: '2026-10-01', headline: 'One thing for today', written: 'jkai', matters: [matter], before: [], weighed: [{ id: 'private' }], refused: [], missing: [] });
});

afterAll(() => {
  if (original === undefined) delete mutableEnv.JKAI_INVOKE_TOKEN;
  else mutableEnv.JKAI_INVOKE_TOKEN = original;
});

async function call(token?: string) {
  const request = new Request('https://example.test/api/platform/daydream/briefing', {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  try {
    return await GET({ request } as Parameters<typeof GET>[0]);
  } catch (e) {
    return e as { status: number };
  }
}

describe('GET /api/platform/daydream/briefing', () => {
  it('refuses a caller without the invoke token', async () => {
    expect((await call()).status).toBe(401);
    expect((await call('x'.repeat(48))).status).toBe(401);
  });

  it("returns Main's briefing to the token holder", async () => {
    const res = (await call(TOKEN)) as Response;
    expect(res.status).toBe(200);
    const out = await res.json();
    expect(out).toMatchObject(briefing);
    expect(out.brief).toMatchObject({ headline: 'One thing for today', text: '**1. Send the form back**\nIt closes tonight.' });
    expect(out.brief.weighed).toBeUndefined();
  });

  it('still answers when today’s brief cannot be made', async () => {
    brief.load.mockRejectedValue(new Error('no database'));
    expect(await ((await call(TOKEN)) as Response).json()).toMatchObject({ ...briefing, brief: null });
  });

  it('carries the coach’s lines word for word, and goes without when it isn’t answering', async () => {
    const { training } = await ((await call(TOKEN)) as Response).json();
    expect(training.day).toBe('2026-10-01');
    expect(training.text).toMatch(/^\*\*🏃 Training today: Easy, 40m\*\*\n\*\*Last night:\*\* 5h asleep\.\n\*\*Today:\*\* Go slower\.\nSay how you feel .*\/health\/coach$/);
    coach.read.mockRejectedValue(new Error('down'));
    const out = await ((await call(TOKEN)) as Response).json();
    expect(out.training).toBeNull();
    expect(out.brief).not.toBeNull();
    coach.read.mockResolvedValue({ brief: { call: { word: 'Easy', line: '' }, verdict: { headline: null } } });
    expect((await ((await call(TOKEN)) as Response).json()).training).toBeNull();
  });
});
