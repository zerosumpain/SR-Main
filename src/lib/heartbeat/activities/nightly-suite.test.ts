import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ notify: vi.fn(async (_input: Record<string, unknown>) => ({ raised: true })), configured: true, production: true }));
vi.mock('$lib/server/notify', () => ({ notifyOwner: h.notify }));
vi.mock('$lib/advisories/scan.server', () => ({ isProductionHost: () => h.production }));
vi.mock('$lib/github/issues', () => ({ REPO_SLUG: 'o/r', githubToken: () => 't', githubConfigured: () => h.configured }));

import { nightlySuite } from './nightly-suite';

const ctx = { now: Date.parse('2026-12-22T08:10:00Z'), config: {}, action: {} as never };
const run = (id: number, conclusion: string) => ({ id, conclusion, html_url: `https://github.test/${id}`, updated_at: '2026-12-22T05:00:00Z' });
const github = (...runs: unknown[]) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ workflow_runs: runs }))));

beforeEach(() => {
  h.configured = true;
  h.production = true;
  h.notify.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe('nightly-suite', () => {
  it('tells the owner while the latest run is red, once per day', async () => {
    github(run(2, 'failure'), run(1, 'success'));
    await expect(nightlySuite.run(ctx)).resolves.toMatchObject({ outcome: 'ok', details: { runId: 2, raised: true } });
    expect(h.notify).toHaveBeenCalledOnce();
    expect(h.notify.mock.calls[0][0]).toMatchObject({ category: 'deploy', url: 'https://github.test/2', dedupeKey: 'nightly-suite:2026-12-22' });
  });

  it('treats a timed-out run as red', async () => {
    github(run(2, 'timed_out'));
    await nightlySuite.run(ctx);
    expect(h.notify).toHaveBeenCalledOnce();
  });

  it('says nothing when the latest run passed, whatever came before', async () => {
    github(run(2, 'success'), run(1, 'failure'));
    await expect(nightlySuite.run(ctx)).resolves.toMatchObject({ outcome: 'ok' });
    expect(h.notify).not.toHaveBeenCalled();
  });

  it('looks past a cancelled run to the last one with a verdict', async () => {
    github(run(3, 'cancelled'), run(2, 'failure'));
    await expect(nightlySuite.run(ctx)).resolves.toMatchObject({ details: { runId: 2 } });
    expect(h.notify).toHaveBeenCalledOnce();
  });

  it('reports a GitHub failure as its own error, not as a red suite', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })));
    await expect(nightlySuite.run(ctx)).resolves.toMatchObject({ outcome: 'error', summary: expect.stringContaining('502') });
    expect(h.notify).not.toHaveBeenCalled();
  });

  it('skips off production and without a token', async () => {
    h.configured = false;
    await expect(nightlySuite.run(ctx)).resolves.toMatchObject({ outcome: 'skipped' });
    h.configured = true;
    h.production = false;
    await expect(nightlySuite.run(ctx)).resolves.toMatchObject({ outcome: 'skipped' });
  });
});
