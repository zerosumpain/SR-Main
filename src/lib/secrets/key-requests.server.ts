// src/lib/secrets/key-requests.server.ts
//
// Where a key the owner types into jkai's private form is stored, and the turn
// that asked for it told.
//
// The chat runs in SR-Jkai-Core and holds the turn open; the form was authored
// here (`request_credential`, `update_credential`) and comes back here. What
// joins them is the gate's row in `jkai_gates`: Core writes the question into
// it, this answers it, and Core hands the answer to the waiting turn within a
// second (`pollRelayedAnswers`). So a key can be saved from any screen and by
// any process, and a restart in between loses nothing.
//
// The key itself goes one way: request body → `api_secrets`, encrypted. It is
// in no return value, no error and no log line in this file. The gate's answer
// says only that something was stored, and under which handle.

import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { apiSecrets, jkaiGates, jkaiTurns } from '$lib/db/schema';
import {
  amendSecretValueFields,
  getSecretMeta,
  normaliseHandle,
  rotateSecretValue,
  updateSecretBinding,
  upsertSecret,
  type SecretMeta,
} from './registry';
import {
  coerceAsk,
  CredentialSpecError,
  existingSecret,
  planForCreate,
  planForUpdate,
  sameBinding,
  type CreatePlan,
  type CreateWrite,
  type SecretRequestEvent,
  type SecretUpdateEvent,
  type UpdatePlan,
} from './credential-requests';
import { bindingAfterConfirmation, resolveCreateInput } from './credential-input';
import { normaliseHost } from './host-match';
import { ALLOW_HOST_PREFIX, formForRequest, HOST_FIELD, typedFields } from './key-form';

/** Which screen answered, for the gate's row. */
export type KeyAnswerer = 'main:web' | 'main:phone';

export type KeyAnswer =
  | { ok: true; handle: string | null; text: string }
  | { ok: false; status: 400 | 404 | 409 | 500; error: string };

/** Every sentence an answer can carry, bar the ones that name an empty box. */
const SAY = {
  missing: 'That request is not there any more. Ask jkai to ask again.',
  closed: 'That request has closed. Ask jkai again and it will open a new form.',
  saved: 'This was already saved, so what you typed just now was not used.',
  refused: 'This was already turned down. Ask jkai again if you have changed your mind.',
  moved: 'Something about this key has changed since the form opened, so nothing was saved. Ask jkai to ask again.',
  taken: 'There is already a key stored under that name, and this form only adds new ones. Ask jkai to change that one instead.',
  nothing: 'Fill in at least one box.',
  noHost: 'Type the address to allow it, or close this to leave the key as it is.',
  failed: 'It could not be saved just now. Try again in a minute.',
} as const;

const refuse = (status: 400 | 404 | 409 | 500, error: string): KeyAnswer => ({ ok: false, status, error });

/**
 * A failure, for the log. Only what KIND it was: a database error's text
 * carries the query and everything in it, and a registry error may quote what
 * was typed.
 */
export function failureKind(err: unknown): string {
  const code = (err as { cause?: { code?: unknown } } | null)?.cause?.code ?? (err as { code?: unknown } | null)?.code;
  const name = err instanceof Error ? err.constructor.name : typeof err;
  return typeof code === 'string' && /^[A-Z0-9_]{1,40}$/.test(code) ? `${name} ${code}` : name;
}

interface OpenRequest {
  payload: Record<string, unknown>;
  openedAt: Date;
}

/** The request, if it is this turn's, the owner's, unanswered, and the turn is still waiting. */
async function openRequest(jobId: string, requestId: string): Promise<OpenRequest | KeyAnswer> {
  const [row] = await db
    .select({
      kind: jkaiGates.kind,
      principalId: jkaiGates.principalId,
      payload: jkaiGates.payload,
      openedAt: jkaiGates.openedAt,
      answeredAt: jkaiGates.answeredAt,
      answer: jkaiGates.answer,
      turnPrincipalId: jkaiTurns.principalId,
      turnStatus: jkaiTurns.status,
    })
    .from(jkaiGates)
    .innerJoin(jkaiTurns, eq(jkaiTurns.jobId, jkaiGates.jobId))
    .where(and(eq(jkaiGates.jobId, jobId), eq(jkaiGates.gateKey, `secret:${requestId}`)))
    .limit(1);

  // A member's turn cannot ask for a key, so one that did is treated as absent.
  if (!row || row.kind !== 'secret_request' || row.principalId !== 'owner' || row.turnPrincipalId !== 'owner') {
    return refuse(404, SAY.missing);
  }
  if (row.answeredAt) return refuse(409, row.answer?.stored === true ? SAY.saved : SAY.refused);
  if (row.turnStatus !== 'running' && row.turnStatus !== 'gated') return refuse(409, SAY.closed);
  return { payload: row.payload ?? {}, openedAt: row.openedAt };
}

/**
 * Answer the gate for the turn that is waiting on it. False when nobody is any
 * more: answered on another screen, or the turn ended while the key was typed.
 *
 * `consumed_at` stays null, because that is how Core knows this is one it has
 * not handed over yet.
 */
async function answerGate(jobId: string, requestId: string, by: KeyAnswerer, answer: { stored: boolean; handle?: string }): Promise<boolean> {
  const done = await db
    .update(jkaiGates)
    .set({ answeredAt: sql`now()`, answer: { type: 'secret_ack', requestId, ...answer }, answeredBy: by })
    .where(
      and(
        eq(jkaiGates.jobId, jobId),
        eq(jkaiGates.gateKey, `secret:${requestId}`),
        isNull(jkaiGates.answeredAt),
        sql`exists (select 1 from ${jkaiTurns} where ${jkaiTurns.jobId} = ${jobId} and ${jkaiTurns.status} in ('running', 'gated'))`,
      ),
    )
    .returning({ jobId: jkaiGates.jobId });
  return done.length > 0;
}

/**
 * Write a new credential and the rows that go with it.
 *
 * The plan supplies the handle, source, injection, methods and path scoping.
 * The form supplies the values and, only where the plan says so, the hostname
 * (`resolveCreateInput`). A model's suggestion on its own writes nothing.
 */
export async function writeNewCredential(
  plan: CreateWrite,
  typed: { value?: unknown; fields?: unknown; host?: unknown },
): Promise<SecretMeta> {
  const { value, allowedHosts } = resolveCreateInput(plan, typed);

  const meta = await upsertSecret({
    handle: plan.handle,
    label: plan.label,
    source: plan.source,
    value,
    refKey: plan.refKey,
    injection: plan.injection,
    allowedHosts,
    allowedPathPrefixes: plan.allowedPathPrefixes,
    allowedMethods: plan.allowedMethods,
    notes: plan.notes,
  });

  // Companion rows carry no value of their own — a `ref` row's value is minted
  // at call time from the vault row just written.
  for (const c of plan.companions) {
    await upsertSecret({
      handle: c.handle,
      label: `${plan.label} (token)`,
      source: c.source,
      refKey: c.refKey,
      injection: c.injection,
      allowedHosts: c.allowedHosts,
      allowedPathPrefixes: c.allowedPathPrefixes ?? [],
      allowedMethods: c.allowedMethods,
      notes: c.notes,
    });
  }
  return meta;
}

/**
 * Whether a credential of this name was there before the form opened. One
 * written since is this form's own earlier try, whose answer was lost on the way.
 *
 * Compared inside the database: `created_at` has no zone, so it means whatever
 * the server's own zone says it means.
 */
async function existedBefore(handle: string, openedAt: Date): Promise<boolean> {
  const rows = await db
    .select({ handle: apiSecrets.handle })
    .from(apiSecrets)
    .where(
      and(
        eq(apiSecrets.handle, normaliseHandle(handle)),
        sql`${apiSecrets.createdAt} at time zone current_setting('TimeZone') < ${openedAt.toISOString()}::timestamptz`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** The plan this request describes, built again from the catalogue, or why it no longer stands. */
async function rebuild(
  request: OpenRequest,
  requestId: string,
): Promise<{ kind: 'create'; plan: CreatePlan } | { kind: 'update'; plan: UpdatePlan } | KeyAnswer> {
  const ask = coerceAsk(request.payload.ask);
  if (!ask) return refuse(409, SAY.moved);

  if (ask.kind === 'create') {
    let plan: CreatePlan | null;
    try {
      plan = planForCreate(ask, requestId);
    } catch (err) {
      if (err instanceof CredentialSpecError) return refuse(409, SAY.moved);
      throw err;
    }
    if (!plan || !sameBinding(request.payload, plan.event)) return refuse(409, SAY.moved);
    if (await existedBefore(plan.write.handle, request.openedAt)) return refuse(409, SAY.taken);
    return { kind: 'create', plan };
  }

  const meta = await getSecretMeta(ask.handle);
  if (!meta || (meta.source === 'ref' && ask.change === 'value')) return refuse(409, SAY.moved);
  const plan = planForUpdate(ask, requestId, existingSecret(meta));
  if (!sameBinding(request.payload, plan.event)) return refuse(409, SAY.moved);
  return { kind: 'update', plan };
}

/** Write what the plan says with what was typed. Returns the handle, or why not. */
async function write(
  built: { kind: 'create'; plan: CreatePlan } | { kind: 'update'; plan: UpdatePlan },
  fields: Record<string, string>,
): Promise<string | KeyAnswer> {
  if (built.kind === 'create') {
    const { [HOST_FIELD]: host, ...values } = fields;
    return (await writeNewCredential(built.plan.write, { fields: values, host })).handle;
  }

  const w = built.plan.write;
  if (w.mode === 'rebind') {
    const confirmed = Object.entries(fields)
      .filter(([name]) => name.startsWith(ALLOW_HOST_PREFIX))
      .map(([, typed]) => typed);
    const binding = bindingAfterConfirmation(w, confirmed);
    // Every host it asked for went untyped, and nothing else would change: that
    // is a no, and saving it as a yes would tell jkai it had been allowed. So is
    // a swap of the only host for one nobody typed, which would leave it none.
    const change = built.plan.event.change;
    const onlyHosts =
      !!change && change.removedHosts.length + change.addedMethods.length + change.removedMethods.length +
        change.addedPathPrefixes.length + change.removedPathPrefixes.length === 0;
    const kept = new Set(binding.allowedHosts.map(normaliseHost));
    const noneTyped = w.requiresTypedHosts.length > 0 && !w.requiresTypedHosts.some((h) => kept.has(normaliseHost(h)));
    if (kept.size === 0 || (onlyHosts && noneTyped)) return refuse(400, SAY.noHost);
    return (await updateSecretBinding(w.handle, binding)).handle;
  }
  if (w.mode === 'amend') {
    const patch = Object.fromEntries(Object.entries(fields).filter(([name]) => w.allowedFieldKeys.includes(name)));
    if (Object.keys(patch).length === 0) return refuse(400, SAY.nothing);
    return (await amendSecretValueFields(w.handle, patch)).handle;
  }
  return (await rotateSecretValue(w.handle, fields[w.allowedFieldKeys[0]] ?? '')).handle;
}

const isAnswer = (x: unknown): x is KeyAnswer => !!x && typeof x === 'object' && 'ok' in x;

/**
 * Store what the owner typed and let the turn carry on.
 *
 * Never throws and never repeats what was typed, whatever goes wrong.
 */
export async function saveRequestedKey(
  input: { jobId: string; requestId: string; fields: unknown },
  by: KeyAnswerer,
): Promise<KeyAnswer> {
  const { jobId, requestId } = input;
  try {
    const request = await openRequest(jobId, requestId);
    if (isAnswer(request)) return request;
    const built = await rebuild(request, requestId);
    if (isAnswer(built)) return built;
    const event: SecretRequestEvent | SecretUpdateEvent = built.plan.event;
    const typed = typedFields(formForRequest(event, jobId), input.fields);
    if (!typed.ok) return refuse(400, typed.error);

    const handle = await write(built, typed.fields);
    if (isAnswer(handle)) return handle;

    const waiting = await answerGate(jobId, requestId, by, { stored: true, handle });
    return {
      ok: true,
      handle,
      text: waiting ? 'Saved. jkai is carrying on.' : 'Saved, but that chat had already finished. Ask jkai again and it can use it.',
    };
  } catch (err) {
    // The one kind of error written for the owner to read, and written not to
    // quote him. Anything else is a fixed sentence here and a word in the log.
    if (err instanceof CredentialSpecError) return refuse(400, err.message);
    console.error(`[keys] a requested key could not be saved (${failureKind(err)})`);
    return refuse(500, SAY.failed);
  }
}

/** Say no, or not now. The turn carries on knowing only that. */
export async function refuseRequestedKey(input: { jobId: string; requestId: string }, by: KeyAnswerer): Promise<KeyAnswer> {
  const { jobId, requestId } = input;
  try {
    const request = await openRequest(jobId, requestId);
    if (isAnswer(request)) return request;
    if (!(await answerGate(jobId, requestId, by, { stored: false }))) return refuse(409, SAY.closed);
    return { ok: true, handle: null, text: 'Turned down. jkai is carrying on without it.' };
  } catch (err) {
    console.error(`[keys] a key request could not be turned down (${failureKind(err)})`);
    return refuse(500, 'That did not go through. Try again.');
  }
}
