import { describe, expect, it } from 'vitest';
import { answerHandoff, changeHandoff, checkDue, handoffLine, shippedAt, startHandoff, weekOf, type Handoff, canStart, startNow } from './handoff';

const now = new Date('2026-12-23T09:00:00Z');
const PR = 'https://github.com/zerosumpain/SR-Drive/pull/12';
const h = (over: Partial<Handoff> = {}) => startHandoff({ repo: 'SR-Drive', at: '2026-12-01T00:00:00Z', ...over });
const measure = { what: 'Opens', now: '0', target: '3' };

describe('one accepted idea on its way', () => {
  it('goes taken, ready, live, and stamps each step', () => {
    const taken = changeHandoff(h(), { state: 'building' }, now);
    expect(taken).toMatchObject({ ok: true, handoff: { state: 'building', at: now.toISOString() } });
    const ready = changeHandoff(h({ state: 'building' }), { state: 'ready', link: 'http://preview.test/', prUrl: PR }, now);
    expect(ready).toMatchObject({ ok: true, handoff: { state: 'ready' } });
    expect(changeHandoff(h({ state: 'ready' }), { state: 'live' }, now)).toMatchObject({ ok: true, handoff: { liveAt: now.toISOString() } });
  });
  it.each([
    [h(), { state: 'ready' as const, link: 'http://x/' }, /cannot go straight/],
    [h(), { state: 'live' as const }, /cannot go straight/],
    [h({ state: 'live' }), { state: 'building' as const }, /cannot go straight/],
    [h({ state: 'building' }), { state: 'ready' as const }, /something for him to look at/],
    [h(), { prUrl: 'https://github.com/someone/else/pull/1' }, /pull request/],
    [h(), { link: 'javascript:alert(1)' }, /web address/],
  ])('refuses %#', (from, change, why) => {
    const r = changeHandoff(from, change, now);
    expect(r.ok).toBe(false);
    expect((r as { reason: string }).reason).toMatch(why);
  });
  it('is his to try as soon as it has a preview, with or without a pull request', () => {
    const r = changeHandoff(h({ state: 'building' }), { link: 'http://preview.test/', note: 'Try it' }, now);
    expect(r).toMatchObject({ ok: true, handoff: { state: 'ready', at: now.toISOString(), prUrl: null } });
    // The pull request can follow, and a link alone never starts something nobody took.
    expect(r.ok && changeHandoff(r.handoff, { state: 'ready', prUrl: PR }, now)).toMatchObject({ ok: true, handoff: { state: 'ready', link: 'http://preview.test/', prUrl: PR } });
    expect(changeHandoff(h(), { link: 'http://preview.test/' }, now)).toMatchObject({ handoff: { state: 'queued' } });
  });
  it('keeps what a change leaves out, and when it entered the state', () => {
    const r = changeHandoff(h({ note: 'x', prUrl: PR }), { repo: 'SR-Main' }, now);
    expect(r).toMatchObject({ handoff: { note: 'x', prUrl: PR, repo: 'SR-Main', at: '2026-12-01T00:00:00Z' } });
  });
});

describe('did it ship, and did it work', () => {
  const shipped = [{ repo: 'SR-Main', number: 12, at: '2026-12-02T00:00:00Z' }, { repo: 'sr-drive', number: 12, at: '2026-12-03T00:00:00Z' }];
  it('reads the release of its own pull request, in its own repository', () => {
    expect(shippedAt(h({ state: 'ready', prUrl: PR }), shipped)).toBe('2026-12-03T00:00:00Z');
    expect(shippedAt(h({ state: 'ready' }), shipped)).toBeNull();
    expect(shippedAt(h({ state: 'live', prUrl: PR }), shipped)).toBeNull();
  });
  it('tells the week: verdicts, then what went live, then what waits for him', () => {
    const worked = { at: '2026-12-22T00:00:00Z', result: 'no' as const, now: '5', why: 'x' };
    const items = [
      { title: 'A', handoff: h({ state: 'ready' }) },
      { title: 'B', handoff: h({ state: 'live', liveAt: '2026-12-20T00:00:00Z' }) },
      { title: 'C', handoff: h({ state: 'live', liveAt: '2026-11-20T00:00:00Z', worked }) },
      { title: 'D', handoff: h({ state: 'live', liveAt: '2026-11-20T00:00:00Z' }) },
      { title: 'E', handoff: h() },
    ];
    expect(weekOf(items, new Date('2026-12-16T09:00:00Z'))).toEqual(['It did not work: C', 'Live: B', 'Ready for you to test: A']);
  });
  it('checks once, thirty days on, and only against a number', () => {
    const live = h({ state: 'live', liveAt: '2026-11-23T08:00:00Z', measure });
    expect(checkDue(live, now)).toBe(true);
    expect(checkDue({ ...live, liveAt: '2026-11-24T08:00:00Z' }, now)).toBe(false);
    expect(checkDue({ ...live, measure: null }, now)).toBe(false);
    const worked = { ...live, worked: { at: now.toISOString(), result: 'partly' as const, now: '1', why: 'One open.' } };
    expect(checkDue(worked, now)).toBe(false);
    expect(handoffLine(worked)).toBe('It partly worked: One open.');
  });
});

describe('starting one on the home server', () => {
  const main = (over: Partial<Handoff> = {}) => h({ repo: 'SR-Main', ...over });
  const started = startNow(main(), now) as { ok: true; handoff: Handoff };
  it('keeps the first press, and only for a repository the worker may build in', () => {
    expect(started.handoff.startAt).toBe(now.toISOString());
    expect(startNow(started.handoff, new Date(now.getTime() + 60_000))).toEqual(started);
    expect([canStart(main()), canStart(started.handoff), canStart(h({ repo: 'SR-Infra' })), canStart(h({ repo: 'SR-Drive' }))]).toEqual([true, false, false, true]);
    expect(startNow(h({ repo: 'SR-Infra' }), now)).toMatchObject({ ok: false, reason: expect.stringContaining('session') });
    expect(startNow(main({ state: 'building' }), now).ok).toBe(false);
  });
  it('is used up by taking it, so a failure never starts itself again', () => {
    const noted = changeHandoff(started.handoff, { note: 'x' }, now) as { handoff: Handoff };
    expect(noted.handoff.startAt).toBeTruthy();
    expect(changeHandoff(started.handoff, { repo: 'SR-Infra' }, now)).toMatchObject({ handoff: { startAt: null } });
    const taken = changeHandoff(started.handoff, { state: 'building' }, now) as { handoff: Handoff };
    expect(taken.handoff.startAt).toBeNull();
    expect(changeHandoff(main({ link: 'http://old.test/' }), { state: 'building' }, now)).toMatchObject({ handoff: { link: null } });
    expect(changeHandoff(taken.handoff, { state: 'queued' }, now)).toMatchObject({ handoff: { state: 'queued', startAt: null } });
  });
});

describe('his answer to one that is ready', () => {
  const ready = h({ state: 'ready', link: 'http://preview.test/', prUrl: PR });
  it('marks a yes and leaves it ready, until it moves on', () => {
    const r = answerHandoff(ready, { good: true }, now);
    expect(r).toMatchObject({ ok: true, handoff: { state: 'ready', approvedAt: now.toISOString() } });
    expect(changeHandoff((r as { handoff: Handoff }).handoff, { state: 'live' }, now)).toMatchObject({ handoff: { approvedAt: null } });
  });
  it('sends a no back to the queue with his reason', () => {
    expect(answerHandoff(ready, { good: false, why: ' Wrong shop ' }, now)).toMatchObject({ ok: true, handoff: { state: 'queued', note: 'Sent back after he tried it: Wrong shop', prUrl: PR } });
  });
  it('needs a reason for a no, and something to answer', () => {
    expect(answerHandoff(ready, { good: false, why: ' ' }, now).ok).toBe(false);
    expect(answerHandoff(h(), { good: true }, now).ok).toBe(false);
  });
});
