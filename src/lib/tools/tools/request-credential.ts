// src/lib/tools/tools/request-credential.ts
//
// `request_credential` — ask the owner for a credential, out of band.
//
// The model calls this INSTEAD of asking the owner to paste a key into the
// chat. A form opens on the owner's screen, the website's or the phone's; the
// value goes straight from there to an owner-gated endpoint and into
// `api_secrets` encrypted at rest. The model gets back a status and a handle. It
// never sees the value, and there is no read-back path anywhere in the registry.
//
// Two processes share this. The tool runs here and AUTHORS the form; the chat,
// which holds the turn, is SR-Jkai-Core. So on a turn whose owner can answer,
// the result carries `request`, the form and what it was built from, and Core
// opens the gate, waits, and gives the model the outcome in its place
// (`requireKey`). Everywhere else there is nobody to show a form to, and the
// result says so, as it always has.
//
// Why this tool has almost no parameters
// --------------------------------------
// `upsertSecret` is an UPSERT that rewrites `allowedHosts` unconditionally while
// the value stays optional. A tool that let the model choose a handle plus a
// host list could therefore re-point an EXISTING credential at a host the model
// controls, then read it back with an ordinary `api_call`. So the tool takes a
// PROVIDER KEY validated against a code table, and every binding decision comes
// from $lib/secrets/credential-requests. There is no handle, source, injection
// or allowedHosts parameter to abuse.

import { register } from '../registry-internal';
import type { ToolDefinition, ToolExecContext, ToolResult } from '../registry-internal';
import {
  askForCreate,
  credentialProviderKeys,
  CredentialSpecError,
  planForCreate,
  type CreatePlan,
} from '$lib/secrets/credential-requests';
import { keyRequest } from '$lib/secrets/key-form';
import { hasSensitive } from '$lib/security/sensitive';

/**
 * What a caller with nobody at a screen is told. Fixed text: an error built from
 * input is a channel, and this tool sits next to a plaintext credential. What
 * happens to a form that IS shown is said by the chat that shows it.
 */
export const UNATTENDED = {
  status: 'unattended',
  note: 'no browser session is attached, so no form could be shown. Ask the owner to open /jkai and try again.',
} as const;

/**
 * The turn a form could be shown on, or null.
 *
 * Only the owner's own turn, at a screen he is using: `attended` is sealed by
 * the chat, for a browser or phone turn that is still running. WhatsApp, a
 * schedule, a workflow and an agent on the MCP server have nobody who could type
 * into a form. Nor has a tool that calls this one: the chat only ever sees the
 * outer tool's answer, so there would be nothing to open.
 */
export function formTurn(ctx?: ToolExecContext): string | null {
  const p = ctx?.principal;
  if (!p || p.principalId !== 'owner' || !p.attended || ctx?.depth) return null;
  if (p.via !== 'session' && p.via !== 'device') return null;
  return p.jobId ?? null;
}

/**
 * A credential-shaped run of characters.
 *
 * `hasSensitive` only knows vendor prefixes (sk-, ghp_, AIza…) — it would NOT
 * have caught the TrueLayer `tlcs_live_…` secret that caused the 2026-08-01
 * incident, which is exactly the case this tool exists for. That list is too
 * narrow to widen safely site-wide (false positives on ordinary prose), but
 * here the legitimate argument surface is tiny: a provider key from a fixed
 * enum, a one-sentence reason, and a short label/host/handle. An unbroken
 * 25-character token in any of those is not something a correct call contains.
 */
export function looksLikeCredential(text: string): boolean {
  return /[A-Za-z0-9_\-]{25,}/.test(text);
}

/**
 * The part of a call the LENGTH heuristic still applies to.
 *
 * It used to be the whole argument object, which was right when the only
 * arguments were a provider key from an enum, a sentence, and a short
 * host/handle. It is wrong now the model also describes the FIELDS a service
 * asks for: a field key may be 32 characters of `[a-z0-9_]`, a help line
 * legitimately carries a vendor URL with a uuid in it, and 25 characters is
 * shorter than it looks. `update_credential` learned this the expensive way —
 * an ordinary handle like `companies-house-production` (26) was refused as
 * "credential-shaped", and only a probe against the deployed tool found it.
 *
 * So the crude run-length test now covers exactly where a pasted key would
 * actually land — the free-text sentence, the provider, and the suggested host —
 * while `hasSensitive` still scans EVERY argument for vendor-prefixed keys.
 */
function lengthCheckedPart(args: Record<string, unknown>): string {
  const custom = (args?.custom ?? {}) as Record<string, unknown>;
  return JSON.stringify({
    provider: args?.provider,
    reason: args?.reason,
    suggestedHost: custom.suggestedHost,
  });
}

export async function handleRequestCredential(
  args: Record<string, unknown>,
  ctx?: ToolExecContext,
): Promise<ToolResult> {
  // The args are published to the tool-step SSE stream by the MCP dispatcher
  // BEFORE the handler runs, so a model that put a key in `reason` would leak it
  // to the transcript. Refuse rather than sanitise: a model doing this has
  // misunderstood the tool, and continuing would teach it the pattern works.
  const argText = JSON.stringify(args ?? {});
  if (hasSensitive(argText) || looksLikeCredential(lengthCheckedPart(args ?? {}))) {
    return {
      success: false,
      error:
        'that call contained something credential-shaped. Do NOT put a key, token or password in the arguments — ' +
        'this tool exists so the owner types it directly and you never see it. Call it again with only a provider and a reason.',
    };
  }

  const ask = askForCreate(args ?? {});
  let plan: CreatePlan | null;
  try {
    plan = planForCreate(ask, crypto.randomUUID());
  } catch (err) {
    // An incoherent `custom` proposal. The message names what to change, so the
    // model can fix the call rather than falling back to asking for a paste.
    if (err instanceof CredentialSpecError) return { success: false, error: err.message };
    throw err;
  }
  if (!plan) {
    return {
      success: false,
      error: `unknown provider "${ask.provider}". Use one of: ${credentialProviderKeys().join(', ')}.`,
    };
  }

  // CREATE ONLY. `upsertSecret` writes the whole row, so letting this path run
  // against an existing handle silently rewrites that credential's allowedHosts,
  // methods and injection from the spec — and on the `custom` path the spec is
  // built from a MODEL-SUGGESTED host. That is the re-pointing attack this
  // file's header describes, reachable by nothing more than suggesting a handle
  // that sanitises onto one already in the registry.
  //
  // So an existing handle is refused here and sent to `update_credential`, where
  // a binding change is a reviewed diff and a newly-reachable host has to be
  // typed by the owner.
  const { getSecretMeta } = await import('$lib/secrets/registry');
  const clash = await getSecretMeta(plan.write.handle);
  if (clash) {
    return {
      success: false,
      error:
        `a credential is already registered under the handle "${clash.handle}" and this tool only creates new ones. ` +
        `To rotate its value or change what it may reach, call update_credential with handle="${clash.handle}". ` +
        `To store a DIFFERENT credential, suggest a handle that is not already taken.`,
    };
  }

  const jobId = formTurn(ctx);
  return { success: true, data: { ...UNATTENDED, ...(jobId ? { request: keyRequest(plan.event, ask, jobId) } : {}) } };
}

const def: ToolDefinition = {
  name: 'request_credential',
  effect: 'mutate',
  confirm: 'never',
  category: 'apis',
  toolset: 'apis',
  description:
    'Ask the owner for a credential you need — an API key, a username and password, a client id and secret, ' +
    'a queue group plus login, or any other set of values a service issues. ' +
    'Opens a private form on their screen; the values go straight into the encrypted secret registry ' +
    'and are NEVER returned to you — you get back only a handle to reference. ' +
    'Ask for what the service ACTUALLY needs: check its documentation first, and list every value in ' +
    '`custom.fields`. Asking for "an API key" when the service issues three values wastes the owner\'s time ' +
    'and stores something unusable. ' +
    'NEVER ask the owner to paste a key, token or password into the chat: that stores it in plaintext ' +
    'in the conversation and sends it to the model provider. Use this instead, every time.',
  parameters: {
    type: 'object',
    properties: {
      provider: {
        type: 'string',
        enum: credentialProviderKeys(),
        description:
          'Which credential. ALWAYS prefer a catalogued provider when one covers the service you need — ' +
          'read the enum before reaching for "custom". A catalogued entry already knows the right field ' +
          'names, the current API hostname and how the credential is sent, and "custom" makes you guess ' +
          'all three; a wrong guess stores a credential bound to a host the vendor retired. ' +
          'Use "custom" only when nothing in the enum fits, and fill in the `custom` object.',
      },
      reason: {
        type: 'string',
        description:
          'One sentence shown to the owner explaining why you need it, e.g. "to read your bank balance". ' +
          'Never put a credential value in here.',
      },
      custom: {
        type: 'object',
        description: 'Only when provider="custom". These are SUGGESTIONS the owner reviews and corrects before saving.',
        properties: {
          label: { type: 'string', description: 'Human name for the service, e.g. "Companies House"' },
          suggestedHost: {
            type: 'string',
            description:
              'API hostname the credential is for, e.g. api.company-information.service.gov.uk. The owner confirms ' +
              'or corrects this in the form, and it becomes the only host the credential may ever be sent to.',
          },
          suggestedHandle: { type: 'string', description: 'Short handle, e.g. companies-house' },
          fields: {
            type: 'array',
            description:
              'REQUIRED. Every value the service issues, one entry per box the owner will fill in — check its ' +
              'documentation before you call this. A single-key API is one entry, e.g. ' +
              '[{"key":"api_key","label":"API key"}]; a service issuing a client id, secret and group is three. ' +
              'Max 8. There is no default: a request with no fields is refused, because guessing "an API key" ' +
              'for a service that issues three values stores something unusable.',
            items: {
              type: 'object',
              properties: {
                key: { type: 'string', description: 'Short snake_case name, e.g. consumer_secret' },
                label: { type: 'string', description: 'What the vendor calls it, e.g. "Consumer password"' },
                secret: {
                  type: 'boolean',
                  description: 'True (default) masks the box. Set false for non-secret parts like a group or topic name.',
                },
                optional: { type: 'boolean', description: 'True if the service works without it.' },
                help: { type: 'string', description: 'One line telling the owner where to find this value.' },
              },
              required: ['key', 'label'],
            },
          },
          auth: {
            type: 'object',
            description:
              'How the credential authenticates an HTTP request. Omit it for a single key (sent as a bearer ' +
              'token) or when the values are consumed by something other than an HTTP call — a multi-field set ' +
              'with no auth is stored but never attached to a request.',
            properties: {
              style: {
                type: 'string',
                enum: ['bearer', 'header', 'query', 'basic', 'none'],
                description:
                  'bearer = Authorization: Bearer <value>. header/query = named header or query parameter. ' +
                  'basic = HTTP Basic from a username and password field. none = store only.',
              },
              name: { type: 'string', description: 'header/query only — the name to send it as, e.g. x-apikey.' },
              field: {
                type: 'string',
                description:
                  'Required when you proposed several fields and the style sends one value — which field goes on the wire.',
              },
              usernameField: { type: 'string', description: 'basic only. Defaults to "username".' },
              passwordField: { type: 'string', description: 'basic only. Defaults to "password".' },
            },
          },
        },
      },
    },
    required: ['provider', 'reason'],
  },
  // NOT destructive. The form IS the human gate: it shows where the key will go
  // and needs an explicit save, so a card in front of it would ask twice.
  destructive: false,
  handler: handleRequestCredential,
};

register(def);

export default def;
