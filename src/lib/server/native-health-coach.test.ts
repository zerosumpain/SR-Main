import { beforeEach, describe, expect, it, vi } from 'vitest';

const sent: Array<{ method: string; path: string; body: string }> = [];
let reply = { status: 200, body: '{"ok":true}' };
const forgotten: string[][] = [];

vi.mock('$lib/server/extracted-app', () => ({
  getFromExtracted: vi.fn(),
  requestExtracted: vi.fn(async (_app: string, method: string, path: string, { body }: { body: Buffer }) => {
    sent.push({ method, path, body: body.toString('utf8') });
    return { status: reply.status, headers: {}, body: Buffer.from(reply.body) };
  }),
}));
vi.mock('./native-health-reads', () => ({ forgetNativeHealthReads: (...p: string[]) => forgotten.push(p) }));

import { answerWithWrite, coachWords, isGoalId } from './native-health-coach';

const ask = (body: string) => new Request('https://example.com/x', { method: 'POST', body });

beforeEach(() => {
  sent.length = 0;
  forgotten.length = 0;
  reply = { status: 200, body: '{"ok":true}' };
});

describe('the phone’s writes to the coach', () => {
  it('passes the body on as it came and forgets what it kept', async () => {
    const r = await answerWithWrite(ask('{"energy":2}'), 'POST', '/api/health/coach/log');
    expect([r.status, await r.json()]).toEqual([200, { ok: true }]);
    expect(sent).toEqual([{ method: 'POST', path: '/api/health/coach/log', body: '{"energy":2}' }]);
    expect(forgotten[0]).toEqual(['/api/health/coach', '/api/health/goals/summary']);
  });

  it('gives the reason a goal was turned down', async () => {
    reply = { status: 400, body: '{"error":"Four weeks is too soon."}' };
    const r = await answerWithWrite(ask('{}'), 'POST', '/api/health/goals');
    expect([r.status, await r.json()]).toEqual([400, { error: 'Four weeks is too soon.' }]);
  });

  it('does not pass off a closed lane or a broken answer as a refusal', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const bad of [{ status: 403, body: '{"error":"no"}' }, { status: 502, body: '<html>' }]) {
      reply = bad;
      expect((await answerWithWrite(ask('{}'), 'POST', '/api/health/goals')).status).toBe(503);
    }
  });

  it('takes no more than it could need', async () => {
    expect((await answerWithWrite(ask('x'.repeat(8193)), 'POST', '/api/health/goals')).status).toBe(413);
    expect(sent).toHaveLength(0);
  });

  it('lets a goal’s id be an id and nothing else', () => {
    expect(isGoalId('3f0c-ab')).toBe(true);
    for (const id of ['', '../coach/log', 'a/b', 'a?x=1', 'a'.repeat(65)]) expect(isGoalId(id)).toBe(false);
  });
});

describe('the coach in the day’s message', () => {
  const said = (tone: string) => ({ brief: { call: { word: 'Easy', line: 'Keep it slow.' }, verdict: { headline: { word: 'Too far', tone, line: 'Twice your longest.' } } } });

  it('leads with a telling-off and leaves praise for the page', () => {
    expect(coachWords(said('stern'))).toEqual({ title: null, body: 'Too far. Twice your longest.\nCoach: Easy. Keep it slow.' });
    expect(coachWords(said('good'))).toEqual({ title: null, body: 'Coach: Easy. Keep it slow.' });
    expect(coachWords({ brief: { ...said('good').brief, verdict: { headline: null } } })).toEqual({ title: null, body: 'Coach: Easy. Keep it slow.' });
  });

  it('leads with the way back when he has gone quiet, and drops the telling-off', () => {
    const nudge = { title: '5 days since you trained', line: 'Fifteen easy minutes is enough today.' };
    expect(coachWords({ brief: { ...said('stern').brief, nudge } })).toEqual({ title: nudge.title, body: `Coach: ${nudge.line}` });
  });
});
