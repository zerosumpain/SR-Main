// src/lib/brain/did.ts
//
// One line for each thing jkai changed (`jkai_act`), for the list of what it did.
// PURE. A plan's step already says what it was for in words; anything else is
// named here from its tool and its arguments.

type Args = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const named = (what: string, name: unknown): string => (str(name) ? `${what}: ${str(name).slice(0, 80)}` : what);

/** Its own notes and housekeeping: nothing of his changed. */
const HOUSEKEEPING = /^(?:plan_offer|ambition_|browser_|followup_|heartbeat_|register_heartbeat|complete_heartbeat|daydream_double_check|photo_analyse|wishlist_sweep|trip_ask|trip_converse|route_export|mail_read|research_control|request_credential|update_credential|api_integration_test)/;

const home = (a: Args): string => {
  const thing = (str(a.entity_id) || str(a.entityId)).split('.').pop()?.replace(/_/g, ' ');
  const did = str(a.service).replace(/_/g, ' ');
  return did === 'turn on' ? `Turned on ${thing || 'something at home'}` : did === 'turn off' ? `Turned off ${thing || 'something at home'}` : named('Changed something at home', thing);
};

const DID: Record<string, (a: Args) => string> = {
  apple_calendar_create: (a) => named('Put in the diary', a.title),
  apple_calendar_update: (a) => named('Changed in the diary', a.title),
  apple_calendar_delete: () => 'Took something out of the diary',
  gmail_send: (a) => named('Sent an email', a.subject),
  gmail_reply: (a) => named('Replied to an email', a.subject),
  gmail_modify_labels: () => 'Sorted an email',
  whatsapp_send: () => 'Sent a WhatsApp message',
  notify_owner: (a) => named('Sent you a message', a.title),
  file_save: (a) => named('Saved a file', a.name),
  file_move: () => 'Moved a file',
  file_delete: (a) => named('Deleted a file', a.name),
  file_share_link: () => 'Made a link to a file',
  write_document: (a) => named('Wrote a document', a.filename),
  blog_create: (a) => named(a.status === 'published' ? 'Published a post' : 'Drafted a post', a.title),
  blog_update: (a) => named(a.status === 'published' ? 'Published a post' : 'Changed a post', a.title),
  blog_unpublish: () => 'Took a post down',
  publish_page: (a) => named('Published a page', a.title ?? a.slug),
  needs_me_update: (a) => named(a.op === 'add' ? 'Put on your list' : a.op === 'done' ? 'Ticked off your list' : 'Changed your list', a.text),
  wishlist_add: (a) => named('Put on your wish list', a.ask),
  wishlist_update: () => 'Changed your wish list',
  schedule_reply_at: () => 'Set a reminder',
  schedule_tool_call_at: () => 'Set something to happen later',
  schedule_orchestrator_turn_at: () => 'Set itself to come back to a chat',
  cancel_scheduled_callback: () => 'Cancelled something set for later',
  ha_call_service: home,
  ha_fire_event: () => 'Set something off at home',
  event_monitor_create: () => 'Set up a watch',
  monitor_create: () => 'Set up a watch',
  event_monitor_remove: () => 'Took a watch away',
  research_start: () => 'Started some research',
  research_branch: () => 'Started some research',
  share_links: () => 'Changed who can open something',
  workflow_run: () => 'Ran a workflow',
  workflow_generate: (a) => named(a.workflowId ? 'Changed a workflow' : 'Built a workflow', a.prompt),
  workflow_finish: () => 'Tested a workflow and switched it on',
  workflow_add_schedule: () => 'Set when a workflow runs',
  workflow_update_schedule: (a) => (a.enabled === false ? 'Switched off a workflow' : a.enabled === true && !a.config ? 'Switched on a workflow' : 'Changed when a workflow runs'),
  workflow_remove_schedule: () => 'Took away a workflow’s schedule',
  workflow_delete: (a) => named('Deleted a workflow', a.confirmName),
};
const BY_SORT: Array<[RegExp, string]> = [
  [/^workflow_/, 'Changed a workflow'],
  [/^trip_/, 'Changed a trip'],
  [/^datastore_/, 'Changed a record it keeps'],
  [/^intel_|_correct$/, 'Corrected what it knows'],
  [/memory/, 'Changed what it remembers'],
  [/^notebook_/, 'Wrote in the notebook'],
  [/^generate_/, 'Made something for you'],
  [/^(?:build|develop|studio)_/, 'Asked for something to be built'],
  [/^api_/, 'Sent something to another service'],
  [/tool/, 'Changed one of its own tools'],
];

/** The line, or null when nothing of his changed. */
export function didWords(tool: string, args: Args): string | null {
  if (HOUSEKEEPING.test(tool)) return null;
  return DID[tool]?.(args) ?? BY_SORT.find(([re]) => re.test(tool))?.[1] ?? 'Changed something for you';
}
