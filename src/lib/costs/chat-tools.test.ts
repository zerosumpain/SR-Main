import { describe, expect, it, vi } from 'vitest';

const days: number[] = [];
vi.mock('./summary.server', () => ({ costSummary: async (d: number) => (days.push(d), { days: d, totalUsd: 1.5, calls: 3, unpricedCalls: 1, byWork: [], byModel: [], byDay: [] }) }));
vi.mock('$lib/server/models/openrouter-credits', () => ({ getOpenRouterCredits: async () => { throw new Error('down'); } }));
const { tools } = await import('$lib/tools/registry-internal');
await import('./chat-tools');
const tool = tools.find((t) => t.name === 'model_costs')!;
const run = (args: Record<string, unknown>, principalId = 'owner') => tool.handler(args, { emit: () => {}, principalId });

describe('model_costs', () => {
  it('is the owner\'s read, and answers without the credit when that is down', async () => {
    expect(tool.effect).toBe('read');
    expect((await run({}, 'u_member')).success).toBe(false);
    expect((await run({})).data).toMatchObject({ totalUsd: 1.5, openRouterCredit: null, url: '/admin/ops/costs' });
    await run({ days: 0 });
    await run({ days: 1 });
    await run({ days: 400 });
    expect(days).toEqual([7, 7, 1, 90]);
  });
});
