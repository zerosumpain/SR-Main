import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isOwnerEmail } from '$lib/server/access';
import {
  deleteSecret,
  listRefSources,
  listSecrets,
  upsertSecret,
  SecretError,
  type SecretInjection,
  type SecretSource,
} from '$lib/secrets/registry';
import {
  buildCreatePlan,
  CREDENTIAL_REQUEST_SPECS,
  CredentialSpecError,
} from '$lib/secrets/credential-requests';
import { failureKind, refuseRequestedKey, saveRequestedKey, writeNewCredential } from '$lib/secrets/key-requests.server';

// There is deliberately NO endpoint that returns a secret value — not even for
// the owner, not even write-then-read. `listSecrets` returns SecretMeta, which
// has no value field, so "the admin UI leaked the key" is not a mistake this
// surface can make. Values are entered write-only and only ever leave the
// process attached to an outbound request to an owner-allowed host.
//
// MUTATIONS RE-CHECK THE OWNER SESSION HERE, deliberately not relying on
// hooks.server.ts. On homeserv `AUTH_BYPASS=1` short-circuits the auth handle
// for any private/loopback client address BEFORE any session check, so a
// cookieless `curl http://127.0.0.1:5173/api/admin/apis/secrets` returns 200 —
// verified. Anything that can make a loopback request in the site's own
// environment (notably `terminal`/`execute_code`, which an agent may reach
// for) could otherwise rebind a credential's allowedHosts to its own host and
// then read it back through a normal api_call. Host binding is the whole
// security property, so the route that edits a binding cannot inherit an
// auth bypass. Reads stay bypass-friendly: they expose metadata only.

async function requireOwner(locals: App.Locals): Promise<Response | null> {
  const session = await locals.auth();
  const email = session?.user?.email;
  if (!email || !isOwnerEmail(email)) {
    return json(
      {
        error:
          'Changing a credential requires a signed-in owner session. The homeserv LAN auth bypass does not grant it — ' +
          'sign in at /login and retry. (Host bindings are the security boundary for keys jkai can use but not read.)',
      },
      { status: 403 },
    );
  }
  return null;
}

function errResponse(err: unknown) {
  // Both are "the owner can fix this by typing something different", so both
  // report as a 400 with the message unchanged — the modal renders it verbatim.
  if (err instanceof SecretError || err instanceof CredentialSpecError) {
    return json({ error: err.message }, { status: 400 });
  }
  // Not the message: a database error's text is the whole query with its values,
  // which here means a credential's last four characters and its ciphertext.
  console.error(`[keys] the credential register failed (${failureKind(err)})`);
  return json({ error: 'That did not work just now. Try again in a minute.' }, { status: 500 });
}

/** GET — registered secrets (metadata only) + the ref sources available. */
export const GET: RequestHandler = async () => {
  try {
    return json({ secrets: await listSecrets(), refSources: listRefSources() });
  } catch (err) {
    return errResponse(err);
  }
};

/**
 * POST { handle, label?, source, value?, refKey?, injection, allowedHosts,
 *        allowedPathPrefixes?, allowedMethods?, notes? }
 * Create or update. On update, omitting `value` keeps the stored one.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
  const denied = await requireOwner(locals);
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON' }, { status: 400 });
  }

  // The chat's private form. It sends which question this answers and what was
  // typed into its boxes, and nothing about where a key may go: the write is
  // built again here from the question's own row (`key-requests.server`), which
  // also tells the turn that is waiting. The reply is a sentence and a handle.
  // It never carries the credential's metadata, whose `hint` is the last four
  // characters of what was just typed.
  if (body.requestId !== undefined) {
    const allowed = new Set(['jobId', 'requestId', 'fields', 'refuse']);
    if (typeof body.requestId !== 'string' || typeof body.jobId !== 'string' || Object.keys(body).some((k) => !allowed.has(k))) {
      return json({ error: 'That form is out of date. Reload the page and try again.' }, { status: 400 });
    }
    const which = { jobId: body.jobId, requestId: body.requestId };
    const answer =
      body.refuse === true
        ? await refuseRequestedKey(which, 'main:web')
        : await saveRequestedKey({ ...which, fields: body.fields }, 'main:web');
    return answer.ok ? json({ ok: true, handle: answer.handle, text: answer.text }) : json({ error: answer.error }, { status: answer.status });
  }

  // Quick-add from /admin/connections/credentials. Same catalogue, same server-authored write as
  // the chat's form — the owner is typing directly into the admin page, so there
  // is no waiting turn, and the provider key names the spec instead. `custom` is
  // deliberately not reachable here: it has no binding of its own, and the
  // generic form below already expresses anything it could.
  if (typeof body.provider === 'string') {
    const allowed = new Set(['provider', 'value', 'fields']);
    const extra = Object.keys(body).filter((k) => !allowed.has(k));
    if (extra.length) {
      return json(
        { error: `a catalogue credential accepts only ${[...allowed].join(', ')} — got unexpected ${extra.join(', ')}` },
        { status: 400 },
      );
    }
    const spec = CREDENTIAL_REQUEST_SPECS[body.provider];
    if (!spec) {
      return json(
        {
          error:
            `unknown provider "${body.provider}" — the quick-add form only writes catalogued providers ` +
            `(${Object.keys(CREDENTIAL_REQUEST_SPECS).join(', ')}). Use the form below for anything else.`,
        },
        { status: 400 },
      );
    }
    try {
      const { write } = buildCreatePlan({ requestId: 'admin-quick-add', spec, reason: '' });
      return json({ secret: await writeNewCredential(write, body) });
    } catch (err) {
      return errResponse(err);
    }
  }

  try {
    const meta = await upsertSecret({
      handle: String(body.handle ?? ''),
      label: typeof body.label === 'string' ? body.label : undefined,
      source: String(body.source ?? 'vault') as SecretSource,
      value: typeof body.value === 'string' ? body.value : undefined,
      refKey: typeof body.refKey === 'string' ? body.refKey : undefined,
      injection: body.injection as SecretInjection,
      allowedHosts: Array.isArray(body.allowedHosts) ? (body.allowedHosts as string[]) : [],
      allowedPathPrefixes: Array.isArray(body.allowedPathPrefixes)
        ? (body.allowedPathPrefixes as string[])
        : [],
      allowedMethods: Array.isArray(body.allowedMethods) ? (body.allowedMethods as string[]) : [],
      notes: typeof body.notes === 'string' ? body.notes : undefined,
    });
    return json({ secret: meta });
  } catch (err) {
    return errResponse(err);
  }
};

/** DELETE ?handle=… — remove a secret. Catalogue entries referencing it then fail closed. */
export const DELETE: RequestHandler = async ({ url, locals }) => {
  const denied = await requireOwner(locals);
  if (denied) return denied;

  const handle = url.searchParams.get('handle') ?? '';
  if (!handle) return json({ error: 'handle is required' }, { status: 400 });
  try {
    const deleted = await deleteSecret(handle);
    if (!deleted) return json({ error: `no secret "${handle}"` }, { status: 404 });
    return json({ deleted: true });
  } catch (err) {
    return errResponse(err);
  }
};
