import { describe, expect, it } from 'vitest';
import { answersIn } from './answers';
import { clashesIn } from './clash';
import { guessContexts, kinship, readLabel, withLabel } from './context';
import { graphTies } from './graph';
import { LONG_SHOT, groupsIn, linksIn, relevanceOf } from './join';
import { joinedRules, readJoinedState, toJudge } from './judge';
import { NO_TALLY, START, TIES, liftOf, tally } from './lift';
import { calendarTrace, mailTrace, type Trace } from './traces';
import { arrivedAt } from './where';
import { promisePoints } from './worth';
import { readBasis } from './shape';

const TODAY = '2026-12-26';
const t = (ref: string, over: Partial<Trace> = {}): Trace => ({
  ref, stream: ref.split(':')[0] as Trace['stream'], day: '2026-12-20', dates: [], title: ref, text: ref, names: [], amounts: [], href: null, asks: false, ...over,
});
const gbp = (pounds: number, role: 'moves' | 'bound') => ({ minor: pounds * 100, currency: 'GBP', role });

const renewal = t('email:home', { title: 'Your Acorn policy is about to renew', text: 'Home insurance, buildings and contents, renews on 20 January', category: 'renewal', dates: ['2027-01-20'], names: ['Acorn'], contexts: ['home', 'money'], amounts: [gbp(1_500_000, 'bound'), gbp(310, 'moves')], asks: true });
const deck = t('file:deck', { title: 'Programme baseline.pptx', text: 'Estimated funding for the centre', contexts: ['work'], amounts: [gbp(1_500_000, 'moves')] });
const bike = t('email:bike', { title: 'Order confirmation: a mountain bike', text: 'Bought a bike', category: 'receipt', day: '2026-10-04', contexts: ['vehicle', 'shopping'], amounts: [gbp(4200, 'moves')], background: true });

describe('a renewal and a deck', () => {
  it('a cover limit that matches a budget is not a link', () => {
    expect(linksIn([renewal, deck], TODAY)).toEqual([]);
  });

  it('a renewal of house cover finds what was bought since the last one, though both are email', () => {
    const [g] = groupsIn([renewal, bike], linksIn([renewal, bike], TODAY));
    expect(g.traces.map((x) => x.ref)).toEqual(['email:home', 'email:bike']);
    expect(g.ties).toEqual(['answer']);
    expect(g.relevance).toBe(1);
  });

  it('something read only as background never asks', () => {
    expect(answersIn([{ ...renewal, background: true }, bike], TODAY)).toEqual([]);
  });

  it('a holiday or a small thing is not something to insure', () => {
    for (const x of [{ ...bike, title: 'Your hotel receipt' }, { ...bike, amounts: [gbp(40, 'moves')] }]) expect(answersIn([renewal, x], TODAY)).toEqual([]);
  });

  it('being about the house does not make two things one matter', () => {
    const [a, b] = [t('email:a', { subjects: ['home:house'] }), t('calendar:b', { subjects: ['home:house'] })];
    expect(linksIn([a, b], TODAY)).toEqual([]);
    expect(linksIn([{ ...a, subjects: ['pet:rex'] }, { ...b, subjects: ['pet:rex'] }], TODAY)).toMatchObject([{ ties: ['subject'] }]);
  });

  it('a limit is nothing to lose', () => {
    const only = { ...renewal, amounts: [gbp(1_500_000, 'bound')] };
    expect(promisePoints({ key: 'k', traces: [only], strength: 0, why: [] }, TODAY).stake).toBe(0);
  });
});

describe('parts of life', () => {
  it('a thing can have several, and the common ones do not make two things kin', () => {
    expect(guessContexts({ stream: 'email', title: 'School ski trip: final payment', text: 'Pay for the ski trip', names: [] }, 'school')).toEqual(expect.arrayContaining(['school', 'travel']));
    expect(kinship(['home', 'money'], ['work', 'money'])).toBe('unknown');
    expect(kinship(['home', 'money'], ['work'])).toBe('apart');
    expect(kinship(['school', 'travel'], ['travel'])).toBe('shared');
    expect(kinship(undefined, ['work'])).toBe('unknown');
  });

  it('reads only labels it knows', () => {
    const l = readLabel({ contexts: ['home', 'wizardry'], about: ['pet:rex', 'nonsense'], who: ['alex', 'stranger'], town: 'Leeds', standing: 'booked' }, ['alex', 'sam'])!;
    expect(l).toMatchObject({ contexts: ['home'], subjects: ['pet:rex'], who: ['alex'], town: 'Leeds', standing: 'booked' });
    expect(readLabel({ contexts: ['wizardry'] }, [])).toBeNull();
    expect(withLabel(renewal, l, ['alex', 'sam'], 'alex').contexts).toEqual(['home']);
  });

  it('a coincidence between two parts that never meet is kept, at the back', () => {
    const [a, b] = [t('email:a', { contexts: ['shopping', 'home'] }), t('file:b', { contexts: ['work'] })];
    const far = relevanceOf([a, b], ['money']);
    expect(far).toBeGreaterThan(0);
    expect(far).toBeLessThan(LONG_SHOT);
    expect(relevanceOf([a, b], ['clash'])).toBe(1);
  });
});

describe('clashes', () => {
  const at = (ref: string, from: string, to: string, over: Partial<Trace> = {}) => t(ref, { day: from.slice(0, 10), dates: [from.slice(0, 10)], fixed: true, hours: { from: `${from}:00.000Z`, to: `${to}:00.000Z` }, who: ['alex'], standing: 'booked', ...over });

  it('one person, two things, the same hours: work and home alike', () => {
    const [a, b] = [at('calendar:board', '2027-01-12T15:00', '2027-01-12T17:00', { contexts: ['work'], title: 'Board meeting' }), at('email:parents', '2027-01-12T16:30', '2027-01-12T18:00', { contexts: ['school'], title: 'Parents evening' })];
    expect(clashesIn([a, b], TODAY)).toMatchObject([{ how: 'overlap', odds: 'sure' }]);
    expect(clashesIn([a, { ...b, who: ['sam'] }], TODAY)).toEqual([]);
  });

  it('no time to get from one to the other', () => {
    const [a, b] = [at('calendar:one', '2027-01-12T09:00', '2027-01-12T12:00', { title: 'Conference', at: { name: 'London', lat: 51.5, lon: -0.1 } }), at('calendar:two', '2027-01-12T13:00', '2027-01-12T14:00', { title: 'Dentist', at: { name: 'York', lat: 53.96, lon: -1.08 } })];
    expect(clashesIn([a, b], TODAY)).toMatchObject([{ how: 'journey' }]);
  });

  it('away on a day that has something in it; a weekly habit is only a maybe', () => {
    const away = t('trip:x', { title: 'Lake cabin', span: { from: '2027-01-10', to: '2027-01-14' }, dates: ['2027-01-10', '2027-01-14'], day: '2027-01-10', standing: 'away', who: ['alex'], at: { name: 'Keswick', lat: 54.6, lon: -3.13 } });
    const exam = at('calendar:exam', '2027-01-12T09:00', '2027-01-12T10:00', { title: 'Exam', at: { name: 'York', lat: 53.96, lon: -1.08 } });
    expect(clashesIn([away, exam], TODAY)).toMatchObject([{ how: 'away', odds: 'sure' }]);
    const weekly = ['05', '12', '19', '26'].map((d) => ({ ...exam, ref: `calendar:pe-${d}`, title: 'PE', day: `2027-01-${d}`, dates: [`2027-01-${d}`], hours: undefined }));
    expect(clashesIn([away, ...weekly], TODAY)).toMatchObject([{ how: 'away', odds: 'maybe' }]);
  });

  it('two places far apart on one day, with no time on one of them, is a clash the diary implies', () => {
    const a = at('calendar:concert', '2027-01-12T17:30', '2027-01-12T19:00', { title: 'School concert', at: { name: 'Leeds', lat: 53.8, lon: -1.55 } });
    const b = t('email:conf', { title: 'Your place at the summit', dates: ['2027-01-12'], fixed: true, standing: 'booked', who: ['alex'], at: { name: 'London', lat: 51.5, lon: -0.1 } });
    expect(clashesIn([a, b], TODAY)).toMatchObject([{ how: 'far', odds: 'likely' }]);
    const [g] = groupsIn([{ ...a, contexts: ['school'] }, { ...b, contexts: ['work'] }], linksIn([{ ...a, contexts: ['school'] }, { ...b, contexts: ['work'] }], TODAY));
    expect(g.ties).toContain('implied');
    expect(g.relevance).toBeGreaterThan(LONG_SHOT);
    expect(clashesIn([a, { ...b, at: { name: 'York', lat: 53.96, lon: -1.08 } }], TODAY)).toHaveLength(0);
  });

  it('the day a ticket runs out is not a day to be anywhere', () => {
    const away = t('trip:x', { title: 'Lake cabin', span: { from: '2027-01-10', to: '2027-01-14' }, standing: 'away', who: ['alex'] });
    const mail = (kind: string) => mailTrace({ id: 'm', source: 'gmail', refId: 'gmail:m', accountEmail: null, observedAt: '2026-12-01T09:00:00Z', kind: null, title: 'Your rail tickets', senderDomain: 'rail.example', category: 'travel', needsAction: false, actionBy: null, model: null, consideration: null, facts: { category: 'travel', summary: 'Two return tickets.', parties: [], amounts: [], dates: [{ label: 'x', date: '2027-01-12', kind }], asks: [], documents: [], action: null, change: null } } as unknown as Parameters<typeof mailTrace>[0])!;
    expect(clashesIn([away, { ...mail('event'), who: ['alex'] }], TODAY)).toHaveLength(1);
    expect(clashesIn([away, { ...mail('expiry'), who: ['alex'] }], TODAY)).toEqual([]);
  });

  it('an idea is not a booking', () => {
    const away = t('trip:x', { title: 'Lake cabin', span: { from: '2027-01-10', to: '2027-01-14' }, standing: 'away', who: ['alex'] });
    expect(clashesIn([away, t('email:fare', { title: 'Fare alert', dates: ['2027-01-12'], fixed: true, standing: 'idea', who: ['alex'] })], TODAY)).toEqual([]);
  });

  it('a whole day kept as midnight to midnight is one day', () => {
    const e = calendarTrace({ title: 'Day off', start: '2027-01-04T00:00:00.000Z', end: '2027-01-05T00:00:00.000Z' } as Parameters<typeof calendarTrace>[0])!;
    expect(e).toMatchObject({ day: '2027-01-04', dates: ['2027-01-04'] });
    expect(e.span).toBeUndefined();
    expect(e.hours).toBeUndefined();
  });
});

describe('arriving', () => {
  const trip = t('trip:x', { span: { from: '2027-01-10', to: '2027-01-14' }, contexts: ['travel'] });
  const there = { who: 'alex', name: 'Lakeside conference centre', days: ['2027-01-11'], lat: 54.6, lon: -3.1, contexts: ['work' as const, 'travel' as const] };

  it('where he turned up says what the trip is for', () => {
    expect(arrivedAt(trip, [there], 'alex')).toMatchObject({ at: { name: 'Lakeside conference centre' }, contexts: ['travel', 'work'], arrived: 'Alex got to Lakeside conference centre on 2027-01-11', text: expect.stringContaining('Alex got to') });
  });
  it('somebody else, or another week, does not', () => {
    expect(arrivedAt(trip, [{ ...there, who: 'sam' }], 'alex')).toBe(trip);
    expect(arrivedAt(trip, [{ ...there, days: ['2027-02-11'] }], 'alex')).toBe(trip);
  });
});

describe('the graph', () => {
  const node = (id: string, name: string) => ({ id, name, aliases: [] });
  const [a, b] = [t('email:a', { names: ['Acorn'] }), t('file:b', { names: ['Birch House'] })];
  const graph = { nodes: [node('1', 'Acorn'), node('2', 'Birch House')], edges: [{ from: '1', to: '2', type: 'covers', label: null }], degree: { 1: 2, 2: 2 } };
  it('ties two things it says are related, and not through something everything touches', () => {
    expect(graphTies([a, b], graph)).toHaveLength(1);
    const hub = { nodes: [...graph.nodes, node('3', 'Everything')], edges: [{ from: '1', to: '3', type: 'covers', label: null }, { from: '3', to: '2', type: 'covers', label: null }], degree: { 1: 2, 2: 2, 3: 400 } };
    expect(graphTies([a, b], hub)).toEqual([]);
  });
  it('being written in one ledger ties nothing, and nor does having been looked up', () => {
    const by = (kind: string, type = 'supplies') => ({ nodes: [...graph.nodes, { ...node('3', 'The middle'), kind }], edges: [{ from: '3', to: '1', type, label: null }, { from: '3', to: '2', type: 'supplies', label: null }], degree: { 1: 2, 2: 2, 3: 8 } });
    expect(graphTies([a, b], by('organisation'))).toHaveLength(1);
    expect(graphTies([a, b], by('system'))).toEqual([]);
    expect(graphTies([a, b], by('organisation', 'searched_for'))).toEqual([]);
    // Said outright, a system is a thing like any other.
    expect(graphTies([a, b], { ...graph, nodes: [{ ...node('1', 'Acorn'), kind: 'system' }, node('2', 'Birch House')] })).toHaveLength(1);
  });
});

describe('what he did with the last ones', () => {
  it('moves where a tie starts, and never shuts it out', () => {
    const bad = tally([...Array.from({ length: 60 }, () => ({ ties: ['money'], end: 'dismissed' as const })), ...Array.from({ length: 20 }, () => ({ ties: ['answer'], end: 'acted' as const }))]);
    expect(liftOf(bad.ties.money, bad.all)).toBe(0.5);
    expect(liftOf(bad.ties.answer, bad.all)).toBeGreaterThan(1.2);
    expect(liftOf(undefined, NO_TALLY.all)).toBe(1);
  });
  it('one answer moves it only a little', () => {
    const one = tally([{ ties: ['dates'], end: 'dismissed' }]);
    expect(liftOf(one.ties.dates, one.all)).toBeGreaterThan(0.85);
    expect(TIES.every((x) => START[x] > 0)).toBe(true);
  });
  it('a long shot keeps one seat in a look', () => {
    const g = (key: string, relevance: number) => ({ key, traces: [t(`email:${key}`, { dates: ['2026-12-28'], asks: true, fixed: true, amounts: [gbp(900, 'moves')] }), t(`file:${key}`)], strength: 9, why: ['x'], relevance });
    const picks = toJudge([g('a', 1), g('b', 1), g('c', 1), g('d', 1), g('e', 0.4)], readJoinedState(null), TODAY, { limit: 4, min: 30 });
    expect(picks.map((x) => x.key)).toEqual(['a', 'b', 'c', 'e']);
  });
  it('reads back what tied a stored one', () => {
    expect(readBasis([{ kind: 'think-basis', id: 'answer+money', note: 'home+shopping' }])).toEqual({ ties: ['answer', 'money'], contexts: ['home+shopping'] });
    expect(readBasis([])).toBeNull();
    expect(joinedRules).toBeTypeOf('function');
  });
});

describe('who wrote it to him', () => {
  const raw = (sentTo: string, kind = 'correspondence', category = 'personal') => ({ id: 'm', source: 'gmail', refId: 'gmail:m', accountEmail: 'x', observedAt: '2026-12-24T09:00:00Z', kind, title: 'Re: boarding', senderDomain: 'kennels.example', category, needsAction: false, actionBy: null, model: 'm', consideration: null, facts: { category, summary: 'Yes, we have room.', parties: [{ name: 'Pat Reed', role: 'owner' }], amounts: [], dates: [], asks: [], documents: [], action: null, change: null, sentTo } }) as unknown as Parameters<typeof mailTrace>[0];
  it('counts for what goes with it, says so on the card, and reaches past a bulk address', () => {
    const points = (sentTo: string) => promisePoints({ key: 'k', traces: [mailTrace(raw(sentTo))!, t('calendar:x')], strength: 5, why: [], relevance: 1 }, TODAY).you;
    expect([points('reply'), points('direct'), points('copied')]).toEqual([14, 8, 0]);
    expect(mailTrace(raw('reply'))!.text).toContain('An answer to something he wrote');
    expect(mailTrace(raw('none', 'bulk'))).toBeNull();
    expect(mailTrace(raw('reply', 'bulk'))).not.toBeNull();
  });
});
