import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ on: true, allowed: true, briefs: [] as Array<{ day: string; written: string }>, make: vi.fn(), save: vi.fn() }));
vi.mock('$lib/server/models/settings', () => ({ getSetting: async () => m.on }));
vi.mock('$lib/daydream/budget', () => ({ quotaGuard: () => ({ check: async () => ({ allowed: m.allowed, reason: 'spent' }), begin: async () => {}, end: async () => ({ weeklyPct: 1 }) }) }));
vi.mock('$lib/daydream/model', () => ({ resolveDaydreamModel: async () => ({ provider: 'codex', modelId: 'a-model' }) }));
vi.mock('$lib/today/brief.server', () => ({ loadBriefs: async () => m.briefs, makeBrief: m.make, saveBrief: m.save }));

import { daydreamBrief } from './daydream-brief';

const run = (asked = false) => daydreamBrief.run({ now: Date.parse('2027-03-05T06:30:00Z'), config: {}, action: {} as never, ...(asked ? { asked: true } : {}) } as never);
const made = (written: string) => ({ brief: { day: '2027-03-05', written, matters: [{}], weighed: [{}, {}], refused: [], missing: [] }, tokens: { prompt: 1, completion: 1 } });

beforeEach(() => {
  Object.assign(m, { on: true, allowed: true, briefs: [] });
  m.make.mockReset().mockResolvedValue(made('jkai'));
  m.save.mockReset();
});

describe('daydream-brief', () => {
  it('is made before the 07:00 message, once', async () => {
    expect(daydreamBrief.defaultActiveHours!.end < '07:00').toBe(true);
    const out = await run();
    expect([out.outcome, out.summary]).toEqual(['ok', '2 weighed, 1 for today']);
    expect(out.details).toMatchObject({ quota: { weeklyPct: 1 } });
    m.briefs = [{ day: '2027-03-05', written: 'jkai' }];
    expect((await run()).outcome).toBe('skipped');
    expect((await run(true)).outcome).toBe('ok');
  });

  it('tries again after a morning with no answer, and keeps the plain one meanwhile', async () => {
    m.make.mockResolvedValue(made('code'));
    expect((await run()).outcome).toBe('error');
    expect(m.save).toHaveBeenCalledOnce();
    m.briefs = [{ day: '2027-03-05', written: 'code' }];
    m.make.mockResolvedValue(made('jkai'));
    expect((await run()).outcome).toBe('ok');
  });

  it('does not replace a reasoned one with a plain one', async () => {
    m.briefs = [{ day: '2027-03-05', written: 'jkai' }];
    m.make.mockResolvedValue(made('code'));
    await run(true);
    expect(m.save).not.toHaveBeenCalled();
  });

  it('out of allowance: a plain brief, no model', async () => {
    m.allowed = false;
    m.make.mockResolvedValue(made('code'));
    expect((await run()).outcome).toBe('ok');
    expect(m.make).toHaveBeenCalledWith(expect.objectContaining({ model: null }));
  });
});
