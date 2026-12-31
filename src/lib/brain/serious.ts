// src/lib/brain/serious.ts
//
// The four things the owner is always asked about (messaging a person, spending,
// deleting for good, unlocking or opening) and publishing: putting something where
// other people can see it. In a plan each is a fixed step, with the exact words,
// person, sum or file on the card. A destructive tool that is not placed here
// counts as serious. PURE.
//
// The rules for the house are SR-Jkai-Core's (`jkai/principal/owner-asks.ts`).

import { timingWords } from '$lib/workflows-client/timing';
import { scrub } from './scrub';
import type { Serious } from './types';

type Args = Record<string, unknown>;
type Effect = 'read' | 'mutate' | 'destructive';

const text = (v: unknown): string => (typeof v === 'string' ? v.trim().toLowerCase() : '');

/** Every entity id a Home Assistant call names, wherever the resolver would look for one. */
function entities(args: Args): string[] {
  const data = args.data && typeof args.data === 'object' ? (args.data as Args) : {};
  const target = data.target && typeof data.target === 'object' ? (data.target as Args) : {};
  return [args.entity_id, args.entityId, args.entity, data.entity_id, target.entity_id]
    .flatMap((v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []))
    .map(text)
    .filter(Boolean);
}

/** Domains that run whatever somebody wrote, or message somebody. */
const OPAQUE_DOMAINS = new Set(['shell_command', 'rest_command', 'python_script', 'pyscript', 'hassio', 'notify']);
/** Words that mean a way in, on a thing whose domain does not say so (a relay, a script, a scene). */
const WAY_IN = /(?<![bc])lock|(?<!out|in)door|gate|garage|alarm|disarm|entry|intercom|buzzer/;
/** A cover that is only a window dressing. Any other cover may be a garage or a gate. */
const WINDOW = /blind|curtain|shade|shutter|awning|drape/;

/** Whether one Home Assistant call opens something that is meant to be shut. */
function opensUp(args: Args): boolean {
  const domain = text(args.domain);
  const service = text(args.service);
  if (!domain || !service || OPAQUE_DOMAINS.has(domain)) return true;
  const ids = entities(args);
  // `homeassistant.turn_on` and friends act on any domain, so the entity's own is what counts.
  const domains = domain === 'homeassistant' ? ids.map((id) => id.split('.')[0]) : [domain];
  if (domain === 'homeassistant') {
    if (service === 'stop') return true;
    if (/^(?:turn_on|turn_off|toggle)$/.test(service) && !ids.length) return true;
  }
  const everything = `${service} ${JSON.stringify(args.data ?? '')} ${ids.join(' ')}`.toLowerCase();
  return domains.some((d) => {
    if (d === 'lock') return service !== 'lock';
    if (d === 'alarm_control_panel') return !service.startsWith('alarm_arm');
    if (d === 'cover') return !/^(?:close|stop)/.test(service) && !(ids.length > 0 && ids.every((id) => WINDOW.test(id)));
    if (d === 'light' || d === 'climate' || d === 'media_player' || d === 'fan') return false;
    return WAY_IN.test(everything);
  });
}

/** The call inside `schedule_tool_call_at`. */
const putOff = (args: Args) => ({ tool: typeof args.tool_name === 'string' ? args.tool_name : '', args: (args.args && typeof args.args === 'object' ? args.args : {}) as Args });

const invites = (args: Args): boolean =>
  ['attendees', 'invitees', 'guests'].some((k) => (Array.isArray(args[k]) ? (args[k] as unknown[]).length > 0 : !!args[k]));

/** Tools whose answer depends on the arguments, or whose name does not say. */
const BY_TOOL: Record<string, Serious | ((args: Args) => Serious | null)> = {
  gmail_send: 'message',
  gmail_reply: 'message',
  whatsapp_send: 'message',
  api_integration_send: 'message',
  api_send: (a) => (text(a.method) === 'delete' ? 'delete' : 'message'),
  // A press or some typing on a live web page can send what is on it.
  browser_click: 'message',
  browser_type: 'message',
  ha_call_service: (a) => (text(a.domain) === 'notify' ? 'message' : opensUp(a) ? 'unlock' : null),
  // An event can set off any automation, a lock's included, so it is judged by its words.
  ha_fire_event: (a) => (WAY_IN.test(JSON.stringify(a).toLowerCase()) ? 'unlock' : null),
  apple_calendar_create: (a) => (invites(a) ? 'message' : null),
  apple_calendar_update: (a) => (invites(a) ? 'message' : null),
  blog_create: (a) => (text(a.status) === 'published' ? 'publish' : null),
  // Without `status: draft` the post may already be live, and the change with it.
  blog_update: (a) => (text(a.status) === 'draft' ? null : 'publish'),
  publish_page: 'publish',
  file_share_link: 'publish',
  file_delete: 'delete',
  apple_calendar_delete: 'delete',
  datastore_delete: 'delete',
  intel_delete: 'delete',
  workflow_delete: 'delete',
  workflow_clear_data_store: 'delete',
  api_integration_delete: 'delete',
  delete_tool: 'delete',
  // Each of these writes over a tool, or runs code nobody has read.
  update_tool: 'delete',
  author_ephemeral_tool: 'delete',
  promote_ephemeral_tool: 'delete',
  // There is no unmerge.
  place_merge: 'delete',
  wishlist_update: (a) => (text(a.action) === 'delete' ? 'delete' : null),
  // Judged by the call it puts off.
  schedule_tool_call_at: (a) => seriousOf(putOff(a).tool, putOff(a).args),
  build_create: 'spend',
  build_tweak: 'spend',
  studio_build: 'spend',
  develop_commission: 'spend',
  solution_run: 'spend',
};

/** Destructive or always asked by tier, or named like one of the four, and still his to put back. */
const NOT_SERIOUS: ReadonlySet<string> = new Set([
  // Saves a route in his own drive and sends the link to him.
  'route_export',
  // The trip planner keeps every version.
  'trip_converse',
  // A diary entry, a reminder or an email draft, each with its own undo.
  'daydream_do',
  'capture_followup_decide',
  'capture_speaker_rename',
  // A reminder, put into his own chat.
  'schedule_reply_at',
  'event_monitor_remove',
  'share_links',
]);

const BY_WORD: ReadonlyArray<[RegExp, Serious]> = [
  [/_(unlock)_/, 'unlock'],
  [/_(send|reply|message|email|sms)_/, 'message'],
  [/_(pay|buy|purchase|order)_/, 'spend'],
  [/_(publish|share)_/, 'publish'],
  [/_(delete|remove|destroy|purge|clear|wipe|erase|merge)_/, 'delete'],
];

/**
 * Which of the serious things this call is, or null. Pass the call's effect
 * (`callTier`) where it is known, so that a destructive tool nobody has placed
 * here is still serious.
 */
export function seriousOf(tool: string, args: Args = {}, effect?: Effect): Serious | null {
  if (effect === 'read') return null;
  const rule = BY_TOOL[tool];
  if (rule) return typeof rule === 'function' ? rule(args) : rule;
  if (NOT_SERIOUS.has(tool)) return null;
  const named = BY_WORD.find(([word]) => word.test(`_${tool}_`));
  return named ? named[1] : effect === 'destructive' ? 'delete' : null;
}

const NEVER: ReadonlySet<string> = new Set([
  // Passwords and keys.
  'request_credential', 'update_credential', 'api_register', 'api_secrets_list',
  // Making or changing tools.
  'create_tool', 'update_tool', 'delete_tool', 'author_ephemeral_tool', 'promote_ephemeral_tool', 'api_integration_save',
  // Commissioning a build.
  'build_create', 'build_tweak', 'studio_build', 'develop_commission',
  // Answering as him, or a later turn whose acts nobody has read.
  'solution_run', 'schedule_orchestrator_turn_at', 'workflow_answer', 'workflow_approve', 'workflow_reject', 'workflow_fix_decide',
]);

/** What no plan may hold, whatever he approved. */
export function neverInAPlan(tool: string, args: Args = {}): boolean {
  if (tool === 'schedule_tool_call_at' && neverInAPlan(putOff(args).tool, putOff(args).args)) return true;
  return NEVER.has(tool) || /(^|_)(plan_approve|approve_plan|plan_accept)(_|$)/.test(tool) || seriousOf(tool, args) === 'unlock';
}

type Line = { label: string; value: string };

/** The argument names a person must read, in order, with the words shown for each. */
const EXACT: Record<string, Array<[string, string]>> = {
  gmail_send: [['to', 'To'], ['cc', 'Copy to'], ['bcc', 'Hidden copy to'], ['subject', 'Subject'], ['bodyText', 'Message'], ['bodyHtml', 'Message']],
  gmail_reply: [['to', 'To'], ['subject', 'Subject'], ['bodyText', 'Message'], ['bodyHtml', 'Message']],
  whatsapp_send: [['to', 'To'], ['message', 'Message']],
  blog_create: [['title', 'Title'], ['status', 'As'], ['content', 'Words']],
  blog_update: [['id', 'Post'], ['title', 'Title'], ['status', 'As'], ['content', 'Words']],
  publish_page: [['slug', 'Page'], ['title', 'Title'], ['content', 'Words']],
  file_share_link: [['fileId', 'File'], ['label', 'Called']],
  file_delete: [['name', 'File'], ['id', 'File id']],
  apple_calendar_create: [['title', 'What'], ['start', 'From'], ['end', 'To'], ['location', 'Where'], ['notes', 'Notes'], ['calendar', 'Calendar']],
  apple_calendar_delete: [['calendar', 'Calendar'], ['eventId', 'Entry']],
  needs_me_update: [['op', 'What happens'], ['text', 'On your list'], ['due', 'By']],
  wishlist_add: [['ask', 'Looking for']],
  write_document: [['filename', 'File'], ['content', 'Words']],
  datastore_delete: [['collection', 'From'], ['key', 'Record'], ['id', 'Record id']],
  intel_delete: [['name', 'Name'], ['id', 'Id']],
  workflow_delete: [['confirmName', 'Flow'], ['id', 'Id']],
  workflow_generate: [['prompt', 'What it should do'], ['workflowId', 'Changes flow']],
  workflow_finish: [['request', 'What it should do'], ['workflowId', 'Flow id']],
  workflow_add_schedule: [['config', 'Runs'], ['reason', 'Because'], ['workflowId', 'Flow id']],
  workflow_update_schedule: [['enabled', 'Switched'], ['config', 'Runs'], ['reason', 'Because'], ['workflowId', 'Flow id']],
  workflow_remove_schedule: [['reason', 'Because'], ['workflowId', 'Flow id']],
  monitor_create: [['description', 'What to look for'], ['cron', 'Looks']],
  ha_call_service: [['entity_id', 'Device'], ['entityId', 'Device'], ['domain', 'Kind'], ['service', 'Action'], ['data', 'With']],
  build_create: [['prompt', 'What to build']],
  develop_commission: [['outcome', 'What to build'], ['repo', 'Where']],
  api_send: [['url', 'Where'], ['method', 'How'], ['body', 'What is sent']],
};

const shown = (v: unknown): string => (typeof v === 'string' ? sayDate(v) : (JSON.stringify(v) ?? ''));

const DAY = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } as const;
/**
 * A value that is nothing but a day or a time, as he would say it. One with no
 * offset is the time on the wall, said as written; one with an offset is London's.
 */
function sayDate(v: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(v.trim());
  if (!m) return v;
  const d = new Date(m[2] ? (m[3] ? v.trim() : `${v.trim()}Z`) : `${m[1]}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return v;
  const zone = { timeZone: m[2] && !m[3] ? 'UTC' : 'Europe/London' };
  const day = d.toLocaleDateString('en-GB', { ...DAY, ...zone }).replace(',', '');
  return m[2] ? `${day}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', ...zone })}` : day;
}

/** The words an act's own code is given, for the few that name what it does. */
const SAID: Record<string, Record<string, string>> = {
  needs_me_update: { add: 'It goes on your list', done: 'It is ticked off', snooze: 'It is put off' },
};

/** A change to when something runs. Whatever the words for a time do not cover is said after them: nothing is left off the card. */
function whenSaid(v: unknown): string {
  const c = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Args;
  const cron = !!(c.expression || c.cron);
  const covered = new Set(cron ? ['expression', 'cron', 'until'] : c.eventType ? ['eventType'] : []);
  const rest = Object.entries(c)
    .filter(([k]) => !covered.has(k) || (k === 'until' && !c.until))
    .map(([k, x]) =>
      k === 'until' ? (x ? `until ${shown(x)}` : 'with no end')
      : k === 'timezone' ? `by the clock in ${String(x || 'Europe/London').replace(/^.*\//, '').replace(/_/g, ' ')}`
      : `${k.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()}: ${shown(x)}`,
    );
  const said = [...(covered.size ? [timingWords(c)] : []), ...rest].join('; ');
  return said.replace(/^./, (x) => x.toUpperCase());
}

/** When something runs, and whether it is on, as he would say it. */
function flowSaid(tool: string, key: string, v: unknown): string | null {
  if (tool === 'monitor_create') return key === 'cron' ? timingWords({ cron: v }) : null;
  if (!tool.startsWith('workflow_')) return null;
  return key === 'config' ? whenSaid(v) : key === 'enabled' ? (v === true ? 'On' : 'Off') : null;
}

/** The lines to read before saying yes. Never cut short, and never a password or a key. */
export function exactFor(tool: string, args: Args = {}): Line[] {
  const clean = scrub(args, Number.MAX_SAFE_INTEGER) as Args;
  // `key` names a record here, not a secret.
  if (tool === 'datastore_delete' && typeof args.key === 'string') clean.key = args.key;
  const given = (k: string) => clean[k] !== undefined && clean[k] !== null && clean[k] !== '';
  const first = EXACT[tool] ?? [];
  const known = first.filter(([k]) => given(k)).map(([k, label]) => ({ label, value: (k === 'op' && SAID[tool]?.[String(clean[k])]) || flowSaid(tool, k, clean[k]) || shown(clean[k]) }));
  // Then whatever else is in the call: nothing runs that is not on the card.
  const rest = Object.keys(clean).filter((k) => given(k) && !first.some(([f]) => f === k));
  return [...known, ...rest.map((k) => ({ label: k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()), value: shown(clean[k]) }))];
}
