// The Mail room's travel view, as it is drawn. References and senders are made up.
import { describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import type { TravelRow } from '$lib/daydream/mail-room.server';

vi.mock('$app/forms', () => ({ enhance: () => {} }));
const { default: Page } = await import('./+page.svelte');

const row = (id: string, over: Partial<TravelRow> = {}): TravelRow => ({
  id, source: 'gmail', sourceLabel: 'Mail', day: '2026-06-22', from: 'Example Air', category: 'travel', summary: `Summary ${id}`, todo: null, by: null,
  overdue: false, amount: null, href: `https://mail.example/${id}`, consideration: null, type: null, suppressed: false, ...over,
});

describe('the travel view', () => {
  const booking = { ref: 'AB12CD3', from: 'Example Air', complete: true, returnDate: '2026-06-20', returnUnclear: false, suppressed: 1, messages: [row('refund', { type: 'refund' }), row('survey', { type: 'feedback', suppressed: true, todo: 'Fill in the survey' })] };
  const travel = { open: [row('refund', { type: 'refund' })], bookings: [booking, { ...booking, ref: 'ZZ99YY8', complete: false, returnDate: null, suppressed: 0, messages: [row('booked')] }], loose: [], looseTotal: 0 };
  const html = render(Page, { props: { data: { view: 'travel', room: null, insights: null, travel, error: null }, form: null } as never }).body;
  const [, list, bookings] = html.split('<section');

  it('lists the refund as needing something, and not the feedback', () => {
    expect(list).toContain('Summary refund');
    expect(list).not.toContain('Summary survey');
  });

  it('shows the feedback in its booking, marked, with a link of its own and no longer as a to-do', () => {
    expect(bookings).toContain('Example Air · AB12CD3');
    expect(bookings).toContain('Complete · return 20 Jun · 2 messages · 1 suppressed');
    expect(bookings).toContain('<span>Suppressed</span>');
    expect(bookings).toContain('href="https://mail.example/survey"');
    expect(bookings).not.toContain('Fill in the survey');
  });

  it('says when a booking has no return date', () => {
    expect(bookings).toContain('Active · no return date read · 1 message');
  });
});
