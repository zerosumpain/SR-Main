// What the model is actually sent. Every card code put on the table was once
// stored, citable and never shown: a mail backlog of thousands "considered" by a
// model that had been given none of it. So this reads the messages themselves.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ sent: [] as Array<{ role: string; content: string }>, reply: '{"notes":[]}', stored: [] as Array<{ title: string; evidence: unknown[] }> }));

vi.mock('$lib/db', () => {
  /** Every query answers with nothing. */
  const nothing = (): unknown => new Proxy(() => {}, { get: (_t, k) => (k === 'then' ? (ok: (v: unknown[]) => void) => ok([]) : k === 'rows' ? [] : nothing()), apply: () => nothing() });
  return { db: nothing() };
});
vi.mock('$lib/llm/client', () => ({ getLLMClient: vi.fn(async () => ({ client: {}, model: 'm' })) }));
vi.mock('$lib/llm/tool-loop', () => ({
  runToolLoop: vi.fn(async (o: { messages: typeof h.sent }) => {
    h.sent = [...o.messages];
    return { reply: h.reply, rounds: 1, usage: { prompt: 1, completion: 1 } };
  }),
}));
vi.mock('$lib/server/notify', () => ({ notifyOwner: vi.fn() }));
vi.mock('$lib/jkai/identity-client', () => ({ getJkaiIdentity: vi.fn(async () => ({ text: '' })) }));
vi.mock('../model', () => ({ resolveDaydreamModel: vi.fn(async () => ({ provider: 'codex', modelId: 'm' })) }));
vi.mock('./profile', () => ({ buildProfileLines: vi.fn(async () => []) }));
vi.mock('./situation.server', () => ({ situationCard: vi.fn(async () => 'He is at home.') }));
vi.mock('$lib/owner-data/household.server', () => ({ movementCard: vi.fn(async () => []) }));
vi.mock('$lib/tools/llm-tools', () => ({ getToolDefinitionsByName: vi.fn(async () => []) }));
vi.mock('../thought-store', () => ({
  persistCandidates: vi.fn(async (c: Array<{ title: string; evidence: unknown[] }>) => {
    h.stored = c;
    return { created: c.length, merged: 0, updated: 0, suppressed: 0, createdKeys: [] };
  }),
}));

import { groupsIn, linksIn } from '../joined/join';
import { joinedRules } from '../joined/judge';
import { fileTrace, tripTrace } from '../joined/traces';
import { visitRules } from '../here/visit';
import { runThink } from './run';

const now = new Date('2026-12-25T12:00:00Z');
const today = '2026-12-25';
const traces = [
  tripTrace({ id: 't1', title: 'Lisbon', destination: 'Lisbon, Portugal', startDate: '2027-02-10', endDate: '2027-02-14', status: 'planned' }),
  fileTrace({ fileId: 'f1', name: 'Lisbon hotel.pdf', docType: 'booking', summary: 'Hotel in Lisbon. Free to cancel until 3 February.', dates: [{ label: 'Check in', date: '2027-02-10' }], amounts: [{ label: 'Total', value: 412, currency: 'GBP' }], keyFacts: [{ label: 'Location', value: 'Lisbon' }], action: null, at: '2026-12-20T09:00:00Z' }),
];
const joined = () => joinedRules(groupsIn(traces, linksIn(traces, today)), {} as never, today);
const user = () => h.sent.find((m) => m.role === 'user')!.content;

beforeEach(() => {
  h.sent = [];
  h.stored = [];
  h.reply = '{"notes":[]}';
});

describe('the cards on the table', () => {
  it('shows a joined cycle everything it is asked about, with the ids to cite', async () => {
    const out = await runThink({ now, joined: joined() });
    expect(out.error).toBeNull();
    expect(user()).toMatch(/\[C1\] situation/);
    expect(user()).toContain('Free to cancel until 3 February');
    expect(user()).toContain('Trip (planned): Lisbon');
    expect(user().match(/\[C\d+\] joined_item/g)).toHaveLength(2);
  });

  it('shows a backlog cycle its items', async () => {
    await runThink({ now, drain: { items: [{ id: 'a', text: 'The boiler warranty ends on 2 January.', critical: false }] } });
    expect(user()).toContain('The boiler warranty ends on 2 January.');
  });

  it('says which of them are from the back catalogue, and what to look for there', async () => {
    const items = ['a', 'b'].map((id) => ({ id, text: `Item ${id}`, critical: false }));
    const said = async (older?: number) => {
      h.sent = [];
      await runThink({ now, drain: { items, older } });
      return JSON.stringify(h.sent);
    };
    expect(await said(1)).toContain('1 of them is from the back catalogue');
    expect(await said(2)).toContain('All of them are from the back catalogue');
    expect(await said()).not.toContain('back catalogue');
  });

  it('keeps its reason for each it passed over, and what it read', async () => {
    h.reply = JSON.stringify({ notes: [], passed: [{ card: 'C2', why: 'Paid on 3 December, and nothing more is due.' }, { card: 'C99', why: 'Not a card it was given' }, { card: 'C1', why: 'Not an item' }] });
    const out = await runThink({ now, drain: { items: [{ id: 'a', text: 'A bill', critical: false }] } });
    expect(out.passed).toEqual({ a: 'Paid on 3 December, and nothing more is due.' });
    expect(out.steps).toEqual([]);
    expect(JSON.stringify(h.sent)).toContain('one for every item card you did not write about');
  });

  it('keeps a join that is worth it, resting on the things themselves', async () => {
    h.reply = JSON.stringify({ notes: [{ outcome: 'efficiency', title: 'Your Lisbon hotel can still be cancelled', body: 'The hotel for Lisbon is £412 and free to cancel until 3 February.', cites: ['C2', 'C3'], action: 'Decide before 3 February', worth: { stake: 'money', score: 5, why: 'After 3 February the £412 is gone.' } }] });
    const out = await runThink({ now, joined: joined() });
    expect(out.rejected).toEqual([]);
    expect(out.joined?.said).toHaveLength(1);
    expect(h.stored[0].evidence).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'think-joined', id: 'trip:t1' }), expect.objectContaining({ kind: 'think-joined', id: 'file:f1' })]));
  });

  it('leaves out one he would shrug at, and writes down why', async () => {
    h.reply = JSON.stringify({ notes: [{ outcome: 'efficiency', title: 'You have a hotel in Lisbon', body: 'The hotel is in Lisbon and so is the trip.', cites: ['C2', 'C3'], action: 'Nothing to do', worth: { stake: 'plans', score: 1, why: 'You booked it yourself.' } }] });
    const out = await runThink({ now, joined: joined() });
    expect(h.stored).toEqual([]);
    expect(out.joined).toMatchObject({ said: [], left: [{ why: 'You booked it yourself.' }] });
  });

  it('keeps a note about where he is only when it rests on something he holds', async () => {
    const visit = { id: 'p1', name: 'Grandparents', kind: 'home', people: true, arriving: null, since: '14:05', days: [] };
    const said = (cites: string[]) => JSON.stringify({ notes: [{ outcome: 'suggest', title: 'Settle Lisbon while you are together', body: 'The Lisbon trip starts on 10 February and nobody has said who is coming.', cites, action: 'Ask them if they want to come to Lisbon', worth: { stake: 'plans', score: 4, why: 'They can say yes or no while you are all in one room.' } }] });
    const go = () => runThink({ now, joined: visitRules(visit, [traces[0]], {}, { mayRing: true }) });
    h.reply = said(['C2', 'C3']);
    const out = await go();
    expect(user()).toContain('John is at Grandparents, since 14:05');
    expect(out.focus).toBe('what is useful where he is: 1 thing');
    expect(out.joined?.said).toEqual(['place:p1']);
    expect(h.stored[0].evidence).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'place:p1' }), expect.objectContaining({ id: 'trip:t1' })]));
    h.reply = said(['C1', 'C2']);
    expect((await go()).rejected.join()).toContain('rests on nothing but his being there');
  });
});
