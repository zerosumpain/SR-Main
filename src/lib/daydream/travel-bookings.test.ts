// Travel mail by booking. Every case that is in doubt must leave the message in
// view. All references, places and senders here are made up.
import { describe, expect, it } from 'vitest';
import { readFacts, type BacklogItem } from './mail-room';
import { actionable, bookingRef, returnDate, routineIds, travelMail, travelType } from './travel-bookings';

let n = 0;
const msg = (summary: string, facts: Record<string, unknown> = {}, over: Partial<BacklogItem> = {}): BacklogItem => ({
  id: `m${++n}`,
  source: 'gmail',
  refId: `gmail:t${n}`,
  accountEmail: 'owner@example.com',
  observedAt: '2026-06-01T09:00:00.000Z',
  kind: 'notification',
  title: null,
  senderDomain: 'air.example',
  category: 'travel',
  needsAction: false,
  actionBy: null,
  model: 'some-model',
  consideration: null,
  facts: readFacts({ summary, category: 'travel', ...facts }),
  ...over,
});
const back = (date: string, label = 'Return flight') => ({ dates: [{ label, date, kind: 'event' }] });
const at = (day: string): Partial<BacklogItem> => ({ observedAt: `${day}T09:00:00.000Z` });

const RETURN_DAY = '2026-06-20';
const AFTER = '2026-06-25';
const confirmation = msg('Booking AB12CD3 is confirmed.', back(RETURN_DAY));
const feedback = msg('Asks for feedback on the flight home, booking AB12CD3.', {}, at('2026-06-22'));

describe('bookingRef', () => {
  it.each([
    ['Booking AB12CD3 is confirmed', 'AB12CD3'],
    ['Your booking reference: AB12CD3', 'AB12CD3'],
    ['YOUR BOOKING CONFIRMATION AB12CD3', 'AB12CD3'],
    ['Reservation number is 1234567890.', '1234567890'],
    ['Itinerary (AB12CD3)', 'AB12CD3'],
    ['The booking reference is QWXYZT', 'QWXYZT'],
    ['Booking confirmed for 2 people', null],
    ['BOOKING REFERENCE NOTICE', null],
    ['Booking XY1234 to the coast', null],
    ['Booking AB12C-77', null],
    ['Case reference AB12CD3', null],
    ['Asks for feedback on booking AB12CD3 and ZZ99YY8', null],
    ['Booking AB12CD3, ZZ99YY8', null],
    ['Booking AB12CD3 / ZZ99YY8', null],
    ['Booking AB12CD3 (and ZZ99YY8)', null],
    ['Booking AB12CD3 & XY1234', null],
    ['Booking references: see booking reference QWXYZT and PLMOKN', null],
    ['Booking AB12CD3 and AB12CD3', 'AB12CD3'],
    ['Booking reference AB12CD3, XY1234 to LONDON', 'AB12CD3'],
    ['Booking AB12CD3 and two bags', 'AB12CD3'],
  ])('%s', (text, ref) => {
    expect(bookingRef(msg(text))).toBe(ref);
  });

  it('reads the subject line too, and gives up when two references are stated', () => {
    expect(bookingRef(msg('Flight details.', {}, { title: 'Booking AB12CD3' }))).toBe('AB12CD3');
    expect(bookingRef(msg('Booking AB12CD3.', {}, { title: 'Booking ZZ99YY8' }))).toBeNull();
  });
});

describe('travelType', () => {
  it('knows a change and a refund, even inside a request for feedback', () => {
    expect(travelType(msg('The return flight was rescheduled.'))).toBe('change');
    expect(travelType(msg('New departure time.', { change: { what: 'Departure', from: '10:00', to: '11:00' } }))).toBe('change');
    expect(travelType(msg('A refund is on its way; asks for feedback.'))).toBe('refund');
    expect(travelType(msg('Asks for feedback.', {}, { title: 'Your refund' }))).toBe('refund');
  });

  it.each([
    'Booking AB12CD3 is confirmed; tickets can be changed for a fee',
    'Hotel booking confirmed, full refund if cancelled before 5 June',
    'Tickets cannot be changed or refunded.',
    'The stay can be cancelled until 5 June for a full refund.',
    'Cancel by 5 June for a full refund.',
    'Booking confirmed. If your flight is cancelled, you get a refund.',
    'Booking confirmed; changes to the booking are allowed until 5 June.',
    'Booking confirmed with a full refund up to 24 hours before arrival.',
    'Booking confirmed. See the refund policy.',
    'Booking confirmed; the deposit will not be refunded.',
    'Booking confirmed; if cancelled before 5 June a full refund is given.',
    'Booking confirmed; cancellations before 5 June are refunded in full.',
    'Booking confirmed. Cancelled bookings are not refunded.',
    'Fares to Southbay have changed.',
  ])('does not take terms for an event: %s', (text) => {
    expect(travelType(msg(text))).toBeNull();
  });

  it.each([
    ['A refund has been issued for the cancelled flight', 'refund'],
    ['Tickets can be changed for a fee. A refund was issued.', 'refund'],
    ['The refund will be paid within 7 days.', 'refund'],
    ['The flight was cancelled and he is eligible for a refund.', 'refund'],
    ['The flight was rescheduled; the new one can be changed for free.', 'change'],
    ['He can be refunded because the flight was cancelled.', 'change'],
    ['Changes to your flight are listed.', 'change'],
    ['If your flight has been changed, accept the new time.', 'change'],
    ['Asks him to accept the refund before 5 June.', 'refund'],
    ['The flight may be delayed or cancelled by a strike.', 'change'],
  ])('still sees the event: %s', (text, type) => {
    expect(travelType(msg(text))).toBe(type);
  });

  it('knows a plain request for feedback', () => {
    expect(travelType(feedback)).toBe('feedback');
    expect(travelType(msg('Asks him to rate the flight.', { action: { what: 'Complete the survey', by: null } }, { needsAction: true }))).toBe('feedback');
  });

  it('is not sure when there is anything else in it', () => {
    expect(travelType(msg('Booking confirmed.'))).toBeNull();
    expect(travelType(msg('Non-refundable fare with free cancellation.'))).toBeNull();
    expect(travelType(msg('Asks for feedback.', { action: { what: 'Collect the coat left on board', by: null } }))).toBeNull();
    expect(travelType(msg('Asks for feedback and to pay the balance.'))).toBeNull();
    expect(travelType(msg('Asks for feedback.', { amounts: [{ label: 'Due', minor: 1000, currency: 'GBP' }] }))).toBeNull();
    expect(travelType(msg('Asks for feedback.', { asks: [{ waitingOn: 'them', what: 'Reply to him' }] }))).toBeNull();
    expect(travelType(msg('Asks for feedback.', {}, { needsAction: true }))).toBeNull();
  });

  it('never takes the subject line at its word that it is only feedback', () => {
    expect(travelType(msg('A note about the trip.', {}, { title: 'We want your feedback' }))).toBeNull();
  });
});

describe('returnDate', () => {
  it('takes a labelled return, or the leg back', () => {
    expect(returnDate([confirmation])).toEqual({ date: RETURN_DAY, unclear: false });
    const legs = [
      { label: 'Flight Northport to Southbay', date: '2026-06-10', kind: 'event' },
      { label: 'Flight Southbay to Northport', date: RETURN_DAY, kind: 'event' },
    ];
    expect(returnDate([msg('Two flights.', { dates: legs })])).toEqual({ date: RETURN_DAY, unclear: false });
  });

  it('does not take a date about something else', () => {
    for (const label of ['Return check-in opens', 'Car hire return', 'Outbound flight', 'Flight Northport to Southbay', 'Departure']) {
      expect(returnDate([msg('x', back('2026-06-10', label))]).date, label).toBeNull();
    }
    expect(returnDate([msg('x', { dates: [{ label: 'Return', date: '2026-06-10', kind: 'due' }] })]).date).toBeNull();
  });

  it('is unclear when messages disagree', () => {
    expect(returnDate([confirmation, msg('x', back('2026-06-21'))])).toEqual({ date: null, unclear: true });
  });

  it('follows a change of dates, and is unclear when the new return is not given', () => {
    const change = { change: { what: 'Return date', from: '20 June', to: '27 June' } };
    expect(returnDate([msg('Moved.', { ...change, ...back('2026-06-27') }, at('2026-06-05')), confirmation]).date).toBe('2026-06-27');
    expect(returnDate([confirmation, msg('Moved.', change, at('2026-06-05'))])).toEqual({ date: null, unclear: true });
    const seat = msg('New seat.', { change: { what: 'Seat', from: '1A', to: '2B' } }, at('2026-06-05'));
    expect(returnDate([confirmation, seat]).date).toBe(RETURN_DAY);
  });

  it('is in doubt after a change told only in words', () => {
    const later = (summary: string, facts = {}) => msg(summary, facts, at('2026-06-05'));
    for (const text of ['Booking AB12CD3: the return flight was rescheduled', 'The flight was changed; a refund is due.', 'The return flight was cancelled.']) {
      expect(returnDate([confirmation, later(text)]), text).toEqual({ date: null, unclear: true });
    }
    expect(returnDate([confirmation, later('The return flight was rescheduled.', back('2026-06-27'))])).toEqual({ date: '2026-06-27', unclear: false });
    for (const text of ['The seat on the return flight was changed.', 'Tickets can be changed for a fee.', 'The flight home was delayed.']) {
      expect(returnDate([confirmation, later(text)]).date, text).toBe(RETURN_DAY);
    }
  });
});

describe('travelMail', () => {
  it('puts one reference in one booking and keeps every message', () => {
    const other = msg('Booking ZZ99YY8 is confirmed.');
    const mail = travelMail([confirmation, other, feedback], AFTER);
    expect(mail.bookings.map((b) => [b.ref, b.messages.map((m) => m.item.id)])).toEqual([
      ['ZZ99YY8', [other.id]],
      ['AB12CD3', [feedback.id, confirmation.id]],
    ]);
  });

  it('is complete only once the return date has passed', () => {
    const on = (today: string) => travelMail([confirmation, feedback], today);
    expect(on(RETURN_DAY).bookings[0].complete).toBe(false);
    expect(routineIds(on(RETURN_DAY))).toEqual([]);
    expect(on('2026-06-21').bookings[0].complete).toBe(true);
    expect(routineIds(on('2026-06-21'))).toEqual([feedback.id]);
  });

  it('takes suppressed feedback off the list and marks it in its booking', () => {
    const mail = travelMail([confirmation, feedback], AFTER);
    expect(actionable(mail, new Set([feedback.id]))).toEqual([]);
    expect(mail.bookings[0].messages.find((m) => m.item.id === feedback.id)).toMatchObject({ suppressed: true, type: 'feedback' });
  });

  it('keeps changes and refunds on the list after the trip', () => {
    const refund = msg('Refund issued for booking AB12CD3.', {}, at('2026-06-23'));
    const change = msg('Booking AB12CD3: the flight home was delayed.', {}, at('2026-06-19'));
    const mail = travelMail([confirmation, feedback, refund, change], AFTER);
    expect(mail.bookings[0].complete).toBe(true);
    expect(actionable(mail, new Set()).map((m) => m.item.id)).toEqual([refund.id, change.id]);
  });

  it('suppresses nothing when the reference, the return or the kind of message is in doubt', () => {
    const noRef = msg('Asks for feedback on the flight home.');
    const twoRefs = msg('Asks for feedback on booking AB12CD3 and booking ZZ99YY8.');
    const mixed = msg('Asks for feedback on booking AB12CD3 and to collect lost luggage.');
    const cases: Array<[BacklogItem, BacklogItem[]]> = [
      [noRef, [confirmation]],
      [twoRefs, [confirmation]],
      [mixed, [confirmation]],
      [feedback, [msg('Booking AB12CD3 is confirmed.')]],
      [feedback, [confirmation, msg('Booking AB12CD3.', back('2026-06-21'))]],
    ];
    for (const [m, rest] of cases) {
      const mail = travelMail([m, ...rest], AFTER);
      expect(routineIds(mail), m.facts!.summary).toEqual([]);
      expect(actionable(mail, new Set([m.id])).map((x) => x.item.id)).toEqual([m.id]);
      expect([...mail.loose, ...mail.bookings.flatMap((b) => b.messages)].some((x) => x.item.id === m.id)).toBe(true);
    }
  });

  it('keeps a booking active, and its feedback in view, after a reschedule with no new date', () => {
    const moved = msg('Booking AB12CD3: the return flight was rescheduled', {}, at('2026-06-05'));
    const mail = travelMail([confirmation, moved, feedback], AFTER);
    expect(mail.bookings[0]).toMatchObject({ complete: false, returnDate: null, returnUnclear: true });
    expect(routineIds(mail)).toEqual([]);
  });

  it('does not suppress feedback that holds a second code, however it is introduced', () => {
    for (const text of ['Asks for feedback on booking AB12CD3 and ZZ99YY8', 'Asks for feedback on booking AB12CD3 to Southbay and the trip ZZ99YY8']) {
      expect(routineIds(travelMail([confirmation, msg(text, {}, at('2026-06-22'))], AFTER)), text).toEqual([]);
    }
    const flight = msg('Asks for feedback on flight XY1234, booking AB12CD3', {}, at('2026-06-22'));
    expect(routineIds(travelMail([confirmation, flight], AFTER))).toEqual([flight.id]);
  });

  it('takes in mail of the booking filed elsewhere, but not a booking with no travel in it', () => {
    const survey = { ...feedback, category: 'other' };
    expect(routineIds(travelMail([confirmation, survey], AFTER))).toEqual([survey.id]);
    expect(travelMail([msg('Table booking TT11RR2.', {}, { category: 'personal' })], AFTER)).toEqual({ bookings: [], loose: [] });
  });

  it('leaves plain marketing out of the loose list', () => {
    const ad = msg('Summer fares.', {}, { kind: 'bulk' });
    const survey = msg('Asks for feedback on a trip.', {}, { kind: 'bulk' });
    expect(travelMail([ad, survey], AFTER).loose.map((m) => m.item.id)).toEqual([survey.id]);
  });

  it('keeps mail filed as marketing that asks for something or speaks of a booking', () => {
    const bulk = { kind: 'bulk' };
    const checkIn = msg('Check in for your flight to Southbay', {}, { ...bulk, needsAction: true });
    const twoRefs = msg('Details of booking AB12CD3 and booking ZZ99YY8.', {}, bulk);
    const hotel = msg('Hotel booking confirmed, full refund if cancelled before 5 June', {}, bulk);
    const mail = travelMail([checkIn, twoRefs, hotel], AFTER);
    expect(mail.loose.map((m) => m.item.id)).toEqual([checkIn.id, twoRefs.id, hotel.id]);
    expect(actionable(mail, new Set([checkIn.id])).map((m) => m.item.id)).toEqual([checkIn.id]);
  });

  it('lists a change or refund with no reference even when filed as marketing, but not new prices', () => {
    const bulk = { kind: 'bulk' };
    const refund = msg('A refund has been issued for the cancelled flight', {}, bulk);
    const change = msg('New departure time.', { change: { what: 'Departure', from: '10:00', to: '11:00' } }, bulk);
    const prices = msg('Winter fares.', { change: { what: 'Fares', from: '', to: 'from 20' } }, bulk);
    expect(actionable(travelMail([refund, change, prices], AFTER), new Set()).map((m) => m.item.id)).toEqual([refund.id, change.id]);
  });
});
