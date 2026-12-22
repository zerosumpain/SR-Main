// src/lib/secrets/key-form.ts
//
// The private form, as one shape for every screen that shows it: the chat's
// dialog on the website, the sheet in the iPhone app, the app's "Waiting on
// you" list and a connection that needs its password again.
//
// `KeyAsk` in SR-AppleApp decodes exactly this, so a name changed here is an
// app that shows nothing. Pure, and with no field that could hold a stored key:
// `value` starts a box off with an ADDRESS jkai suggested and never anything else.

import type { BindingChange } from './registry';
import type { CredentialAsk, SecretRequestEvent, SecretUpdateEvent } from './credential-requests';

export interface KeyFormField {
  /** What the answer calls this box. */
  name: string;
  label: string;
  /** Masked while it is typed. */
  secret: boolean;
  /** One line on where to find it, or what to do. */
  hint?: string;
  /** Blank is allowed. */
  optional?: boolean;
  value?: string;
}

export interface KeyForm {
  id: string;
  title: string;
  /** Why it is being asked for, in the asker's words. */
  why?: string;
  /** The host or service the key is for. */
  where?: string;
  fields: KeyFormField[];
  note?: string;
  /** The page the owner gets these values from. */
  link?: string;
  /** The turn that is waiting, and which of its questions this is. */
  jobId?: string;
  requestId?: string;
  /** Or the connection this repairs. */
  connection?: string;
}

/**
 * The box for a host the owner confirms. Field keys are `[a-z0-9_]`, so neither
 * name can be one: a service may well issue a value it calls `host`.
 */
export const HOST_FIELD = 'bind:host';
export const ALLOW_HOST_PREFIX = 'allow:';

/** `a`, `a and b`, `a, b and c`. */
export function sentenceList(items: string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const READS = new Set(['GET', 'HEAD']);
/** What the HTTP methods let a key do, for somebody who does not think in methods. */
function may(methods: string[]): string {
  return methods.every((m) => READS.has(m.toUpperCase())) ? 'read' : 'read and send';
}

/** A change of binding, in plain words. */
export function describeChange(change: BindingChange, proposed: { pathPrefixes: string[] }): string {
  const said: string[] = [];
  if (change.addedHosts.length) said.push(`Lets this key go to ${sentenceList(change.addedHosts)}.`);
  if (change.removedHosts.length) said.push(`Stops it going to ${sentenceList(change.removedHosts)}.`);
  const sends = change.addedMethods.filter((m) => !READS.has(m.toUpperCase()));
  if (sends.length) said.push(`Lets it send and change things there, not only read (${sentenceList(sends)}).`);
  if (change.removedMethods.length) said.push(`Stops ${sentenceList(change.removedMethods)} requests.`);
  if (change.addedPathPrefixes.length) said.push(`Allows ${sentenceList(change.addedPathPrefixes)}.`);
  if (change.removedPathPrefixes.length) {
    said.push(
      proposed.pathPrefixes.length
        ? `No longer covers ${sentenceList(change.removedPathPrefixes)}.`
        : 'It would no longer be held to part of that address.',
    );
  }
  return said.join(' ') || 'Nothing about where it goes would change.';
}

const some = (s: string | undefined | null): string | undefined => {
  const t = (s ?? '').trim();
  return t || undefined;
};

/** Leave out what is not there, so the JSON the app reads has no empty strings in it. */
const tidy = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

function boxes(event: SecretRequestEvent | SecretUpdateEvent): KeyFormField[] {
  return event.fields.map((f) =>
    tidy({
      name: f.key,
      label: f.label,
      secret: f.type !== 'text',
      // The form says this once, for every box.
      hint: some(f.help?.replace(/\s*Leave blank to keep the current value\.$/, '')) ?? some(f.placeholder),
      optional: f.required ? undefined : true,
    }),
  );
}

/** The form for a key jkai asked for, or for a change to one it already uses. */
export function formForRequest(event: SecretRequestEvent | SecretUpdateEvent, jobId?: string): KeyForm {
  const common = { id: event.requestId, why: some(event.reason), link: some(event.helpUrl), requestId: event.requestId, jobId };

  if (!('kind' in event)) {
    const d = event.destination;
    const fields = boxes(event);
    if (d.hostEditable) {
      fields.push(
        tidy({
          name: HOST_FIELD,
          label: 'Only ever send it to',
          secret: false,
          hint: "Check this is the service's own address. The key cannot go anywhere else.",
          value: some(d.hosts[0]),
        }),
      );
    }
    return tidy({
      ...common,
      title: `Key for ${event.title}`,
      // An address still to be confirmed is a box, not a fact about the key.
      where: d.hostEditable ? undefined : some(d.hosts.join(', ')),
      fields,
      note: d.storeOnly
        ? 'Kept for the site to use. jkai never sees it.'
        : `jkai can use it to ${may(d.methods)} ${d.hostEditable ? 'at the address below' : 'there'}, and never sees it.`,
    });
  }

  if (event.mode === 'rebind') {
    const proposed = event.proposed ?? { hosts: event.current.hosts, methods: event.current.methods, pathPrefixes: event.current.pathPrefixes };
    return tidy({
      ...common,
      title: `Change what the ${event.title} key can reach`,
      where: some(event.current.hosts.join(', ')),
      fields: event.requiresTypedHosts.map((host) => ({
        name: `${ALLOW_HOST_PREFIX}${host}`,
        label: `Type ${host} to allow it`,
        secret: false,
        hint: 'Leave it empty to keep the key away from there.',
        optional: true,
      })),
      note: event.change ? describeChange(event.change, proposed) : undefined,
    });
  }

  return tidy({
    ...common,
    title: `New key for ${event.title}`,
    where: some(event.current.hosts.join(', ')),
    fields: boxes(event),
    note: event.mode === 'amend' ? 'Leave a box empty to keep what is stored.' : 'This takes the place of the one stored now.',
  });
}

/**
 * What a tool hands the chat so it can stop the turn and show the form: the
 * `secret_request` frame, less its type. Core publishes it as it stands and
 * keeps it on the gate's row, which is where the save reads `ask` back.
 */
export type KeyRequest = (SecretRequestEvent | SecretUpdateEvent) & { ask: CredentialAsk; form: KeyForm };

export function keyRequest(event: SecretRequestEvent | SecretUpdateEvent, ask: CredentialAsk, jobId: string): KeyRequest {
  return { ...event, ask, form: formForRequest(event, jobId) };
}

/** Longer than any key, and short enough that a pasted file is refused. */
export const MAX_TYPED = 16_384;

export type TypedFields = { ok: true; fields: Record<string, string> } | { ok: false; error: string };

/**
 * What was typed, checked against the boxes this form has. Every sentence is
 * fixed or names a box: none repeats what was typed into it.
 */
export function typedFields(form: KeyForm, raw: unknown): TypedFields {
  const given = raw === undefined || raw === null ? {} : raw;
  if (typeof given !== 'object' || Array.isArray(given)) return { ok: false, error: 'That answer could not be read.' };
  const known = new Map(form.fields.map((f) => [f.name, f]));
  const fields: Record<string, string> = {};
  for (const [name, value] of Object.entries(given as Record<string, unknown>)) {
    if (!known.has(name)) return { ok: false, error: 'This form has changed since it opened. Close it and open it again.' };
    if (typeof value !== 'string') return { ok: false, error: 'That answer could not be read.' };
    const typed = value.trim();
    if (typed.length > MAX_TYPED) return { ok: false, error: `${known.get(name)!.label} is too long.` };
    if (typed) fields[name] = typed;
  }
  const empty = form.fields.filter((f) => !f.optional && !fields[f.name]).map((f) => f.label);
  if (empty.length) return { ok: false, error: `Fill in ${sentenceList(empty)}.` };
  return { ok: true, fields };
}
