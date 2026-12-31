import { describe, expect, it } from 'vitest';
import { undoFor } from './undo';

const ok = (data: unknown) => ({ success: true, data });

describe('taking a change back', () => {
  it('offers nothing for a call that failed, or for a tool with no line', () => {
    expect(undoFor('followup_schedule', {}, { success: false, error: 'no' })).toBeNull();
    expect(undoFor('gmail_send', {}, ok({ id: '1' }))).toBeNull();
  });

  it('takes a new diary entry out, only when its address is known and it is new', () => {
    const url = 'https://caldav.example.test/cal/1.ics';
    expect(undoFor('apple_calendar_create', { calendar: 'Family' }, ok({ url }))).toMatchObject({ tool: 'apple_calendar_delete', args: { calendar: 'Family', eventId: url } });
    expect(undoFor('apple_calendar_create', { calendar: 'Family' }, ok({ url, duplicate: true }))).toBeNull();
    expect(undoFor('apple_calendar_create', { calendar: 'Family' }, ok({ url: 'a-uid' }))).toBeNull();
  });

  it('puts back only what an edit changed', () => {
    const before = { title: 'Dentist', location: '', notes: '', start: '2027-01-04T09:00:00.000Z', end: '2027-01-04T09:30:00.000Z' };
    expect(undoFor('apple_calendar_update', { calendar: 'Family', eventId: 'u', start: 'x', end: 'y' }, ok({ id: 'u', before }))?.args).toEqual({
      calendar: 'Family', eventId: 'u', start: before.start, end: before.end,
    });
    expect(undoFor('apple_calendar_update', { calendar: 'Family', eventId: 'u', title: 'x' }, ok({ id: 'u', before }))?.args).toEqual({ calendar: 'Family', eventId: 'u', title: 'Dentist' });
    // There was no place before, and the tool cannot be told to clear one.
    expect(undoFor('apple_calendar_update', { calendar: 'Family', eventId: 'u', title: 'x', location: 'Leeds' }, ok({ id: 'u', before }))).toBeNull();
    expect(undoFor('apple_calendar_update', { calendar: 'Family', eventId: 'u', title: 'x' }, ok({ id: 'u' }))).toBeNull();
  });

  it('cancels a new reminder, and not one that replaced another', () => {
    const fireAt = new Date('2027-01-04T09:00:00Z');
    expect(undoFor('schedule_reply_at', {}, ok({ name: 'r1', fireAt, updated: false }))).toMatchObject({ tool: 'cancel_scheduled_callback', args: { name: 'r1', fire_at_iso: fireAt.toISOString() } });
    expect(undoFor('schedule_reply_at', {}, ok({ name: 'r1', fireAt, updated: true }))).toBeNull();
  });

  it('switches a light back only when this call is what changed it', () => {
    const args = { domain: 'light', service: 'turn_on', entity_id: 'light.hall' };
    const at = '2026-12-30T10:00:00+00:00';
    const changed = { entity_id: 'light.hall', state: 'on', last_changed: at, last_updated: at };
    expect(undoFor('ha_call_service', args, ok([changed]))?.args).toEqual({ domain: 'light', service: 'turn_off', entity_id: 'light.hall' });
    // Already on: nothing came back, or only its brightness moved.
    expect(undoFor('ha_call_service', args, ok([]))).toBeNull();
    expect(undoFor('ha_call_service', args, ok([{ ...changed, last_changed: '2026-12-30T08:00:00+00:00' }]))).toBeNull();
    expect(undoFor('ha_call_service', { ...args, data: { brightness: 3 } }, ok([changed]))).toBeNull();
    expect(undoFor('ha_call_service', { domain: 'lock', service: 'turn_on', entity_id: 'lock.a' }, ok([changed]))).toBeNull();
  });

  it('moves files back in one call, or offers nothing', () => {
    const one = { ids: ['a'], folder: '/', name: 'a.pdf' };
    expect(undoFor('file_move', {}, ok({ undo: [one] }))).toMatchObject({ tool: 'file_move', args: one });
    expect(undoFor('file_move', {}, ok({ undo: [one, { ids: ['b'], folder: '/', name: 'b.pdf' }] }))?.args).toEqual({ ids: ['a', 'b'], folder: '/' });
    expect(undoFor('file_move', {}, ok({ undo: [one, { ids: ['b'], folder: 'House', name: 'b.pdf' }] }))).toBeNull();
  });

  it('undoes only the labels that really changed', () => {
    const data = { messageId: 'm', account: 'a@example.test', add: ['STARRED'], remove: ['UNREAD'], changed: { add: [], remove: ['UNREAD'] } };
    expect(undoFor('gmail_modify_labels', {}, ok(data))?.args).toEqual({ messageId: 'm', add: ['UNREAD'], remove: [], email: 'a@example.test' });
    expect(undoFor('gmail_modify_labels', {}, ok({ ...data, changed: { add: [], remove: [] } }))).toBeNull();
    expect(undoFor('gmail_modify_labels', {}, ok({ messageId: 'm' }))).toBeNull();
  });

  it('takes back wishes, follow-ups, watches and ticks', () => {
    expect(undoFor('wishlist_add', {}, ok({ item: { id: 'w_1' } }))?.args).toEqual({ id: 'w_1', action: 'dropped' });
    expect(undoFor('followup_schedule', {}, ok({ followUpId: 'f1' }))?.args).toEqual({ id: 'f1' });
    expect(undoFor('event_monitor_create', {}, ok({ monitor: { id: 'em_1' } }))?.args).toEqual({ id: 'em_1' });
    expect(undoFor('needs_me_update', { op: 'done', id: 'todo:1' }, ok({}))?.args).toEqual({ op: 'undo', id: 'todo:1' });
    expect(undoFor('needs_me_update', { op: 'later', id: 'idea:1' }, ok({}))).toBeNull();
  });
  it('takes a workflow back with the call the service gave, and only that kind of call', () => {
    const undo = { tool: 'workflow_update_schedule', args: { workflowId: 'w1', enabled: false }, label: 'Switch it off' };
    expect(undoFor('workflow_generate', {}, ok({ workflowId: 'w1', undo }))).toEqual(undo);
    expect(undoFor('workflow_generate', {}, ok({ workflowId: 'w2', undo }))).toBeNull();
    expect(undoFor('workflow_generate', {}, ok({ workflowId: 'w1', undo: { ...undo, tool: 'gmail_send' } }))).toBeNull();
    expect(undoFor('workflow_generate', {}, ok({ workflowId: 'w1', undo: null }))).toBeNull();
    expect(undoFor('monitor_create', {}, ok({ workflowId: 'w1', on: true }))).toMatchObject({ tool: 'workflow_update_schedule', args: { workflowId: 'w1', enabled: false } });
    expect(undoFor('monitor_create', {}, ok({ workflowId: 'w1', on: false }))).toBeNull();
  });
});
