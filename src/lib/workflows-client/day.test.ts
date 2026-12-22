import { describe, expect, it } from 'vitest';
import { daySentence, rowSentence, wentWrong, whenSentence, workflowHref, workflowTitle, type WorkflowDay, type WorkflowDayRow } from './day';

const now = new Date('2026-12-21T20:00:00Z');
const day: WorkflowDay = { ran: 0, failed: 0, running: 0, waiting: [], rows: [], next: null, schedulesOn: 0 };
const row: WorkflowDayRow = { slug: 'a', workflowId: 'a', title: 'A', ran: 1, failed: 0, running: false, lastAt: '2026-12-21T07:00:00Z', lastStatus: 'completed', error: null };

describe('what the workflows did today, in words', () => {
  it('leads with what ran and only mentions trouble when there is some', () => {
    expect(daySentence(day, now)).toBe('Nothing has run today.');
    expect(daySentence({ ...day, ran: 14, failed: 1, next: { slug: 'b', title: 'Morning briefing', at: '2026-12-22T07:00:00Z' } }, now)).toBe('14 ran today. 1 failed. Next: Morning briefing tomorrow at 07:00.');
  });
  it('folds a busy job into one line', () => {
    expect(rowSentence(row)).toBe('Ran at 07:00');
    expect(rowSentence({ ...row, ran: 288 })).toBe('Ran 288 times, all fine');
    expect(rowSentence({ ...row, ran: 3, failed: 2, lastStatus: 'failed' })).toBe('Ran 3 times, 2 failed');
    expect(rowSentence({ ...row, ran: 3, failed: 2 })).toBe('Ran 3 times, 2 failed, fine since');
    expect(rowSentence({ ...row, failed: 1, lastStatus: 'failed' })).toBe('Failed at 07:00');
    expect(rowSentence({ ...row, failed: 1, lastStatus: 'completed_with_errors' })).toBe('Finished at 07:00 with a problem');
    expect(rowSentence({ ...row, running: true })).toBe('Running now');
    expect(rowSentence({ ...row, lastStatus: 'pending' })).toBe('Waiting to start');
  });
  it('asks for a look only while the latest run is the bad one', () => {
    expect(wentWrong({ ...row, lastStatus: 'failed' })).toBe(true);
    expect(wentWrong({ ...row, lastStatus: 'completed_with_errors' })).toBe(true);
    const recovered = { ...row, failed: 4 };
    expect(wentWrong(recovered)).toBe(false);
    expect(wentWrong({ ...row, lastStatus: 'failed', running: true })).toBe(false);
  });
  it('keeps London time and the readable title', () => {
    expect(whenSentence('2026-06-01T06:00:00Z', new Date('2026-06-01T01:00:00Z'))).toBe('at 07:00');
    expect(workflowTitle('canvas:morning-briefing', 'Morning briefing')).toBe('Morning briefing');
    expect(workflowTitle('canvas:morning-briefing', null)).toBe('Morning briefing');
    expect(workflowHref(null)).toBe('/jkai/canvas');
  });
});
