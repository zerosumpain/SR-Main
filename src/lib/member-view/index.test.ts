import { describe, expect, it } from 'vitest';
import type { NarrativeRun } from '$lib/workflows-client/doctor-client';
import {
  mayFollow,
  memberArchiveRow,
  memberDoctorRun,
} from './index';

const SECRET = 'my bank refresh token and Katie’s birthday';

/** Nothing sensitive survives anywhere in the serialised value. */
function clean(v: unknown) {
  expect(JSON.stringify(v)).not.toContain(SECRET);
}

describe('develop', () => {
  it('an archive row keeps its shape and drops the prompt, config and cost', () => {
    const row = memberArchiveRow({
      id: 'b1', title: 'Fix the map', prompt: SECRET, status: 'done', outcome: 'delivered', planStatus: null,
      origin: 'manual', gitTargetConfig: { token: SECRET }, publishedSlug: 'map', projectSlug: null,
      serveConfig: { env: SECRET }, cardTitle: null, cardBlurb: null, cardTag: null, iterationCount: 3,
      tokensUsed: 900, costUsd: 4.2, conversationId: SECRET, budgetConfig: { cap: 9 }, createdAt: '2026-09-01',
    });
    clean(row);
    expect(row).toMatchObject({ id: 'b1', title: 'Fix the map', prompt: '', iterationCount: 3, tokensUsed: null });
    expect(row).not.toHaveProperty('costUsd');
    expect(row).not.toHaveProperty('conversationId');
  });
});

describe('doctor', () => {
  it('keeps the night as numbers', () => {
    const run = {
      runId: 'r1', createdAt: 'c',
      data: {
        status: 'complete', trigger: 'cron', startedAt: 's', phases: { gather: { status: 'ok', detail: SECRET, ms: 20 } },
        llmCalls: 2, tokensIn: 1, tokensOut: 1, costUsd: 3.5, workflowsFailing: 4, signaturesSeen: 1,
        autoApplyEnabled: false, breakerEnabled: true, fixesApplied: 1, fixesReverted: 0, fixesRefusedSensitive: 0,
        schedulesQuarantined: 0, proposalsOpened: 0, findingsResolved: 0, whatsappDelivered: true,
        actions: [{ workflow: SECRET }], report: SECRET,
      },
    } as unknown as NarrativeRun;
    const out = memberDoctorRun(run);
    clean(out);
    expect(out.data.workflowsFailing).toBe(4);
    expect(out.data.costUsd).toBe(0);
    expect(out.data.phases.gather).toEqual({ status: 'ok', ms: 20 });
  });
});

describe('mayFollow', () => {
  it('lets the owner (no reach) follow anything', () => {
    expect(mayFollow('/admin/ai/doctor', undefined)).toBe(true);
  });

  it('lets a member follow only a page in reach, ignoring the query', () => {
    const reach = ['/jkai/develop', '/jkai/develop/doctor'];
    expect(mayFollow('/jkai/develop/doctor', reach)).toBe(true);
    expect(mayFollow('/jkai/develop?tab=a#x', reach)).toBe(true);
    expect(mayFollow('/jkai/develop/backlog?q=file', reach)).toBe(false);
    expect(mayFollow('/jkai/canvas/monthly-burn', reach)).toBe(false);
    expect(mayFollow('/jkai/daydreams', reach)).toBe(false);
  });
});
