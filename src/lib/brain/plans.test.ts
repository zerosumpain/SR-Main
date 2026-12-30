// What a plan may hold, what may start without him, and how it reads on the one list.
import { describe, expect, it } from 'vitest';
import type { ToolDefinition } from '$lib/tools/registry-internal';
import { asksFaceId, proposalItem } from '$lib/today/waiting';
import { checkPlan, limitsWithin, mayStart, outsideLimits, specHash, type OfferStep, type Prepared } from './plans';
import { EVERYTHING, NOTHING } from './reads';
import type { PlanView, Standing } from './types';

const tool = (name: string, effect: 'read' | 'mutate' | 'destructive', properties: Record<string, unknown>, required: string[] = []): ToolDefinition => ({
  name, effect, confirm: effect === 'destructive' ? 'always' : 'never', description: name, category: 'Test', toolset: 'core',
  parameters: { type: 'object', properties, required },
  handler: async () => ({ success: true }),
});
const S = { type: 'string' };
const TOOLS = [
  tool('apple_calendar_list', 'read', {}),
  tool('apple_calendar_create', 'mutate', { calendar: S, title: S, start: S }, ['title', 'start']),
  tool('whatsapp_send', 'destructive', { to: S, message: S }, ['to', 'message']),
  tool('publish_page', 'destructive', { slug: S, content: S }, ['slug', 'content']),
  tool('ha_call_service', 'destructive', { domain: S, service: S, entity_id: S }, ['domain', 'service']),
  tool('request_credential', 'mutate', { name: S }),
  tool('api_send', 'destructive', { url: S }),
  tool('wishlist_add', 'mutate', { ask: S }, ['ask']),
  tool('file_delete', 'destructive', { id: S, name: S }, ['id', 'name']),
];
const find = (name: string) => TOOLS.find((t) => t.name === name);

const check = (...steps: OfferStep[]) => checkPlan({ origin: {}, title: 'Practise the piano this week', why: 'You said you wanted to.', steps }, find);
const refusal = (step: OfferStep): string => {
  const out = check(step);
  return out.ok ? '' : out.error;
};
const prepared = (...steps: OfferStep[]): Prepared[] => {
  const out = check(...steps);
  if (!out.ok) throw new Error(out.error);
  return out.steps;
};

const DIARY = { calendar: 'Practice', title: 'Piano', start: '2027-01-04T18:00:00Z' };
const create: OfferStep = { kind: 'act', title: 'Put it in the diary', tool: 'apple_calendar_create', args: DIARY };
const send: OfferStep = { kind: 'act', title: 'Tell the teacher', tool: 'whatsapp_send', args: { to: 'teacher', message: 'Monday at six?' } };
const publish: OfferStep = { kind: 'act', title: 'Publish the page', tool: 'publish_page', args: { slug: 'piano', content: '<p>Scales</p>' } };
const read: OfferStep = { kind: 'read', title: 'Look at the week', tool: 'apple_calendar_list', args: {} };

describe('what a plan may hold', () => {
  it('refuses what could not be run, checked or undone, in words jkai can act on', () => {
    expect(refusal({ kind: 'act', title: 'x', tool: 'piano_tune', args: {} })).toContain('no tool called piano_tune');
    expect(refusal({ ...create, args: { title: 'Piano' } })).toContain('would not take those arguments');
    expect(refusal({ kind: 'act', title: 'x', tool: 'request_credential', args: { name: 'x' } })).toContain('can never be part of a plan');
    expect(refusal({ kind: 'act', title: 'Unlock', tool: 'ha_call_service', args: { domain: 'lock', service: 'unlock', entity_id: 'lock.door' } })).toContain('never be part of a plan');
    expect(refusal({ kind: 'act', title: 'x', tool: 'api_send', args: { url: 'x' } })).toContain('no way to check');
    expect(refusal({ kind: 'read', title: 'x', tool: 'wishlist_add', args: { ask: 'x' } })).toContain('act step');
    expect(refusal({ kind: 'act', title: 'x', tool: 'apple_calendar_create' })).toContain('exact arguments');
  });

  it('holds a bounded step to named, harmless, undoable arguments', () => {
    const bounded = (tool: string, limits: OfferStep['limits']) => refusal({ kind: 'act', title: 'x', tool, limits });
    expect(bounded('apple_calendar_create', { title: { starts: 'Piano' } })).toContain('start is missing');
    for (const rule of [{}, { is: 'Monday', any: true }, { in: 'Monday' }, { max: '5' }, { min: 3, any: true }, { is: { day: 1 } }]) {
      expect(bounded('apple_calendar_create', { title: { starts: 'Piano' }, start: rule as never }), JSON.stringify(rule)).toContain('not one that can be read');
    }
    expect(bounded('ha_call_service', { domain: { is: 'lock' }, service: { is: 'lock' }, entity_id: { is: 'lock.shed' } })).toContain('cannot be taken back');
    expect(bounded('ha_call_service', { domain: { is: 'light' }, service: { is: 'turn_on' }, entity_id: { is: 'light.piano' } })).toBe('');
    expect(bounded('whatsapp_send', { to: { is: 'teacher' }, message: { any: true } })).toContain('cannot run inside limits');
    expect(bounded('ha_call_service', { domain: { in: ['light', 'lock'] }, service: { in: ['turn_on', 'unlock'] } })).toContain('never be part of a plan');
    expect(bounded('apple_calendar_create', { calendar: { is: 'Practice' }, title: { starts: 'Piano' }, start: { any: true } })).toBe('');
  });

  it('checks every argument against the limits, and a missing one counts', () => {
    const limits = { calendar: { is: 'Practice' }, title: { starts: 'Piano' } };
    expect(outsideLimits({ calendar: 'Practice', title: 'Piano scales' }, limits)).toBeNull();
    expect(outsideLimits({ calendar: 'Work', title: 'Piano' }, limits)).toContain('calendar');
    expect(outsideLimits({ calendar: 'Practice', title: 'Piano', start: 'x' }, limits)).toContain('not one of');
    expect(outsideLimits({ title: 'Piano' }, limits)).toContain('calendar is missing');
    expect(limitsWithin(limits, { calendar: { in: ['Practice', 'Music'] }, title: { starts: 'Pia' } })).toBe(true);
    expect(limitsWithin({ ...limits, title: { any: true } }, limits)).toBe(false);
    expect(limitsWithin({ calendar: { is: 'Practice' } }, limits)).toBe(false);
  });

  it('changes its hash when anything that is read or run changes', () => {
    const spec = { title: 't', why: 'w', ambitionId: null, origin: {}, checked: [], touches: [], named: [], steps: prepared(create) };
    const changed = { ...spec, steps: prepared({ ...create, args: { ...DIARY, start: '2027-01-05T18:00:00Z' } }) };
    expect(specHash(spec)).toBe(specHash({ ...spec }));
    expect(specHash(changed)).not.toBe(specHash(spec));
  });
});

describe('what may start without him', () => {
  const standing: Standing = { id: 's1', label: 'Practice in the diary', tool: 'apple_calendar_create', limits: { calendar: { is: 'Practice' }, title: { starts: 'Piano' }, start: { any: true } }, on: true, perDay: 1 };
  const rules = (steps: Prepared[], o: Partial<Parameters<typeof mayStart>[1]> = {}) => ({ asked: true, origin: { thread: 't' }, read: NOTHING, steps, may: [standing], ...o });

  it('never starts a message from a standing yes or from the chat', () => {
    expect(mayStart('standing', rules(prepared(send)))).toBe(false);
    expect(mayStart('chat', rules(prepared(send)))).toBe(false);
  });

  it('starts by a standing yes only inside it, and inside the day’s number', () => {
    expect(mayStart('standing', rules(prepared(read, create)))).toBe(true);
    expect(mayStart('standing', rules(prepared(create), { today: new Map([['s1', 1]]) }))).toBe(false);
    expect(mayStart('standing', rules(prepared(create, create)))).toBe(false);
    expect(mayStart('standing', rules(prepared(create), { may: [{ ...standing, on: false }] }))).toBe(false);
    expect(mayStart('standing', rules(prepared(create), { may: [{ ...standing, undone: 2 }] }))).toBe(false);
    expect(mayStart('standing', rules(prepared({ ...create, args: { ...DIARY, calendar: 'Work' } })))).toBe(false);
  });

  it('publishes without asking only when he asked in the chat and nothing was read', () => {
    expect(mayStart('chat', rules(prepared(publish)))).toBe(true);
    expect(mayStart('chat', rules(prepared(publish), { read: EVERYTHING }))).toBe(false);
    expect(mayStart('chat', rules(prepared(read, publish)))).toBe(false);
    expect(mayStart('chat', rules(prepared(publish), { asked: false }))).toBe(false);
    expect(mayStart('standing', rules(prepared(publish)))).toBe(false);
  });
});

describe('a plan on the one list', () => {
  const step = (over: Partial<PlanView['steps'][number]>): PlanView['steps'][number] => ({
    id: 's', seq: 1, kind: 'act', title: 'Tell the teacher', detail: null, state: 'todo', serious: null, exact: [], proof: null, runAfter: null, endedAt: null, undo: null, ...over,
  });
  const plan = (over: Partial<PlanView>): PlanView => ({
    id: 'p', ambitionId: null, title: 'Book a piano lesson', why: 'You asked for one.', state: 'offered', steps: [step({})], checked: [], touches: [],
    version: '1.abc', faceId: false, asks: null, offeredAt: '2027-01-01T09:00:00Z', thread: null, note: null, ...over,
  });

  it('is signed for when a step messages somebody, and the two rules agree', () => {
    const item = proposalItem(plan({ faceId: true, steps: [step({ serious: 'message', exact: [{ label: 'Message', value: 'Monday at six?' }] })] }));
    expect(item).toMatchObject({ id: 'prop:p', kind: 'proposal', part: 'later', version: '1.abc' });
    expect(item.answers.map((a) => [a.op, a.tone ?? null])).toEqual([['sign', 'yes'], ['notnow', 'no'], ['ask', null]]);
    for (const a of item.answers) expect(asksFaceId(item.id, a.op)).toBe(!!a.faceId);
    expect(item.rows).toContainEqual({ label: 'Tell the teacher', value: 'Message: Monday at six?' });
  });

  it('shows what every step will really be called with, serious or not', () => {
    const rows = proposalItem(plan({ steps: [step({ title: 'Put practice in the diary', exact: [{ label: 'Title', value: 'Something else' }] }), step({ id: 'r', kind: 'read', title: 'Look it up', exact: [{ label: 'Query', value: 'piano stools' }] })] })).rows;
    expect(rows).toContainEqual({ label: 'Put practice in the diary', value: 'Title: Something else' });
    expect(rows).toContainEqual({ label: 'Look it up', value: 'Query: piano stools' });
  });

  it('says what it stopped for, and keeps his money off the front page', () => {
    const waiting = proposalItem(plan({ state: 'waiting', asks: { step: 's', text: 'Which evening suits you?', kind: 'words' } }));
    expect(waiting).toMatchObject({ part: 'now', detail: 'Which evening suits you?' });
    expect(waiting.answers.map((a) => a.op)).toEqual(['answer', 'stop']);
    expect(proposalItem(plan({ state: 'failed', steps: [step({ state: 'unsure', proof: 'It may have happened.' })] }))).toMatchObject({ part: 'stopped', detail: 'It may have happened.' });
    expect(proposalItem(plan({})).quiet).toBeUndefined();
    expect(proposalItem(plan({ title: 'Cancel a payment to the piano shop' })).quiet).toBe(true);
    expect(proposalItem(plan({ state: 'waiting', asks: { step: 's', text: 'Which dentist is it?', kind: 'words' } })).quiet).toBe(true);
    expect(proposalItem(plan({}), { runsOut: '2027-01-02T09:00:00Z', now: new Date('2027-01-01T09:00:00Z') })).toMatchObject({ part: 'due', due: '2027-01-02' });
  });
});
