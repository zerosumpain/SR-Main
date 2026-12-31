import { describe, expect, it } from 'vitest';
import { declaredTier } from '$lib/tools/declared-tier';
import { tools } from '$lib/tools/registry-internal';
import { exactFor, neverInAPlan, seriousOf } from './serious';

// Every tool, loaded at the top as `tool-effects.test.ts` does: it takes a while.
await import('$lib/tools/registry');
// The domains that register their chat tools from hooks.server.ts.
await import('$lib/daydream/chat-tools');
await import('$lib/owner-data/chat-tools');
await import('$lib/trips/chat-tools');
await import('$lib/captures/chat-tools');
await import('$lib/daydream/notebook/chat-tools');
await import('$lib/site-review/queue-tools');

describe('the four serious things, and publishing', () => {
  it('names each kind', () => {
    expect(seriousOf('gmail_send', {})).toBe('message');
    expect(seriousOf('whatsapp_send', {})).toBe('message');
    expect(seriousOf('apple_calendar_create', { attendees: ['a@example.test'] })).toBe('message');
    expect(seriousOf('build_create', {})).toBe('spend');
    expect(seriousOf('file_delete', {})).toBe('delete');
    expect(seriousOf('apple_calendar_delete', {})).toBe('delete');
    expect(seriousOf('publish_page', {})).toBe('publish');
    expect(seriousOf('blog_create', { status: 'published' })).toBe('publish');
    expect(seriousOf('ha_call_service', { domain: 'lock', service: 'unlock', entity_id: 'lock.front' })).toBe('unlock');
    expect(seriousOf('ha_call_service', { domain: 'cover', service: 'open_cover', entity_id: 'cover.garage' })).toBe('unlock');
    expect(seriousOf('ha_call_service', { domain: 'notify', service: 'mobile_app' })).toBe('message');
    expect(seriousOf('wishlist_update', { id: 'w_1', action: 'delete' })).toBe('delete');
    expect(seriousOf('schedule_tool_call_at', { tool_name: 'wishlist_update', args: { id: 'w_1', action: 'delete' } })).toBe('delete');
  });

  it('leaves what can be put back alone', () => {
    expect(seriousOf('apple_calendar_create', { calendar: 'Family' })).toBeNull();
    expect(seriousOf('blog_create', { status: 'draft' })).toBeNull();
    expect(seriousOf('ha_call_service', { domain: 'light', service: 'turn_on', entity_id: 'light.hall' })).toBeNull();
    expect(seriousOf('ha_call_service', { domain: 'lock', service: 'lock', entity_id: 'lock.front' })).toBeNull();
    expect(seriousOf('ha_call_service', { domain: 'cover', service: 'open_cover', entity_id: 'cover.study_blind' })).toBeNull();
    expect(seriousOf('wishlist_add', {}, 'mutate')).toBeNull();
    expect(seriousOf('schedule_reply_at', { name: 'practice', text: 'Time to practise' }, 'mutate')).toBeNull();
    expect(seriousOf('spend_ledger', {}, 'read')).toBeNull();
  });

  it('counts a destructive tool it has never heard of', () => {
    expect(seriousOf('frobnicate', {}, 'destructive')).toBe('delete');
    expect(seriousOf('crm_send_note', {})).toBe('message');
    expect(seriousOf('shop_order_item', {}, 'mutate')).toBe('spend');
  });

  it('places every registered destructive tool: a new one goes in serious.ts', () => {
    const putBack = ['route_export', 'trip_converse', 'daydream_do', 'capture_followup_decide', 'capture_speaker_rename', 'apple_calendar_create', 'apple_calendar_update'];
    const unplaced = tools
      // One no plan may hold at all needs no kind.
      .filter((t) => declaredTier(t).effect === 'destructive' && !putBack.includes(t.name) && !neverInAPlan(t.name))
      // With the arguments that make it serious, and without the hint, so the list itself has to know it.
      .filter((t) => seriousOf(t.name, { status: 'published', domain: 'lock', service: 'unlock' }) === null)
      .map((t) => t.name);
    expect(tools.length).toBeGreaterThan(100);
    expect(unplaced).toEqual([]);
  });

  it('keeps out of a plan what no yes can allow', () => {
    expect(neverInAPlan('ha_call_service', { domain: 'lock', service: 'unlock' })).toBe(true);
    for (const tool of ['update_credential', 'request_credential', 'create_tool', 'build_create', 'workflow_answer', 'workflow_approve']) {
      expect(neverInAPlan(tool, {}), tool).toBe(true);
    }
    expect(neverInAPlan('schedule_tool_call_at', { tool_name: 'api_register', args: {} })).toBe(true);
    expect(neverInAPlan('schedule_tool_call_at', { tool_name: 'followup_status', args: {} })).toBe(false);
    expect(neverInAPlan('gmail_send', {})).toBe(false);
    expect(neverInAPlan('ha_call_service', { domain: 'light', service: 'turn_off', entity_id: 'light.hall' })).toBe(false);
  });

  it('shows the whole of what he is asked to say yes to, and no secret', () => {
    const long = 'word '.repeat(900);
    expect(exactFor('gmail_send', { to: 'a@example.test', subject: 'Hello', bodyText: long, accountId: 2 })).toEqual([
      { label: 'To', value: 'a@example.test' },
      { label: 'Subject', value: 'Hello' },
      { label: 'Message', value: long },
      { label: 'Account id', value: '2' },
    ]);
    // Days and times in words, and nothing else touched.
    expect(exactFor('apple_calendar_create', { calendar: 'Home', title: 'Practice', start: '2027-07-10T18:00:00Z', end: '2027-07-10T19:30:00' })).toEqual([
      { label: 'What', value: 'Practice' },
      { label: 'From', value: 'Saturday 10 July 2027, 19:00' },
      { label: 'To', value: 'Saturday 10 July 2027, 19:30' },
      { label: 'Calendar', value: 'Home' },
    ]);
    expect(exactFor('workflow_update_schedule', { workflowId: 'w1', enabled: true, config: { expression: '0 8 * * *' }, reason: 'Daily.' })).toEqual([
      { label: 'Switched', value: 'On' }, { label: 'Runs', value: 'Every day at 08:00' }, { label: 'Because', value: 'Daily.' }, { label: 'Flow id', value: 'w1' },
    ]);
    const runs = (config: object) => exactFor('workflow_update_schedule', { workflowId: 'w1', config }).find((l) => l.label === 'Runs')?.value;
    expect(runs({ until: '2027-01-09' })).toMatch(/^Until /);
    expect(runs({ until: null })).toBe('With no end');
    expect(runs({ expression: '0 8 * * *', timezone: 'America/New_York' })).toBe('Every day at 08:00; by the clock in New York');
    expect(runs({ expression: '0 8 * * *', until: null })).toBe('Every day at 08:00; with no end');
    expect(runs({ eventType: 'workflow.completed', sourceWorkflowId: 'w9' })).toMatch(/source workflow id: w9$/);
    expect(exactFor('needs_me_update', { op: 'add', text: 'Buy strings by 2027-01-09', due: '2027-01-09' })).toEqual([
      { label: 'What happens', value: 'It goes on your list' },
      { label: 'On your list', value: 'Buy strings by 2027-01-09' },
      { label: 'By', value: 'Saturday 9 January 2027' },
    ]);
    expect(exactFor('some_tool', { api_key: 'sk-123', headers: { Authorization: 'Bearer x', Accept: 'json' } })).toEqual([
      { label: 'Api key', value: '[removed]' },
      { label: 'Headers', value: '{"Authorization":"[removed]","Accept":"json"}' },
    ]);
  });
});
