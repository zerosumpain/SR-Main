import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/db', () => ({ db: {} }));

const { buildFactory, jobsToWake, startOfDay, SWITCHED_OFF_AT } = await import('./factory.server');
const { HEARTBEAT_PAUSE_AFTER } = await import('$lib/heartbeat/audit');
type JobRow = Parameters<typeof buildFactory>[0]['jobs'][number];
type ProcessRuns = NonNullable<ReturnType<Parameters<typeof buildFactory>[0]['runs']['get']>>;

const now = new Date('2026-12-30T12:00:00Z');
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
const job = (name: string, over: Partial<JobRow> = {}): JobRow => ({
  name, kind: 'system-scan', status: 'active', cadenceSeconds: 900, nextRunAt: ago(-5), lastRunAt: ago(10), consecutiveFailures: 0,
  activeHoursStart: null, activeHoursEnd: null, activeHoursTz: null, pulseOutcome: 'ok', pulseDetails: null, pulseAt: ago(10), ...over,
});
const one = (jobs: JobRow[], id: string, extra: { runs?: Map<string, ProcessRuns>; held?: boolean } = {}) =>
  buildFactory({ jobs, runs: extra.runs ?? new Map(), held: !!extra.held, now }).processes.find((p) => p.id === id)!;
const did = (over: Partial<ProcessRuns>): ProcessRuns => ({ today: { runs: 1, made: 0, failed: 0 }, latest: null, open: [], ...over });

describe('the factory', () => {
  it('is quiet when every job is on time', () => {
    expect(one([job('daydream-mail')], 'thinking')).toMatchObject({ state: 'idle', stuck: null });
  });

  it('calls off what somebody paused, and only when nothing else in it runs', () => {
    expect(one([job('daydream-mail', { status: 'paused' })], 'thinking')).toMatchObject({ state: 'off', stuck: null, next: null });
    expect(one([job('daydream-mail', { status: 'paused', nextRunAt: ago(600) }), job('daydream-think')], 'thinking')).toMatchObject({ state: 'idle', stuck: null });
    expect(one([job('daydream-mail', { status: 'paused' })], 'thinking', { held: true })).toMatchObject({ state: 'off', now: null });
    // Failing a little when he paused it does not make it one the heartbeat switched off.
    expect(one([job('daydream-mail', { status: 'paused', consecutiveFailures: SWITCHED_OFF_AT - 1 })], 'thinking').state).toBe('off');
    expect(SWITCHED_OFF_AT).toBe(HEARTBEAT_PAUSE_AFTER);
  });

  it('calls stuck: switched off for failing, failing, a hidden fault and late', () => {
    expect(one([job('daydream-mail', { status: 'paused', consecutiveFailures: 10 })], 'thinking').stuck).toMatchObject({ why: 'Looking at new mail was switched off after failing.', act: 'resume' });
    expect(one([job('daydream-mail', { consecutiveFailures: 3 })], 'thinking').stuck?.why).toBe('Looking at new mail has failed 3 times in a row.');
    expect(one([job('daydream-mail', { consecutiveFailures: 2 })], 'thinking').state).toBe('idle');
    expect(one([job('household-live', { pulseDetails: { crossings: { errors: ['x'] } } })], 'where').stuck?.why).toBe('Arrivals and departures reported a fault on its last run.');
    expect(one([job('daydream-mail', { nextRunAt: ago(45) })], 'thinking').stuck?.why).toBe('Looking at new mail is late: it was due at 11:15.');
    expect(one([job('daydream-mail', { nextRunAt: ago(20) })], 'thinking').stuck).toBeNull();
  });

  it('gives the day of a time that is not today', () => {
    const monday = new Date('2027-01-04T03:00:00Z');
    expect(one([job('security-advisories', { nextRunAt: monday })], 'safety').next).toBe('Checking for security warnings on Monday at 03:00');
    expect(one([job('security-advisories', { nextRunAt: ago(-60) })], 'safety').next).toBe('Checking for security warnings at 13:00');
  });

  it('is not late outside its hours or while held', () => {
    const night = job('daydream-mail', { nextRunAt: ago(600), activeHoursStart: '01:00', activeHoursEnd: '05:00' });
    expect(one([night], 'thinking').stuck).toBeNull();
    expect(one([job('daydream-mail', { nextRunAt: ago(600) })], 'thinking', { held: true })).toMatchObject({ state: 'waiting', now: 'On hold', stuck: null });
    // What keeps people safe is still expected on time while held.
    expect(one([job('household-live', { nextRunAt: ago(600) })], 'where', { held: true }).state).toBe('stuck');
  });

  it('says a worker went away, and shows one that is working', () => {
    const run = { title: 'Thinking a question over', detail: null, state: 'running', startedAt: ago(30) };
    const gone = new Map([['thinking', did({ latest: { ...run, aliveUntil: ago(20) }, open: [{ ...run, aliveUntil: ago(20) }] })]]);
    expect(one([job('daydream-think')], 'thinking', { runs: gone }).stuck?.why).toBe('It was cut off part way, most likely by a restart.');
    const live = new Map([['thinking', did({ latest: { ...run, aliveUntil: ago(-4) }, open: [{ ...run, aliveUntil: ago(-4) }] })]]);
    expect(one([job('daydream-think', { nextRunAt: ago(30) })], 'thinking', { runs: live })).toMatchObject({ state: 'working', now: 'Thinking a question over' });
  });

  it('counts what passed through each station today', () => {
    const view = buildFactory({ jobs: [job('daydream-mail')], runs: new Map([['thinking', did({ today: { runs: 4, made: 2, failed: 1 } })]]), held: false, now });
    expect(view.counts.think).toBe(4);
    expect(view.outs).toMatchObject({ think: '2 made', sense: 'Nothing yet' });
    expect(view.headline).toBe('Everything is flowing.');
    expect(view.processes.map((p) => p.id)).toEqual(['thinking']);
  });

  it('starts the day at London midnight, summer and winter', () => {
    expect(startOfDay(now).toISOString()).toBe('2026-12-30T00:00:00.000Z');
    expect(startOfDay(new Date('2027-07-01T12:00:00Z')).toISOString()).toBe('2027-06-30T23:00:00.000Z');
  });
});

describe('setting a stuck part going', () => {
  const names = (op: 'retry' | 'resume', jobs: JobRow[]) => jobsToWake('thinking', op, jobs, now).map((j) => j.name);

  it('switches back on what failing switched off, and never what he paused', () => {
    expect(names('resume', [job('daydream-mail', { status: 'paused', consecutiveFailures: 10 }), job('daydream-here', { status: 'paused' }), job('daydream-think')])).toEqual(['daydream-mail']);
  });

  it('tries again only what is failing or late, or else the one that ran last', () => {
    expect(names('retry', [job('daydream-mail', { consecutiveFailures: 3 }), job('daydream-think'), job('household-live', { consecutiveFailures: 5 })])).toEqual(['daydream-mail']);
    expect(names('retry', [job('daydream-mail', { nextRunAt: ago(90) }), job('daydream-think')])).toEqual(['daydream-mail']);
    expect(names('retry', [job('daydream-mail', { lastRunAt: ago(60) }), job('daydream-think', { lastRunAt: ago(20) })])).toEqual(['daydream-think']);
  });
});
