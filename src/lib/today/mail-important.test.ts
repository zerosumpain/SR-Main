import { describe, expect, it } from 'vitest';
import { pickImportant, type ImportantInput } from './mail-important';

const NOW = new Date('2026-12-24T12:00:00Z');
const mail = (over: Partial<ImportantInput> & { what?: string; by?: string | null }): ImportantInput => ({
  id: 'm', title: 'Hello', at: '2026-12-23T09:00:00Z', kind: 'notification', category: 'bill', senderDomain: 'example.com',
  facts: { action: over.what === undefined ? { what: 'Pay the bill', by: over.by ?? null } : { what: over.what, by: over.by ?? null } },
  ...over,
});
const ids = (rows: ImportantInput[]) => pickImportant(rows, NOW).map((r) => r.id);

describe('important emails', () => {
  it('keeps bills, school and anything about to stop', () => {
    expect(ids([
      mail({ id: 'bill', by: '2027-01-04', senderDomain: 'a.com' }),
      mail({ id: 'school', category: 'school', what: 'Reply about the trip', senderDomain: 'b.com' }),
      mail({ id: 'off', category: 'other', title: 'Your access is turned off', what: 'Add credit', senderDomain: 'c.com' }),
    ])).toEqual(['bill', 'school', 'off']);
  });

  it('leaves out invitations, surveys, codes, adverts, and what waits on them', () => {
    expect(ids([
      mail({ category: 'personal', kind: 'correspondence', title: 'I want to connect', what: 'Accept or decline' }),
      mail({ category: 'work', what: 'Complete the five-minute poll', by: '2026-12-30' }),
      mail({ category: 'security', what: 'Enter the verification code' }),
      mail({ category: 'offer', by: '2026-12-30' }),
      mail({ facts: { action: { what: 'Wait for the parcel', by: '2026-12-30' }, asks: [{ waitingOn: 'them', what: 'Send it' }] } }),
      mail({ category: 'other', what: 'Look at the page' }),
    ])).toEqual([]);
  });

  it('lets go: ticked off, long past its date, or old with no date', () => {
    expect(ids([
      mail({ facts: { action: { what: 'Pay', by: '2026-12-30' }, doneAt: '2026-12-24' } }),
      mail({ by: '2026-12-10' }),
      mail({ at: '2026-12-01T09:00:00Z' }),
      mail({ category: 'security', at: '2026-12-19T09:00:00Z', what: 'Check the sign-in' }),
    ])).toEqual([]);
    expect(pickImportant([mail({ by: '2026-12-22' })], NOW)[0]).toMatchObject({ days: -2 });
  });

  it('small things are let go once missed or when far off, and one ask is shown once', () => {
    expect(ids([
      mail({ id: 'late', category: 'subscription', what: 'Download the data', by: '2026-12-22', senderDomain: 'a.com' }),
      mail({ id: 'far', category: 'work', what: 'Rebuild with the new kit', by: '2027-04-01', senderDomain: 'b.com' }),
      mail({ id: 'trip', category: 'school', what: 'Check the health card', by: '2027-02-14', senderDomain: 'c.com' }),
      mail({ category: 'work', kind: 'correspondence', title: 'Run failed: Release', what: 'Look at the job' }),
      mail({ category: 'security', what: 'Use the reset link within three hours' }),
      mail({ id: 'one', title: 'Notice', category: 'renewal', what: 'Decide whether to upgrade the workspace to keep content', by: '2027-01-12', senderDomain: 'd.com', at: '2026-12-23T09:00:00Z' }),
      mail({ id: 'again', title: 'Reminder', category: 'renewal', what: 'Decide whether to upgrade the workspace before the date', by: '2027-01-11', senderDomain: 'd.com', at: '2026-12-20T09:00:00Z' }),
    ])).toEqual(['one', 'trip']);
  });

  it('shows the latest of a run once, soonest first', () => {
    expect(ids([
      mail({ id: 'old', title: 'Statement 11', at: '2026-12-20T09:00:00Z', by: '2027-01-14' }),
      mail({ id: 'new', title: 'Statement 12', at: '2026-12-22T09:00:00Z', by: '2027-01-14' }),
      mail({ id: 'soon', senderDomain: 'b.com', what: 'Send the form', by: '2026-12-27' }),
    ])).toEqual(['soon', 'new']);
  });

  it('shows an answer to something he wrote, until he writes back or ticks it off', () => {
    const answer = (facts: Partial<ImportantInput['facts']>) => mail({ id: 'answer', title: 'Re: Dog boarding', category: 'personal', kind: 'correspondence', facts: { parties: [{ name: 'Pat Reed', role: 'kennels' }], action: null, sentTo: 'reply', ...facts } });
    expect(pickImportant([answer({})], NOW)[0]).toMatchObject({ what: 'Read what Pat Reed wrote back', why: 'it answers something you wrote' });
    expect(pickImportant([answer({ action: { what: 'Pick a date', by: null } })], NOW)[0].what).toBe('Pick a date');
    expect(ids([answer({ asks: [{ waitingOn: 'them', what: 'Confirm' }] })])).toEqual(['answer']);
    for (const gone of [{ sentTo: 'answered' }, { sentTo: 'none' }, { doneAt: '2026-12-24T09:00:00Z' }] as const) expect(ids([answer(gone)])).toEqual([]);
    expect(ids([{ ...answer({}), at: '2026-12-01T09:00:00Z' }])).toEqual([]);
  });
});

