// What code sees afterwards, against answers in the shape the real tools give them.
import { describe, expect, it } from 'vitest';
import { prove, type Read } from './proof';

/** As `apple_calendar_list` answers: ISO times, and the notes under `description`. */
const entry = (over: Record<string, unknown> = {}) => ({ id: 'https://diary.invalid/a.ics', uid: 'jkai-a', title: 'Piano', start: '2027-01-04T18:00:00.000Z', location: '', description: '', ...over });
const diary = (...events: unknown[]): Read => async () => ({ success: true, data: { events } });
/** As `apple_calendar_create` answers: the diary's own basic times, and the uid for an id. */
const made = { success: true, data: { id: 'jkai-a', url: 'jkai-a', title: 'Piano', start: '20270104T180000Z', end: '20270104T190000Z' } };
const asked = { calendar: 'Practice', title: 'Piano', start: '2027-01-04T18:00:00Z', end: '2027-01-04T19:00:00Z' };

describe('looking afterwards', () => {
  it('finds a new diary entry by the time the diary itself gave', async () => {
    expect((await prove('apple_calendar_create', asked, made, diary(entry()))).ok).toBe(true);
    const day = { success: true, data: { ...made.data, start: '20270104', end: '20270105' } };
    expect((await prove('apple_calendar_create', { calendar: 'Practice', title: 'Piano', allDayStart: '2027-01-04', allDayEnd: '2027-01-04' }, day, diary(entry({ start: new Date(2027, 0, 4).toISOString() })))).ok).toBe(true);
  });

  it('is not satisfied by another entry, another time, or a change that did not take', async () => {
    expect((await prove('apple_calendar_create', asked, made, diary())).ok).toBe(false);
    expect((await prove('apple_calendar_create', asked, made, diary(entry({ start: '2027-01-04T19:00:00.000Z' })))).ok).toBe(false);
    const changed = { success: true, data: { id: 'https://diary.invalid/a.ics', title: 'Piano', start: '2027-01-04T18:00:00.000Z' } };
    const move = { calendar: 'Practice', eventId: 'https://diary.invalid/a.ics', location: 'Hall' };
    expect((await prove('apple_calendar_update', move, changed, diary(entry()))).ok).toBe(false);
    expect((await prove('apple_calendar_update', move, changed, diary(entry({ location: 'Hall' })))).ok).toBe(true);
  });

  it('never takes a look that failed for proof that something has gone', async () => {
    const gone = { success: true, data: { ...entry(), deleted: true } };
    expect((await prove('apple_calendar_delete', { eventId: entry().id }, gone, diary())).ok).toBe(true);
    expect((await prove('apple_calendar_delete', { eventId: entry().id }, gone, async () => ({ success: false, error: 'down' }))).ok).toBe(false);
    for (const part of [{ truncated: true }, { unavailable: ['Practice: timed out'] }]) {
      expect((await prove('apple_calendar_delete', { eventId: entry().id }, gone, async () => ({ success: true, data: { events: [], ...part } }))).ok).toBe(false);
    }
  });

  it('wants the number a message service gives back', async () => {
    const read: Read = async () => ({ success: false });
    expect((await prove('whatsapp_send', {}, { success: true, data: { sent: true, messageId: 'm1' } }, read)).ok).toBe(true);
    expect((await prove('whatsapp_send', {}, { success: true, data: { sent: true } }, read)).ok).toBe(false);
  });

  it('waits a moment for a lock to say it has locked', async () => {
    const states = ['locking', 'locked'];
    const read: Read = async () => ({ success: true, data: { state: states.shift() } });
    expect((await prove('ha_call_service', { domain: 'lock', service: 'lock', entity_id: 'lock.shed' }, { success: true, data: [] }, read)).ok).toBe(true);
  });
  it('reads a workflow back, and is not satisfied by one that is off or runs at another time', async () => {
    const inspect = (enabled: boolean, expression = '0 8 * * *'): Read => async () => ({
      success: true, data: { id: 'w1', nodes: [{ id: 'n1' }], schedules: [{ enabled, config: { expression }, inWords: enabled ? 'Every day at 08:00' : 'Every day at 08:00 (switched off)' }] },
    });
    const made = { success: true, data: { workflowId: 'w1', switchedOn: true } };
    expect(await prove('workflow_generate', { prompt: 'x' }, made, inspect(true))).toEqual({ ok: true, said: 'It passed its test run, and I read it back. Every day at 08:00.' });
    expect((await prove('workflow_generate', { prompt: 'x' }, made, inspect(false))).ok).toBe(false);
    expect((await prove('workflow_finish', {}, { success: true, data: { ...made.data, verification: { passed: false } } }, inspect(true))).ok).toBe(false);
    const change = { workflowId: 'w1', config: { expression: '0 8 * * *' } };
    expect((await prove('workflow_update_schedule', change, made, inspect(true))).ok).toBe(true);
    expect((await prove('workflow_update_schedule', change, made, inspect(true, '0 9 * * *'))).ok).toBe(false);
    expect((await prove('workflow_update_schedule', { workflowId: 'w1', enabled: false }, made, inspect(true))).ok).toBe(false);
    expect((await prove('workflow_update_schedule', { workflowId: 'w1', enabled: false }, made, inspect(false))).ok).toBe(true);
    expect((await prove('workflow_remove_schedule', { workflowId: 'w1' }, made, inspect(true))).ok).toBe(false);
  });

  it('takes a workflow for gone only when the site says so', async () => {
    const said = (error: string): Read => async () => ({ success: false, error });
    expect((await prove('workflow_delete', { id: 'w1' }, { success: true }, said('Workflow not found'))).ok).toBe(true);
    expect((await prove('workflow_delete', { id: 'w1' }, { success: true }, said('the service did not answer'))).ok).toBe(false);
  });
});
