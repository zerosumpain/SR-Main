import { beforeEach, describe, expect, it, vi } from 'vitest';

const posts: Array<{ path: string; body: unknown }> = [];
let tried: unknown;
let refused: string | null = null;

vi.mock('$lib/server/extracted-app', () => {
  class ExtractedAppError extends Error {
    detail?: string;
  }
  return {
    ExtractedAppError,
    getFromExtracted: vi.fn(async () => answer()),
    postToExtracted: vi.fn(async (_app: string, path: string, body: unknown) => {
      posts.push({ path, body });
      if (refused) throw Object.assign(new ExtractedAppError('health returned 400'), { detail: refused });
      return path.endsWith('/try') ? tried : { ok: true };
    }),
  };
});

import { coachLogTool, coachWeightsTool, goalSetTool, renderCoach, type CoachAnswer } from './coach.server';

const study = { id: 'spike', title: 'One run too long', means: 'Found this.', careful: 'Watched only.', who: 'Runners', strength: 'fair', source: 'A journal', url: 'https://example.com/1' };
const answer = (over: Partial<CoachAnswer['brief']> = {}): CoachAnswer => ({
  blind: false,
  profile: { kit: 'bands', strengthDays: [1], avoid: ['knee'], careful: true, cleared: null, weights: false, gym: null },
  evidence: { spike: study, unused: { ...study, id: 'unused', title: 'Never cited' } },
  brief: {
    day: 'Thursday', checked: false, goal: '5 km in 25:00',
    call: { kind: 'easy', word: 'Easy', line: 'Keep it slow.', figures: [{ label: 'for', value: '30 min' }] },
    reasons: [{ text: 'You ran long.', evidence: 'spike' }], options: [], strength: null, weights: null, watch: [], week: [],
    verdict: {
      headline: { word: 'Too far', tone: 'stern', line: 'That was twice your longest.', evidence: 'spike', about: 'River run' },
      track: { goal: '5 km in 25:00', now: '26:10', target: '25:00', heading: '25:30', share: 0.4, word: 'Behind', tone: 'firm', line: 'Thirty seconds short.', evidence: null },
      outings: [{ activityId: 'a1', name: 'River run', day: 'Wednesday', asked: 'Easy, 30 min', did: '17 km, hard', word: 'Too far', tone: 'stern', line: 'Not what was asked.', evidence: 'spike' }],
      skipped: { count: 1, tone: 'firm', line: 'One session missed.', evidence: null },
      changes: [{ day: 'Friday', was: 'Intervals', now: 'Rest', why: 'To let it settle.', evidence: null }],
      quiet: null,
    },
    history: { title: '40 runs and 300 km since January 2021', figures: [{ label: 'Longest', value: '21.2 km' }], builds: [{ label: 'January 2023', weeks: 14, km: 200, going: false }], points: [{ text: 'Add days first.', evidence: 'spike' }] },
    review: { span: 'last week', focus: { title: 'Ease off', line: 'Slow down.', evidence: null }, findings: [] },
    asks: [], advice: 'Not medical advice.',
    ...over,
  },
});

beforeEach(() => {
  posts.length = 0;
  refused = null;
  tried = null;
});

describe('the coach as text', () => {
  it('opens with the verdict, and puts what was done beside what was asked', () => {
    const lines = renderCoach(answer()).split('\n');
    expect(lines[0]).toBe('The verdict on what he has done (stern), River run: TOO FAR. That was twice your longest. [spike]');
    expect(lines[1]).toContain('5 km in 25:00 (firm): now 26:10, heading for 25:30');
    const text = lines.join('\n');
    expect(text).toContain('Wednesday, River run, 17 km, hard. Asked for: Easy, 30 min. Too far (stern).');
    expect(text).toContain('Missed (firm): One session missed.');
    expect(text).toContain('Each time he has built up: January 2023, 14 weeks and 200 km.');
    expect(text).toContain('  - Add days first. [spike]');
    expect(text).toContain('Friday: was Intervals, now Rest. To let it settle.');
  });

  it('only offers weights until he asks, then gives each lift its weight, its id and its swap', () => {
    const lift = { id: 'leg-press', name: 'Leg press', sets: '3 × 6', how: 'Push.', kg: 80, each: false, rest: '2 minutes', last: '75 kg for 6, two left', next: 'Add 5 kg.', swap: null };
    const weights = { on: false, where: 'the gym', when: 'Today', session: { title: 'Weights A', minutes: 50, how: 'Warm up.', lifts: [{ ...lift, swap: { ...lift, id: 'back-squat', name: 'Back squat', kg: null, last: null, next: 'Find it.' } }] }, why: [{ text: 'It works.', evidence: 'spike' }], progress: [] };
    expect(renderCoach(answer({ weights }))).toContain('He has NOT asked for it');
    const text = renderCoach(answer({ weights: { ...weights, on: true } }));
    expect(text).toContain('His weights routine, at the gym. When: Today');
    expect(text).toContain('Leg press (id leg-press), 3 × 6 at 80 kg, resting 2 minutes. Push. Last time 75 kg for 6, two left. Add 5 kg. Or: Back squat (id back-squat), 3 × 6, resting');
    expect(text).toContain('It works. [spike]');
  });

  it('turns weights on without losing what he had said before', async () => {
    await coachWeightsTool({ where: ' the gym ' });
    expect(posts[0]).toEqual({ path: '/api/health/coach/profile', body: { kit: 'gym', strengthDays: [1], avoid: ['knee'], careful: true, cleared: null, weights: true, gym: 'the gym' } });
    await coachWeightsTool({ on: false });
    expect(posts[1].body).toMatchObject({ kit: 'bands', weights: false, avoid: ['knee'] });
  });

  it('lists only the studies it cited, each once and with its link', () => {
    const text = renderCoach(answer());
    expect(text.match(/https:\/\/example\.com\/1/g)).toHaveLength(1);
    expect(text).not.toContain('Never cited');
  });

  it('starts with the day when there is nothing to judge', () => {
    const none = { headline: null, track: null, outings: [], skipped: null, changes: [], quiet: null };
    expect(renderCoach(answer({ verdict: none }))).toMatch(/^Today, Thursday: EASY\./);
  });
});

describe('what it carries back', () => {
  it('sends only what he said, and can raise a red flag but not lift one', async () => {
    await coachLogTool({ energy: 2, cleared: true, flag: false, nonsense: 1 });
    await coachLogTool({ danger_sign: true });
    expect(posts.map((p) => p.body)).toEqual([{ kind: 'morning', energy: 2 }, { kind: 'morning', flag: true }]);
  });

  it('does not set a goal there is no time for, and says what would do', async () => {
    tried = { ok: false, error: 'Four weeks is too soon.', due: '2027-06-01', dueWords: '1 June', target: 47, targetWords: '47' };
    await expect(goalSetTool({ metric: 'vo2max', target: 55, due: '2027-01-28' })).rejects.toThrow(/Not set.*too soon[\s\S]*1 June[\s\S]*aim for 47/);
    expect(posts.map((p) => p.path)).toEqual(['/api/health/goals/try']);
  });

  it('gives SR-Health’s own words for a refusal', async () => {
    refused = 'Pain goes from 0 to 10.';
    await expect(coachLogTool({ pain: 11 })).rejects.toThrow('Pain goes from 0 to 10.');
  });
});
