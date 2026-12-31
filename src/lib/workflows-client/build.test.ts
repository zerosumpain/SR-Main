import { describe, expect, it, vi } from 'vitest';
vi.mock('$lib/db', () => ({ db: {} }));
vi.mock('./runtime-client', () => ({ invokeWorkflowRuntime: vi.fn() }));
import { cronOf } from './build';
import { progressOf } from './build-state.server';

describe('cronOf', () => {
  it('reads a schedule row in either spelling, and nothing from an event or no row', () => {
    expect(cronOf({ config: { expression: '0 9 * * *', timezone: 'Europe/London' } })).toBe('0 9 * * *');
    expect(cronOf({ config: { cron: '0 8 * * *' } })).toBe('0 8 * * *');
    expect(cronOf({ config: { eventType: 'release.live' } })).toBeNull();
    expect(cronOf(undefined)).toBeNull();
  });
});

describe('progressOf', () => {
  const at = new Date('2026-12-31T09:00:00Z');
  const soon = at.getTime() + 60_000;
  it('says it is being built, until a build that long could only have died', () => {
    expect(progressOf({ status: 'building' }, at, soon)).toEqual({ building: true, problem: null });
    expect(progressOf({ status: 'building' }, at, at.getTime() + 21 * 60_000)).toMatchObject({ building: false, problem: expect.stringContaining('stopped') });
  });
  it('gives the reason it was left off, or the question it waits on, and nothing once done', () => {
    expect(progressOf({ status: 'failed', error: 'Built but left switched off: no shop is named.' }, at, soon).problem).toMatch(/no shop is named/);
    expect(progressOf({ status: 'needs_input', question: 'Which shop?' }, at, soon).problem).toBe('It has a question first: Which shop?');
    expect(progressOf({ status: 'done' }, at, soon)).toEqual({ building: false, problem: null });
    expect(progressOf(null, at, soon)).toEqual({ building: false, problem: null });
  });
});
