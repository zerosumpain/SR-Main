// src/lib/brain/proof.ts
//
// Done means seen. For every kind of act a plan may hold, how code looks at the
// world afterwards and what it says it saw. A tool with no check here cannot be
// in a plan at all.
//
// `prove` answers ok only when the world agrees. A check that cannot be made, or
// that disagrees, leaves the step unsure: it is never tried again. The reading
// is handed in (`read`), so nothing here imports the tool registry. What no
// tool reads back is imported when asked, so `plans.ts` stays pure.

import type { ToolResult } from '$lib/tools/registry-internal';
import { timingWords } from '$lib/workflows-client/timing';

type Args = Record<string, unknown>;
export type Read = (tool: string, args: Args) => Promise<ToolResult>;

export interface Proof {
  ok: boolean;
  said: string;
}

interface Check {
  /** Whether these arguments are a call that can be checked. */
  can?: (args: Args) => boolean;
  /** What was seen, in words he reads, or null when the world does not agree. */
  look: (args: Args, data: Args, read: Read) => Promise<string | null>;
}

const obj = (v: unknown): Args => (v && typeof v === 'object' ? (v as Args) : {});
const rows = (v: unknown): Args[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
/** A time as any of these tools gives it: a date, ISO, or the diary's own `20270104T180000Z` and `20270104`. */
function moment(v: unknown): number {
  if (v instanceof Date) return v.getTime();
  const m = String(v ?? '').match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)Z)?$/);
  if (!m) return Date.parse(String(v ?? ''));
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  // A whole day is read back as midnight where this runs.
  return m[4] === undefined ? new Date(y, mo - 1, d).getTime() : Date.UTC(y, mo - 1, d, h, mi, s);
}
const sameTime = (a: unknown, b: unknown): boolean => moment(a) === moment(b);
const words = (v: unknown): string => str(v).replace(/\s+/g, ' ').trim();

/** A read that fails says nothing either way, so it must not pass for "not there". */
async function see(read: Read, tool: string, args: Args): Promise<Args> {
  const r = await read(tool, args);
  if (!r.success) throw new Error(r.error ?? `${tool} could not be read`);
  return obj(r.data);
}

async function diary(read: Read, at: unknown): Promise<Args[]> {
  const t = moment(at);
  if (Number.isNaN(t)) throw new Error('the entry has no date to look on');
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const data = await see(read, 'apple_calendar_list', { dateRangeStart: day(t - 86_400_000), dateRangeEnd: day(t + 2 * 86_400_000) });
  if (rows(data.unavailable).length || data.truncated === true) throw new Error('not every entry could be read');
  return rows(data.events);
}
const entry = (events: Args[], data: Args) => events.find((e) => [e.id, e.uid].some((v) => str(v) && (v === data.id || v === data.url)));

const inDiary: Check = {
  look: async (a, data, read) => {
    const e = entry(await diary(read, data.start), data);
    if (!e || words(e.title) !== words(a.title ?? data.title) || !sameTime(e.start, data.start)) return null;
    const kept = [[a.location, e.location], [a.notes, e.description]].every(([asked, seen]) => asked === undefined || words(asked) === words(seen));
    return kept ? 'I read the entry back from your diary.' : null;
  },
};

const scheduled: Check = {
  look: async (_a, data, read) => {
    const list = rows((await see(read, 'list_scheduled_callbacks', { include_fired: true })).callbacks);
    return list.some((c) => c.name === data.name && c.status === 'pending' && sameTime(c.fireAt, data.fireAt)) ? 'I read it back from what is waiting to go off.' : null;
  },
};

const fileNamed = async (read: Read, name: string, id: unknown) => rows((await see(read, 'file_list', { prefix: name, limit: 200 })).files).some((f) => f.id === id && f.name === name);

const post = async (read: Read, id: unknown) => see(read, 'blog_get', { id: Number(id) });

const sent = (service: string): Check => ({
  look: async (_a, data) => {
    const number = str(data.messageId) || str(data.id);
    return number && data.sent !== false ? `${service} took it and gave back the number ${number}.` : null;
  },
});

const WISH_STATES = ['watching', 'paused', 'bought', 'dropped', 'delete'];
const wishes = async (read: Read) => rows((await see(read, 'wishlist_list', { includeSettled: true })).items);
const watches = async (read: Read) => rows((await see(read, 'event_monitor_list', {})).monitors);

const ON_OFF = ['light', 'switch', 'fan', 'input_boolean'];
/** What a home call should leave behind, or null when it leaves nothing that can be read. */
function homeState(a: Args): { state?: string; temperature?: number } | null {
  if (ON_OFF.includes(str(a.domain))) return a.service === 'turn_on' ? { state: 'on' } : a.service === 'turn_off' ? { state: 'off' } : null;
  if (a.domain === 'lock' && a.service === 'lock') return { state: 'locked' };
  const temperature = obj(a.data).temperature;
  return a.domain === 'climate' && a.service === 'set_temperature' && typeof temperature === 'number' ? { temperature } : null;
}

const flow = (read: Read, id: unknown) => see(read, 'workflow_inspect', { workflowId: str(id) });
const scheduleOf = (w: Args): Args | undefined => rows(w.schedules)[0];
/** The service tries what it builds and compares it with the request before it says yes. This is whether it is there, and on. */
const built: Check = {
  look: async (_a, data, read) => {
    if (obj(data.verification).passed === false) return null;
    const w = await flow(read, data.workflowId);
    const s = scheduleOf(w);
    if (!rows(w.nodes).length || (data.switchedOn === true && s && s.enabled !== true)) return null;
    return `It passed its test run, and I read it back. ${s ? str(s.inWords) : 'It runs when you start it'}.`;
  },
};
const timed: Check = {
  can: (a) => !!str(a.workflowId),
  look: async (a, _d, read) => {
    const s = scheduleOf(await flow(read, a.workflowId));
    if (!s || (typeof a.enabled === 'boolean' && s.enabled !== a.enabled)) return null;
    const want = obj(a.config);
    const has = obj(s.config);
    const cron = want.expression ?? want.cron;
    if (cron && words(cron) !== words(has.expression ?? has.cron)) return null;
    if (want.eventType && want.eventType !== has.eventType) return null;
    if (want.until && !str(has.until).startsWith(str(want.until).slice(0, 10))) return null;
    return `I read it back. ${str(s.inWords)}.`;
  },
};

const CHECKS: Record<string, Check> = {
  apple_calendar_create: inDiary,
  apple_calendar_update: inDiary,
  apple_calendar_delete: {
    look: async (_a, data, read) => (entry(await diary(read, data.start), data) ? null : 'I looked, and the entry has gone from your diary.'),
  },
  schedule_reply_at: scheduled,
  cancel_scheduled_callback: {
    look: async (_a, data, read) => {
      const list = rows((await see(read, 'list_scheduled_callbacks', { include_fired: true })).callbacks);
      return list.some((c) => c.name === data.name && c.status === 'pending') ? null : 'I looked, and it is no longer waiting to go off.';
    },
  },
  file_save: {
    look: async (_a, data, read) => ((await fileNamed(read, str(data.name), data.id)) ? `I found ${str(data.name)} among your files.` : null),
  },
  file_move: {
    look: async (_a, data, read) => {
      const moved = rows(data.moved);
      if (!moved.length || rows(data.failed).length) return null;
      for (const m of moved) if (!(await fileNamed(read, str(m.to), m.id))) return null;
      return moved.length === 1 ? `I found it at ${str(moved[0].to)}.` : `I found all ${moved.length} files under their new names.`;
    },
  },
  file_delete: {
    can: (a) => !!str(a.name),
    look: async (a, _d, read) => ((await fileNamed(read, str(a.name), a.id)) ? null : 'I looked, and the file has gone.'),
  },
  write_document: {
    look: async (_a, data) => {
      const [{ db }, { jkaiAttachments }, { eq }] = await Promise.all([import('$lib/db'), import('$lib/db/schema'), import('drizzle-orm')]);
      const t = jkaiAttachments;
      const [row] = await db.select({ name: t.originalName }).from(t).where(eq(t.id, str(data.attachmentId))).limit(1);
      return row && row.name === data.filename ? `I read ${row.name} back where it was saved.` : null;
    },
  },
  file_share_link: {
    look: async (a, data) => {
      const [{ db }, { fileShareTokens }, { and, eq, gt, isNull }] = await Promise.all([import('$lib/db'), import('$lib/db/schema'), import('drizzle-orm')]);
      const t = fileShareTokens;
      const [row] = await db.select({ id: t.id }).from(t).where(and(eq(t.fileId, str(a.fileId)), isNull(t.revokedAt), gt(t.createdAt, new Date(Date.now() - 600_000)))).limit(1);
      // The address is given once and kept nowhere else.
      return row ? `I found the new link in your list of shared files: ${str(data.url)}` : null;
    },
  },
  publish_page: {
    look: async (_a, data) => {
      const [{ getPublishedDir }, { readFile }, { join }] = await Promise.all([import('$lib/jkai/sandbox'), import('node:fs/promises'), import('node:path')]);
      const html = await readFile(join(getPublishedDir(), str(data.slug), 'index.html'), 'utf8');
      return html.length && Buffer.byteLength(html, 'utf8') === data.sizeBytes ? `I read the published page back at ${str(data.url)}.` : null;
    },
  },
  blog_create: {
    look: async (_a, data, read) => {
      const p = await post(read, data.id);
      return p.title === data.title && p.status === data.status ? `I read the post back: it is ${p.status === 'published' ? 'published' : 'a draft'}.` : null;
    },
  },
  blog_update: {
    // Put live by its number alone, he would be saying yes to words he has not been shown, and that can still change.
    can: (a) => a.status !== 'published' || !!str(a.content).trim(),
    look: async (a, _d, read) => {
      const p = await post(read, a.id);
      const tags = Array.isArray(p.tags) ? p.tags.map(String) : [];
      const tagged = !Array.isArray(a.tags) || a.tags.map(words).filter(Boolean).every((t) => tags.includes(t));
      return tagged && (['title', 'content', 'status'] as const).every((k) => !a[k] || p[k] === a[k]) ? 'I read the post back and it matches.' : null;
    },
  },
  blog_unpublish: { look: async (a, _d, read) => ((await post(read, a.id)).status === 'published' ? null : 'I read the post back: it is a draft again.') },
  gmail_modify_labels: {
    look: async (_a, data, read) => {
      const m = await see(read, 'gmail_get_message', { messageId: data.messageId, email: data.account });
      const has = Array.isArray(m.labelIds) ? m.labelIds.map(String) : null;
      if (!has) return null;
      const add = Array.isArray(data.add) ? data.add.map(String) : [];
      const remove = Array.isArray(data.remove) ? data.remove.map(String) : [];
      return add.every((l) => has.includes(l)) && !remove.some((l) => has.includes(l)) ? 'I read the labels back from the email.' : null;
    },
  },
  gmail_send: sent('Gmail'),
  gmail_reply: sent('Gmail'),
  whatsapp_send: sent('WhatsApp'),
  notify_owner: { look: async (_a, data) => (data.raised && str(data.id) ? `It is in your notifications, number ${str(data.id)}.` : null) },
  ha_call_service: {
    can: (a) => !!homeState(a) && typeof a.entity_id === 'string',
    look: async (a, _d, read) => {
      const want = homeState(a)!;
      // A lock or a heater takes a moment to say it has changed.
      for (let tries = 0; tries < 4; tries++) {
        if (tries) await new Promise((r) => setTimeout(r, 1500));
        const seen = await see(read, 'ha_query_state', { entity_id: a.entity_id });
        if (want.state && seen.state === want.state) return `I looked at ${str(a.entity_id)} and it is ${want.state}.`;
        if (!want.state && obj(seen.attributes).temperature === want.temperature) return `I looked, and it is set to ${want.temperature} degrees.`;
      }
      return null;
    },
  },
  wishlist_add: {
    look: async (_a, data, read) => ((await wishes(read)).some((i) => i.id === obj(data.item).id) ? 'I found it on your wish list.' : null),
  },
  wishlist_update: {
    can: (a) => WISH_STATES.includes(str(a.action)),
    look: async (a, _d, read) => {
      const item = (await wishes(read)).find((i) => i.id === a.id);
      if (a.action === 'delete') return item ? null : 'I looked, and it has gone from your wish list.';
      return item?.status === a.action ? `I read your wish list back: it is marked ${str(a.action)}.` : null;
    },
  },
  event_monitor_create: {
    look: async (_a, data, read) => ((await watches(read)).some((m) => m.id === obj(data.monitor).id) ? 'I found the new watch in the list.' : null),
  },
  event_monitor_remove: { look: async (a, _d, read) => ((await watches(read)).some((m) => m.id === a.id) ? null : 'I looked, and the watch has gone.') },
  needs_me_update: {
    can: (a) => a.op === 'add',
    look: async (a, data, read) => {
      const list = rows((await see(read, 'needs_me', { query: str(a.text).slice(0, 200) })).items);
      return list.some((i) => i.id === obj(data.item).id) ? 'I found it on your list.' : null;
    },
  },
  workflow_generate: built,
  workflow_finish: built,
  workflow_add_schedule: timed,
  workflow_update_schedule: timed,
  workflow_remove_schedule: {
    can: (a) => !!str(a.workflowId),
    look: async (a, _d, read) => (scheduleOf(await flow(read, a.workflowId)) ? null : 'I looked, and it now runs only when you start it.'),
  },
  workflow_delete: {
    can: (a) => !!str(a.id),
    look: async (a, _d, read) => {
      const r = await read('workflow_inspect', { workflowId: a.id });
      if (!r.success && !/not found/i.test(r.error ?? '')) throw new Error(r.error ?? 'it could not be read');
      return r.success ? null : 'I looked, and the workflow has gone.';
    },
  },
  monitor_create: {
    look: async (_a, data, read) => {
      const m = rows((await see(read, 'monitor_list', {})).monitors).find((x) => x.workflowId === data.workflowId);
      return m?.enabled === true ? `It passed its test run, and I found it among your watches. ${timingWords({ cron: m.cron })}.` : null;
    },
  },
  intel_delete: {
    look: async (a, _d, read) => (JSON.stringify(await see(read, 'intel_find', { query: str(a.name) })).includes(str(a.id)) ? null : 'I looked, and it has gone from what jkai knows.'),
  },
};

export const canProve = (tool: string, args?: Args): boolean => Object.hasOwn(CHECKS, tool) && (!args || (CHECKS[tool].can?.(args) ?? true));

export async function prove(tool: string, args: Args, result: ToolResult, read: Read): Promise<Proof> {
  if (!canProve(tool, args)) return { ok: false, said: 'There is no way to check this.' };
  try {
    const said = await CHECKS[tool].look(args, obj(result.data), read);
    return said ? { ok: true, said } : { ok: false, said: 'I looked afterwards and could not see that it had happened.' };
  } catch (err) {
    console.error(`[brain] could not check ${tool}:`, err instanceof Error ? err.message : err);
    return { ok: false, said: 'I could not look afterwards to see whether it had happened.' };
  }
}
