// src/lib/brain/undo.ts
//
// The call that takes a change back, worked out from what was asked and what
// came back, for the tools that truly have one. Anything that cannot be told for
// certain from those two gets none. PURE.

export interface Undo {
  tool: string;
  args: Record<string, unknown>;
  label: string;
}

type Bag = Record<string, unknown>;
const bag = (v: unknown): Bag => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Bag) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Things that are only ever on or off. */
const SWITCHED = new Set(['light', 'switch', 'fan', 'input_boolean']);

/**
 * Home Assistant answers with the states that changed. So a plain on or off whose
 * one entity comes back newly so was the other way before; anything else is not
 * known, and gets no undo.
 */
function house(args: Bag, data: unknown): Undo | null {
  const id = str(args.entity_id) || str(args.entityId);
  const domain = str(args.domain);
  const service = str(args.service);
  const kind = id.split('.')[0];
  if (!id || id.includes(',') || !SWITCHED.has(kind) || (domain !== kind && domain !== 'homeassistant')) return null;
  if ((service !== 'turn_on' && service !== 'turn_off') || Object.keys(bag(args.data)).length) return null;
  const after = list(data).map(bag).find((s) => s.entity_id === id);
  if (!after || after.state !== (service === 'turn_on' ? 'on' : 'off')) return null;
  // Changed in itself, not only in how bright it is.
  if (!after.last_changed || after.last_changed !== after.last_updated) return null;
  const back = service === 'turn_on' ? 'turn_off' : 'turn_on';
  return { tool: 'ha_call_service', args: { domain, service: back, entity_id: id }, label: service === 'turn_on' ? 'Turn it off again' : 'Turn it back on' };
}

const scheduled = (_args: Bag, data: unknown): Undo | null => {
  const d = bag(data);
  // Its name can be used again once it has gone off, so the time says which one is meant.
  const at = d.fireAt instanceof Date ? d.fireAt.toISOString() : str(d.fireAt);
  // One that replaced another cannot put the other back.
  return str(d.name) && at && d.updated === false ? { tool: 'cancel_scheduled_callback', args: { name: d.name, fire_at_iso: at }, label: 'Cancel it' } : null;
};

const BY_TOOL: Record<string, (args: Bag, data: unknown) => Undo | null> = {
  apple_calendar_create: (args, data) => {
    const d = bag(data);
    const url = str(d.url);
    if (d.duplicate || !url.startsWith('http') || !str(args.calendar)) return null;
    return {
      tool: 'apple_calendar_delete',
      args: { calendar: args.calendar, eventId: url, ...(args.credentialId ? { credentialId: args.credentialId } : {}) },
      label: 'Take it out of the diary',
    };
  },
  apple_calendar_update: (args, data) => {
    const d = bag(data);
    const before = bag(d.before);
    if (!str(d.id) || !str(args.calendar) || !Object.keys(before).length) return null;
    const back: Bag = {};
    for (const k of ['title', 'location', 'notes']) {
      if (args[k] === undefined) continue;
      // An empty value is taken as not given on the way to the tool, so words that were not there cannot be cleared again.
      if (!str(before[k]).trim()) return null;
      back[k] = before[k];
    }
    if (['start', 'end', 'allDayStart', 'allDayEnd'].some((k) => args[k] !== undefined)) {
      for (const k of ['start', 'end', 'allDayStart', 'allDayEnd']) if (before[k]) back[k] = before[k];
      if (!back.start && !back.allDayStart) return null;
    }
    if (!Object.keys(back).length) return null;
    return {
      tool: 'apple_calendar_update',
      args: { calendar: args.calendar, eventId: d.id, ...(args.credentialId ? { credentialId: args.credentialId } : {}), ...back },
      label: 'Put the diary entry back',
    };
  },
  schedule_reply_at: scheduled,
  schedule_tool_call_at: scheduled,
  schedule_orchestrator_turn_at: scheduled,
  followup_schedule: (_args, data) => {
    const id = str(bag(data).followUpId);
    return id ? { tool: 'followup_cancel', args: { id }, label: 'Cancel the follow-up' } : null;
  },
  event_monitor_create: (_args, data) => {
    const id = str(bag(bag(data).monitor).id);
    return id ? { tool: 'event_monitor_remove', args: { id }, label: 'Stop watching for it' } : null;
  },
  wishlist_add: (_args, data) => {
    const id = str(bag(bag(data).item).id);
    return id ? { tool: 'wishlist_update', args: { id, action: 'dropped' }, label: 'Take it off the wish list' } : null;
  },
  ha_call_service: house,
  file_move: (_args, data) => {
    const d = bag(data);
    const back = list(d.undo).map(bag);
    if (back.length === 1) return { tool: 'file_move', args: back[0], label: 'Move it back' };
    // One call takes one folder, so several go back together only if they came from one.
    if (!back.length || !back.every((b) => b.folder === back[0].folder)) return null;
    return { tool: 'file_move', args: { ids: back.flatMap((b) => list(b.ids)), folder: back[0].folder }, label: 'Move them back' };
  },
  gmail_modify_labels: (args, data) => {
    const d = bag(data);
    // What really changed, not what was asked: a label already there must stay.
    const add = list(bag(d.changed).remove);
    const remove = list(bag(d.changed).add);
    if (!add.length && !remove.length) return null;
    return {
      tool: 'gmail_modify_labels',
      args: { messageId: d.messageId, add, remove, ...(d.account ? { email: d.account } : args.accountId ? { accountId: args.accountId } : {}) },
      label: 'Put the labels back',
    };
  },
  needs_me_update: (args) => {
    const id = str(args.id);
    if (!id) return null;
    if (args.op === 'done') return { tool: 'needs_me_update', args: { op: 'undo', id }, label: 'Put it back on the list' };
    if (args.op === 'snooze') return { tool: 'needs_me_update', args: { op: 'unsnooze', id }, label: 'Bring it back' };
    return null;
  },
};

/**
 * SR-Workflows works out how to take back a change it made, since only it knows
 * how things stood before. Taken only in the shape it is known to give.
 */
const FLOW_BACK = new Set(['workflow_update_schedule', 'workflow_add_schedule', 'workflow_remove_schedule', 'workflow_amend']);
function flow(data: unknown): Undo | null {
  const d = bag(data);
  const u = bag(d.undo);
  const args = bag(u.args);
  if (!FLOW_BACK.has(str(u.tool)) || !str(u.label) || !str(args.workflowId) || (d.workflowId && d.workflowId !== args.workflowId)) return null;
  return { tool: str(u.tool), args, label: str(u.label) };
}
/** A watch is a workflow, so stopping it is switching that off. */
const watch = (data: unknown): Undo | null => {
  const d = bag(data);
  return str(d.workflowId) && d.on === true
    ? { tool: 'workflow_update_schedule', args: { workflowId: d.workflowId, enabled: false, reason: 'Taken back.', hisWords: 'Undo' }, label: 'Stop watching' }
    : null;
};

/** The workflow a call made or changed, for the record. */
export const flowOf = (tool: string, data: unknown): string | null => (tool.startsWith('workflow_') || tool === 'monitor_create' ? str(bag(data).workflowId) || null : null);

/** Whether a call like this one can be taken back. A plan's bounded step may only make ones that can. */
export function hasUndo(tool: string, args: Bag): boolean {
  if (tool === 'ha_call_service') return SWITCHED.has(str(args.domain)) && (args.service === 'turn_on' || args.service === 'turn_off') && !Object.keys(bag(args.data)).length;
  if (tool === 'needs_me_update') return args.op === 'done' || args.op === 'snooze';
  return Object.hasOwn(BY_TOOL, tool);
}

export function undoFor(tool: string, args: Record<string, unknown>, result: { success: boolean; data?: unknown; error?: string }): Undo | null {
  if (!result?.success) return null;
  if (tool.startsWith('workflow_')) return flow(result.data);
  if (tool === 'monitor_create') return watch(result.data);
  return BY_TOOL[tool]?.(args, result.data) ?? null;
}
