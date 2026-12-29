import { describe, it, expect } from 'vitest';
import {
  inScope,
  isForPhone,
  isOnFeed,
  livingPlanId,
  phonePage,
  noteHref,
  parseFeedbackBody,
  parseScope,
  thinkChannelOf,
  toFeedNote,
  toNativeDetail,
  toNativeNote,
  todayNotes,
  type ThinkRow,
} from './notes';
import { validateThinkOutput } from './audit';
import { makeCard } from './tools';
import { claimRefs } from '../refutations';

const NOW = new Date('2026-09-25T18:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);

function row(over: Partial<ThinkRow> = {}): ThinkRow {
  return {
    id: 't-1',
    kind: 'think_correlate',
    title: 'Late screens cost you deep sleep',
    narrative: 'On the 9 nights your last chat was after 23:30, deep sleep averaged 52 min against 71.\n\nNext: stop at 23:00 for a week.',
    explanation: 'Read 2 cards: health_series({"metric":"deep"}) · chat_threads({})',
    evidence: [
      { kind: 'think-card', id: 'health_series:[["metric","deep"]]@2026-09-25' },
      { kind: 'think-card', id: 'chat_threads:[]@2026-09-25' },
      { kind: 'think-question', id: 'chat', note: 'chat × correlate' },
    ],
    status: 'delivered',
    suppressedReason: null,
    feedback: null,
    createdAt: hoursAgo(2),
    deliveredAt: hoursAgo(2),
    note: null,
    ...over,
  };
}

describe('thinkChannelOf', () => {
  it('reads the recorded question first', () => {
    expect(thinkChannelOf(row().evidence, 'correlate')).toBe('chat');
  });

  it('falls back to the channel most cited cards came from, for notes written before the question was recorded', () => {
    const evidence = [
      { kind: 'think-card', id: 'ha_get_history:[["entity","climate.hall"]]@2026-09-25' },
      { kind: 'think-card', id: 'ha_query_state:[["entity","sensor.x"]]@2026-09-25' },
      { kind: 'think-card', id: 'health_series:[["metric","deep"]]@2026-09-25' },
    ];
    expect(thinkChannelOf(evidence, 'quality_of_life')).toBe('home');
  });

  it('then to the outcome, and null only when nothing names a channel', () => {
    const crossChannel = [{ kind: 'think-card', id: 'correlate:[["a","x"]]@2026-09-25' }];
    expect(thinkChannelOf(crossChannel, 'health_plan')).toBe('health');
    expect(thinkChannelOf(crossChannel, 'efficiency')).toBeNull();
    expect(thinkChannelOf(null, 'efficiency')).toBeNull();
  });

  it('ignores a question naming a channel that does not exist', () => {
    expect(thinkChannelOf([{ kind: 'think-question', id: 'weather' }], 'research')).toBe('research');
  });
});

describe('the audit records the channel, and the echo guard ignores it', () => {
  const cards = new Map([1, 2].map((n) => {
    const c = makeCard(n, 'spend', { n }, `card ${n}`, '2026-09-25');
    return [c.id, c] as const;
  }));
  const note = { outcome: 'money_analysis', title: 'Canva charged twice', body: 'Two Canva rows of £12.99 landed a day apart.', cites: ['C1', 'C2'] };

  it('adds a think-question reference naming the channel', () => {
    const out = validateThinkOutput({ notes: [note] }, cards, { channel: 'money' });
    const q = out.notes[0].candidate.evidence.find((e) => e.kind === 'think-question');
    expect(q).toEqual({ kind: 'think-question', id: 'money', note: 'money × money_analysis' });
  });

  it('never counts the channel as shared evidence — two notes from one channel are not one claim', () => {
    const out = validateThinkOutput({ notes: [note] }, cards, { channel: 'money' });
    const refs = claimRefs(out.notes[0].candidate.evidence);
    expect([...refs].some((r) => r.startsWith('think-question:'))).toBe(false);
    expect(refs.size).toBe(2);
  });
});

describe('what the feed and the phone show', () => {
  it('keeps delivered, rated and feed-only notes on the feed', () => {
    expect(isOnFeed(row())).toBe(true);
    expect(isOnFeed(row({ status: 'dismissed', feedback: 'not_useful' }))).toBe(true);
    expect(isOnFeed(row({ status: 'suppressed', suppressedReason: 'feed_only: daily cap' }))).toBe(true);
    expect(isOnFeed(row({ status: 'suppressed', suppressedReason: 'notify: owner routed it to feed' }))).toBe(true);
    expect(isOnFeed(row({ status: 'suppressed', suppressedReason: 'below_threshold (0.6 < 0.7)' }))).toBe(true);
  });

  it('keeps refuted, echoed, filed and non-think rows off it', () => {
    expect(isOnFeed(row({ status: 'suppressed', suppressedReason: 'already_refuted (Canva)' }))).toBe(false);
    expect(isOnFeed(row({ status: 'suppressed', suppressedReason: 'refuted_by_review' }))).toBe(false);
    expect(isOnFeed(row({ status: 'suppressed', suppressedReason: 'uncertain_after_review' }))).toBe(false);
    expect(isOnFeed(row({ status: 'suppressed', suppressedReason: null }))).toBe(false);
    expect(isOnFeed(row({ status: 'archived' }))).toBe(false);
    expect(isOnFeed(row({ kind: 'musing_health' }))).toBe(false);
    expect(isOnFeed(row({ kind: 'think_' }))).toBe(false);
  });

  it('keeps a never, and every note of a muted kind, off the phone', () => {
    expect(isForPhone(row(), new Set())).toBe(true);
    expect(isForPhone(row({ feedback: 'never_kind', status: 'dismissed' }), new Set())).toBe(false);
    expect(isForPhone(row(), new Set(['think_correlate']))).toBe(false);
  });

  it('one that is best left stays off Today, and says so on the phone’s own page', () => {
    const left = row({ id: 'l', narrative: 'Ride the loop.\n\nNext: Offer it', proposedActions: [{ kind: 'thinking', label: '', payload: JSON.stringify({ state: 'leave', at: '', by: 'daydream', why: 'You have the route.' }) }] });
    expect(todayNotes([left], new Set(), NOW)).toEqual([]);
    expect(toNativeDetail(left)).toMatchObject({ summary: 'Thought through, and best left. You have the route.\n\nRide the loop.', next: 'Offer it' });
  });

  it('Today: the newest two from 48 hours, never one he turned down', () => {
    const rows = [
      row({ id: 'old', createdAt: hoursAgo(50) }),
      row({ id: 'b', createdAt: hoursAgo(5) }),
      row({ id: 'no', createdAt: hoursAgo(1), status: 'dismissed', feedback: 'not_useful' }),
      row({ id: 'a', createdAt: hoursAgo(3), status: 'suppressed', suppressedReason: 'feed_only: daily cap', deliveredAt: null }),
      row({ id: 'c', createdAt: hoursAgo(8) }),
    ];
    expect(todayNotes(rows, new Set(), NOW).map((r) => r.id)).toEqual(['a', 'b']);
  });
});

describe('toNativeNote — the fixed wire shape', () => {
  it('maps a row to exactly the contract', () => {
    expect(toNativeNote(row({ feedback: 'useful', status: 'actioned' }))).toEqual({
      id: 't-1',
      outcome: 'correlate',
      channel: 'chat',
      title: 'Late screens cost you deep sleep',
      body: 'On the 9 nights your last chat was after 23:30, deep sleep averaged 52 min against 71.\n\nNext: stop at 23:00 for a week.',
      createdAt: hoursAgo(2).toISOString(),
      url: '/jkai/daydreams?note=t-1',
      feedback: 'useful',
    });
  });

  it('folds never into not_useful, and falls back to what it read when there is no narrative', () => {
    const n = toNativeNote(row({ feedback: 'never_kind', narrative: null }));
    expect(n.feedback).toBe('not_useful');
    expect(n.body).toMatch(/^Read 2 cards/);
    expect(toNativeNote(row({ feedback: 'not_useful' })).feedback).toBe('not_useful');
  });

  it('escapes an id in the link', () => {
    expect(noteHref('a b&c')).toBe('/jkai/daydreams?note=a%20b%26c');
  });

  it('the feed note keeps the verdict as given and says whether it interrupted him', () => {
    const f = toFeedNote(row({ feedback: 'never_kind', status: 'dismissed', deliveredAt: null }), new Set(['think_correlate']));
    expect(f.verdict).toBe('never_kind');
    expect(f.feedback).toBe('not_useful');
    expect(f.raised).toBe(false);
    expect(f.turnedDown).toBe(true);
    expect(f.kindMuted).toBe(true);
    expect(f.outcomeLabel).toBe('A connection');
    expect(f.channelLabel).toBe('Chat');
  });

  it('a step carried out is the note\'s result; a diary-shaped step is offered', () => {
    const plan = JSON.stringify({ kind: 'calendar_event', title: 'Chase', date: '2026-10-10', time: null });
    const done = toFeedNote(row({ feedback: null, proposedActions: [{ kind: 'calendar_event', label: 'Add “Chase” to your Home calendar on Sat 10 Oct', payload: plan, done: { at: 'x', calendar: 'Home', uid: 'u', eventId: null, undoneAt: null } }] }), new Set());
    expect(done.act?.status).toBe('done');
    expect(done.stage).toBe('result');
    expect(done.bucket).toBe('done');
    const open = toFeedNote(row({ feedback: null, narrative: 'The bike is late.\n\nNext: Put 10 October in the diary to chase it.' }), new Set());
    expect(open.act?.status).toBe('open');
    expect(toNativeDetail(row({ narrative: 'Nothing to do.\n\nNext: Cancel it.' })).act).toBeNull();
  });

  it('a ruling on the claim travels with the note, and his own counts as an answer', () => {
    const mine = toFeedNote(row({ feedback: null, reviewVerdict: 'refuted', reviewModel: 'owner', reviewReasoning: 'One is the receipt.', reviewNarrative: 'One is the receipt.' }), new Set());
    expect(mine.review).toEqual({ verdict: 'wrong', by: 'owner', reasoning: 'One is the receipt.', lesson: 'One is the receipt.' });
    expect(mine.bucket).toBe('done');
    const checked = toFeedNote(row({ feedback: null, reviewVerdict: 'verified', reviewModel: 'gpt-x', reviewNarrative: null }), new Set());
    expect(checked.review).toMatchObject({ verdict: 'holds', by: 'check', lesson: null });
    // A check's verdict is information, not his answer: still his call.
    expect(checked.bucket).toBe('decide');
    expect(toFeedNote(row({}), new Set()).review).toBeNull();
  });
});

describe('input', () => {
  it('scope: absent or all is everything, health is health, anything else is refused', () => {
    expect(parseScope(null)).toBe('all');
    expect(parseScope('')).toBe('all');
    expect(parseScope('health')).toBe('health');
    expect(parseScope('money')).toBeNull();
  });

  it('the health scope takes health-channel notes and every proposed week', () => {
    expect(inScope({ channel: 'health', outcome: 'correlate' }, 'health')).toBe(true);
    expect(inScope({ channel: 'diary', outcome: 'health_plan' }, 'health')).toBe(true);
    expect(inScope({ channel: 'home', outcome: 'correlate' }, 'health')).toBe(false);
    expect(inScope({ channel: null, outcome: 'build' }, 'all')).toBe(true);
  });

  it('feedback: maps the three wire verdicts, never onto the kind mute', () => {
    expect(parseFeedbackBody({ id: 'x', verdict: 'useful' })).toEqual({ ok: true, id: 'x', verdict: 'useful' });
    expect(parseFeedbackBody({ id: 'x', verdict: 'not_useful' })).toEqual({ ok: true, id: 'x', verdict: 'not_useful' });
    expect(parseFeedbackBody({ id: 'x', verdict: 'never' })).toEqual({ ok: true, id: 'x', verdict: 'never_kind' });
  });

  it('feedback: refuses anything else', () => {
    expect(parseFeedbackBody(null).ok).toBe(false);
    expect(parseFeedbackBody([]).ok).toBe(false);
    expect(parseFeedbackBody({ verdict: 'useful' }).ok).toBe(false);
    expect(parseFeedbackBody({ id: '  ', verdict: 'useful' }).ok).toBe(false);
    expect(parseFeedbackBody({ id: 'x', verdict: 'never_kind' }).ok).toBe(false);
    expect(parseFeedbackBody({ id: 'x', verdict: 'toString' }).ok).toBe(false);
    expect(parseFeedbackBody({ id: 'x' }).ok).toBe(false);
  });
});

describe('phonePage', () => {
  const n = (id: string, bucket: 'decide' | 'motion' | 'done', living = false) => ({ id, bucket, living });
  const ids = (xs: Array<{ id: string }>) => xs.map((x) => x.id);

  it('carries every note waiting for him, however old, in the order given', () => {
    const all = [...Array.from({ length: 50 }, (_, i) => n(`d${i}`, 'done')), n('old1', 'decide'), n('old2', 'decide')];
    const page = phonePage(all, 40);
    expect(page).toHaveLength(40);
    expect(ids(page).slice(-3)).toEqual(['d37', 'old1', 'old2']);
  });

  it('keeps the plan and what is under way ahead of finished notes, and never passes the limit', () => {
    const all = [n('a', 'done'), n('b', 'done'), n('plan', 'done', true), n('run', 'motion'), n('ask', 'decide')];
    expect(ids(phonePage(all, 3))).toEqual(['plan', 'run', 'ask']);
    expect(ids(phonePage(all, 1))).toEqual(['ask']);
    expect(ids(phonePage(all, 40))).toEqual(['a', 'b', 'plan', 'run', 'ask']);
  });
});

describe('the living week plan', () => {
  const plan = (id: string, h: number, over: Partial<ThinkRow> = {}) => row({ id, kind: 'think_health_plan', title: `Plan ${id}`, createdAt: hoursAgo(h), ...over });

  it('is the newest plan of the last week still on the feed', () => {
    expect(livingPlanId([plan('a', 90), plan('b', 30), row({ id: 'c' })], NOW)).toBe('b');
    expect(livingPlanId([plan('a', 8 * 24)], NOW)).toBeNull();
    expect(livingPlanId([plan('a', 30, { status: 'archived', suppressedReason: 'superseded: b' })], NOW)).toBeNull();
    expect(livingPlanId([plan('a', 30, { status: 'dismissed', feedback: 'not_useful' })], NOW)).toBeNull();
  });

  it('is unpinned the day after the date it gave, and no older plan takes its place', () => {
    const until = (h: number) => new Date(NOW.getTime() + h * 3_600_000);
    expect(livingPlanId([plan('a', 30, { relevantUntil: NOW })], NOW)).toBe('a');
    expect(livingPlanId([plan('a', 72, { relevantUntil: until(-30) }), plan('b', 100)], NOW)).toBeNull();
    expect(livingPlanId([plan('a', 72, { relevantUntil: until(48) })], NOW)).toBe('a');
  });

  it('leads the Today card, even when it is older than 48 hours', () => {
    const rows = [row({ id: 'n1', createdAt: hoursAgo(1) }), row({ id: 'n2', createdAt: hoursAgo(3) }), plan('p', 60)];
    expect(todayNotes(rows, new Set(), NOW).map((r) => r.id)).toEqual(['p', 'n1']);
    expect(todayNotes(rows.slice(0, 2), new Set(), NOW).map((r) => r.id)).toEqual(['n1', 'n2']);
  });

  it('carries his reason and the days it was found again onto the card', () => {
    const n = toFeedNote(
      row({ feedback: 'not_useful', feedbackNote: 'already_knew', proposedActions: [{ kind: 'seen_again', label: 'Found again 1 time', payload: '["2026-09-24"]', done: { at: 'x' } }] }),
      new Set(),
    );
    expect(n.reason).toBe('already_knew');
    expect(n.seenAgain).toEqual(['2026-09-24']);
    expect(n.living).toBe(false);
  });
});
