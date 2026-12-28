import { describe, expect, it } from 'vitest';
import { forTheWall } from '$lib/daydream/mail-words';
import { comingUp, shortWords, termsChanged, type DatedMail } from './mail-dates';

const now = new Date('2026-03-02T09:00:00Z');
const mail = (id: string, over: Partial<DatedMail> & { dates?: [string, string, string][] } = {}): DatedMail => ({
  id, title: 'A letter', at: '2026-03-01T09:00:00Z', kind: 'notification', category: 'bill', senderDomain: `${id}.test`, url: `https://mail.test/${id}`, ...over,
  facts: { parties: [], amounts: [], dates: (over.dates ?? []).map(([date, kind, label]) => ({ date, kind, label })) as never, ...over.facts },
});
const entry = (title: string, start: string) => ({ title, start, end: null, location: null });

describe('what is coming up', () => {
  it('keeps dates with something at stake, soonest first, and says who from', () => {
    const got = comingUp([
      mail('power', { dates: [['2026-03-20', 'due', 'Payment due (within 10 days)']], facts: { parties: [{ name: 'Bright Power', role: 'supplier' }], amounts: [{ label: 'total', minor: 4200, currency: 'GBP' }] } }),
      mail('dentist', { category: 'appointment', dates: [['2026-03-05', 'event', 'Check-up']] }),
      mail('past', { dates: [['2026-03-01', 'due', 'Payment due']] }),
      mail('far', { dates: [['2026-09-01', 'due', 'Payment due']] }),
    ], [], now);
    expect(got.map((c) => [c.day, c.what, c.from, c.amount?.minor ?? null])).toEqual([['2026-03-05', 'Check-up', 'dentist.test', null], ['2026-03-20', 'Payment due', 'Bright Power', 4200]]);
  });

  it('leaves out builds, watched flights, adverts, parcels that came and what he has done', () => {
    expect(comingUp([
      mail('ci', { category: 'work', dates: [['2026-03-03', 'event', 'Run finished']] }),
      mail('fly', { category: 'travel', title: 'Your tracked flight to Rome is now £40', dates: [['2026-03-09', 'event', 'Return']] }),
      mail('shop', { kind: 'bulk', dates: [['2026-03-09', 'expiry', 'Sale ends']] }),
      mail('box', { category: 'delivery', dates: [['2026-03-02', 'delivery', 'Delivered']] }),
      mail('bank', { dates: [['2026-03-09', 'event', 'Statement made']] }),
      mail('ticked', { dates: [['2026-03-09', 'due', 'Payment due']], facts: { doneAt: 'x', dates: [{ date: '2026-03-09', kind: 'due', label: 'Payment due' }] } }),
      mail('shown', { dates: [['2026-03-09', 'due', 'Payment due']] }),
    ], [], now, { skip: new Set(['shown']) })).toEqual([]);
  });

  it('uses the title for a label that says nothing, and no amount when there are several', () => {
    const two = [{ label: 'fee', minor: 500, currency: 'GBP' }, { label: 'total', minor: 9000, currency: 'GBP' }];
    expect(comingUp([
      mail('craft', { title: 'Your pottery class', category: 'appointment', dates: [['2026-03-06', 'event', 'Workshop date and time']] }),
      mail('licence', { category: 'renewal', dates: [['2026-03-07', 'expiry', 'Licence expires']], facts: { amounts: two, dates: [{ date: '2026-03-07', kind: 'expiry', label: 'Licence expires' }] } }),
    ], [], now).map((c) => [c.what, c.amount])).toEqual([['Your pottery class', null], ['Licence expires', null]]);
  });

  it('takes the latest email about a day, and the calendar over both', () => {
    const cabin = (id: string, at: string, label: string) => mail(id, { at, senderDomain: 'cabins.test', category: 'travel', title: 'Pinewood Cabins', dates: [['2026-03-28', 'event', label]] });
    const two = [cabin('a', '2026-01-01T00:00:00Z', 'Arrive'), cabin('b', '2026-02-01T00:00:00Z', 'Check-in')];
    expect(comingUp(two, [], now).map((c) => c.what)).toEqual(['Check-in']);
    const weekly = Array.from({ length: 20 }, (_, i) => entry('Swimming', new Date(Date.UTC(2025, 11, 1 + i * 7)).toISOString()));
    expect(comingUp(two, [entry('Pinewood', '2026-03-28T00:00:00.000Z'), ...weekly], now).map((c) => [c.what, c.mailId])).toEqual([['Pinewood', null]]);
  });
});

it('lists terms that moved once, newest first, without sales', () => {
  const change = (id: string, at: string, over: Partial<DatedMail> = {}) => mail(id, { at, category: 'subscription', senderDomain: 'tv.test', ...over, facts: { change: { what: 'Monthly price', from: 'not stated', to: '£12' } } });
  expect(termsChanged([change('old', '2026-01-01T00:00:00Z'), change('new', '2026-02-01T00:00:00Z'), change('sale', '2026-02-02T00:00:00Z', { kind: 'bulk' })])).toMatchObject([{ id: 'new', was: null, now: '£12' }]);
});

it('keeps cards, school, sign-ins and health off the front page', () => {
  expect([['bill', 'Payment due, Bright Power'], ['statement', 'Payment due'], ['school', 'Parents evening'], ['delivery', 'Your prescription'], ['bill', 'Credit card payment']].map(([category, words]) => forTheWall({ category, words }))).toEqual([true, false, false, false, false]);
  expect(shortWords('next payment (est.)')).toBe('Next payment');
});
