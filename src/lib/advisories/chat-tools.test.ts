import { beforeEach, describe, expect, it, vi } from 'vitest';

// jkai's read of the weekly advisory check. Findings are synthetic.
const h = vi.hoisted(() => ({ runs: [] as unknown[] }));
vi.mock('./scan.server', () => ({ isScanRunning: () => false, listAdvisoryRuns: async () => h.runs }));

const { tools } = await import('$lib/tools/registry-internal');
await import('./chat-tools');
const { MEMBER_SAFE_TOOLS, tierOf, principalRefusal } = await import('$lib/tools/invoke-contract');
const { WHATSAPP_READ_TOOLS } = await import('$lib/integrations/whatsapp/tool-whitelist');

const NAME = 'security_advisories';
const tool = tools.find((t) => t.name === NAME)!;
const run = (args: Record<string, unknown> = {}, principalId?: string) => tool.handler(args, { emit: () => {}, ...(principalId ? { principalId } : {}) });

const found = (scope: string, name: string, version: string, id: string, severity: string, over: Record<string, unknown> = {}) => ({
  key: `${scope}|npm|${name}@${version}|${id}`, id, kind: 'advisory', severity, scope, where: `${scope} · npm`, name, version, dev: false, summary: `Synthetic ${id}`, fixedIn: '9.9.9', url: `https://example.test/${id}`, ...over,
});
const checked = (over: Record<string, unknown> = {}) => ({
  id: 'r1',
  status: 'ok',
  startedAt: '2026-01-04T06:00:00Z',
  counts: { critical: 1, high: 1, moderate: 0, low: 0, unknown: 0 },
  findings: [
    found('app-a', 'left', '1.0.0', 'X-1', 'high'),
    found('app-a', 'left', '1.0.0', 'X-2', 'low'),
    found('app-b', 'tool', '2.0.0', 'X-3', 'critical', { dev: true }),
    found('app-b', 'judged', '3.0.0', 'X-4', 'high', { accepted: { reason: 'r', reviewed: 'd' } }),
  ],
  newKeys: ['app-b|npm|tool@2.0.0|X-3'],
  resolvedKeys: ['app-a|npm|@s/old@1.2.3|X-8', 'app-a|npm|@s/old@1.2.3|X-9'],
  coverage: [{ source: 'feed', ok: true, detail: '' }],
  ...over,
});

describe('security_advisories', () => {
  beforeEach(() => {
    h.runs = [];
  });

  it('is a read, owner-only, and off the member and WhatsApp lists', async () => {
    h.runs = [checked()];
    expect(tierOf(tool)).toEqual({ effect: 'read', confirm: 'never', lane: 'standard' });
    expect(tool.toolset).toBe('estate');
    expect(MEMBER_SAFE_TOOLS.includes(NAME)).toBe(false);
    expect((WHATSAPP_READ_TOOLS as readonly string[]).includes(NAME)).toBe(false);
    const r = await run({}, 'u_member');
    expect(r).toMatchObject({ success: false, error: expect.stringMatching(/owner/) });
    expect(JSON.stringify(r)).not.toContain('left');
    expect(principalRefusal({ principalId: 'u_member', via: 'session', attended: true, jobId: 'j', allowedTools: [NAME] }, { name: NAME, tier: tierOf(tool) })).toBeTruthy();
  });

  it('lists each thing to upgrade once, worst first, and what was cleared', async () => {
    h.runs = [checked()];
    const { data } = await run();
    expect(data).toMatchObject({
      checkedAt: '2026-01-04T06:00:00Z',
      counts: { critical: 1, high: 1 },
      matching: 2,
      reviewedAndAccepted: 1,
      open: [
        { severity: 'critical', name: 'tool', buildToolOnly: true, newSinceLastCheck: 1 },
        { severity: 'high', name: 'left', advisories: 2, fixedIn: '9.9.9' },
      ],
      clearedSinceLastCheck: { count: 1, names: ['@s/old 1.2.3 (app-a)'] },
      url: '/admin/access/security?tab=advisories',
    });
    expect(JSON.stringify(data)).not.toContain('judged');
    expect((await run({ where: 'APP-A' })).data).toMatchObject({ matching: 1, open: [{ name: 'left' }] });
    expect((await run({ severity: 'critical' })).data).toMatchObject({ matching: 1, open: [{ name: 'tool' }] });
  });

  it('never reads a failed or missing check as all clear', async () => {
    expect((await run()).data).toMatchObject({ checkedAt: null, message: expect.stringMatching(/never run/) });
    const broke = { ...checked(), status: 'failed', startedAt: '2026-01-11T06:00:00Z', findings: [], error: 'no network' };
    h.runs = [broke];
    expect((await run()).data).toMatchObject({ checkedAt: null, lastCheckFailed: { error: 'no network' } });
    h.runs = [broke, checked({ coverage: [{ source: 'feed', ok: false, detail: 'timed out' }] })];
    expect((await run()).data).toMatchObject({ checkedAt: '2026-01-04T06:00:00Z', matching: 2, lastCheckFailed: { at: '2026-01-11T06:00:00Z' }, couldNotCheck: ['feed: timed out'] });
  });
});
