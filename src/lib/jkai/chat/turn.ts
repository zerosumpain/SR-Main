// One chat turn, run by SR-Jkai-Core.
//
// Chat is Core's code: the engine, the prompt, the tool loop, the memory stamp.
// Main kept a second copy because three things here still start turns of their
// own — the WhatsApp bridge, the follow-up queue and agent delegation — and the
// copy had drifted from Core's (member grounding, gate alerts, retired nodes).
// They ask Core now:
//
//   POST /api/jkai/service/turn
//   Authorization: Bearer <JKAI_INVOKE_TOKEN>
//   { input: { text, attachmentIds? }, history: [{ role, content, createdAt, attachmentIds? }], options }
//   → 200 { response, memory, identityVersion? }
//
// `options.envelope` says where the turn came from ({ surface: 'whatsapp' } or
// { surface: 'followup' }); Core picks the persona's length and format from it
// and reports which soul answered (`identityVersion`), which the caller stamps
// on the assistant row beside `metadata.channel`. An older Core ignores the
// envelope and sends no version, and the caller stamps only the channel.
//
// Core's gateway passes the path through without a session and the route checks
// the invoke token, as it does for chat-context. The turn is owner-grade: Core
// refuses it on a member's thread, exactly as the in-process engine did, because
// none of these callers sends a restriction and Core would not trust one from a
// caller anyway. Destructive tools stay refused too — there is no job, so no one
// is attached to confirm them (MCP_CONFIRM_UNATTENDED, default deny).
//
// Unlike chat-context this IS the reply, so a failure throws: each caller already
// has its own answer for a turn that failed.
import { ExtractedAppError, postToExtracted } from '$lib/server/extracted-app';
import type { JkaiAttachment } from '$lib/db/schema';
import type { ModelContext, PriceSnapshot } from '$lib/server/models/types';
import type { ThinkingLevel } from '$lib/models/thinking';
import type { MemoryTurnStamp } from '$lib/jkai/memory/contracts';
import type { TurnEnvelope } from '$lib/tools/invoke-contract';

/**
 * A history message as the callers hold it. Declared here rather than imported
 * from the chat engine, which this client exists to stop depending on.
 */
export interface TurnHistoryMessage {
  role: string;
  content: string;
  createdAt: Date;
  attachments?: readonly Pick<JkaiAttachment, 'id'>[];
  evidence?: unknown;
}

/**
 * How a message travels: ISO dates (JSON has no Date) and attachment IDS only.
 * An attachment row carries the disk path the engine reads, so Core loads the
 * rows itself, from the thread's own conversation, and never takes one from here.
 */
function toWire(m: TurnHistoryMessage) {
  const attachmentIds = (m.attachments ?? []).map((a) => a.id);
  return {
    role: m.role,
    content: m.content,
    createdAt: m.createdAt.toISOString(),
    ...(attachmentIds.length ? { attachmentIds } : {}),
    ...(m.evidence !== undefined ? { evidence: m.evidence } : {}),
  };
}

export interface RemoteTurnOptions {
  conversationId?: string | null;
  modelContext: ModelContext;
  sessionModel?: ModelContext | null;
  thinkingLevel?: ThinkingLevel | null;
  priceSnapshot: PriceSnapshot | null;
  subagentDepth?: number;
  toolWhitelist?: string[];
  /**
   * WhatsApp only: mutates Core may offer but must freeze for John's reply code
   * rather than run (`$lib/integrations/whatsapp/reply-code`). Kept apart from
   * `toolWhitelist`, so a Core that predates reply codes never offers them.
   */
  confirmByCode?: string[];
  maxRounds?: number;
  useIntelContext?: boolean;
  /** Kept beside `envelope.surface: 'followup'` for a Core that predates the envelope. */
  origin?: 'followup';
  /** Where the turn came from. No deviceId: these turns have no phone. */
  envelope?: Pick<TurnEnvelope, 'surface' | 'locale' | 'tz' | 'refs'>;
  /** Cost-attribution tag Core wraps the turn in, e.g. 'delegation'. */
  activity?: string;
  /**
   * WhatsApp only: a shared-audience turn — a contact's DM or a group, never
   * John's own (`$lib/integrations/whatsapp/contact-policy`). Core runs it on
   * its own persona with none of the owner's context, on this thread, with only
   * `allow`; and says so with `audience: true`, without which the caller must
   * not send the reply anywhere.
   */
  audience?: {
    threadPrincipalId: string;
    label: string;
    speaker: string;
    neverShare: string;
    allow: string[];
    /** John's base prompt for every shared chat ('' → Core's default). */
    basePrompt?: string;
    /** John's personality note for this chat — tone only. */
    persona?: string;
    /** John's own instructions for this chat — a per-chat system prompt. */
    instructions?: string;
    /** What jkai remembers about THIS chat only (whatsapp_chat_memory, keyed by the chat). */
    memories?: string[];
  };
}

export interface RemoteTurn {
  response: string;
  /** Core's memory stamp for the turn, stored on the assistant row as-is. */
  memory: MemoryTurnStamp | null;
  /** Which soul answered, from Core; null from a Core that predates it. */
  identityVersion: string | null;
  /** The one call Core froze for John's reply code (WhatsApp only), or null. */
  confirm: FrozenCall | null;
  /** Core applied `options.audience`. False from a Core that predates it. */
  audienceApplied: boolean;
}

/** A tool call Core did not run because it waits for John's reply code. */
export interface FrozenCall {
  tool: string;
  args: Record<string, unknown>;
  prompt: string;
}

/** Read strictly: anything malformed is no frozen call, so nothing is asked. */
export function coerceFrozenCall(raw: unknown): FrozenCall | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.tool !== 'string' || !/^[A-Za-z0-9_.:-]{1,128}$/.test(r.tool)) return null;
  if (!r.args || typeof r.args !== 'object' || Array.isArray(r.args)) return null;
  const prompt = typeof r.prompt === 'string' && r.prompt.trim() ? r.prompt.trim().slice(0, 600) : `Proceed with ${r.tool}?`;
  return { tool: r.tool, args: r.args as Record<string, unknown>, prompt };
}

/** A turn can run tools for minutes — `workflow_run` alone may wait 600s. */
const TIMEOUT_MS = 15 * 60_000;

export async function chatTurn(
  input: { text: string; attachments?: readonly Pick<JkaiAttachment, 'id'>[] },
  history: readonly TurnHistoryMessage[],
  options: RemoteTurnOptions,
  opts: { timeoutMs?: number; port?: number } = {},
): Promise<RemoteTurn> {
  const attachmentIds = (input.attachments ?? []).map((a) => a.id);
  const res = await postToExtracted<{ response?: unknown; memory?: unknown; identityVersion?: unknown; confirm?: unknown; audience?: unknown }>(
    'jkai-core',
    '/api/jkai/service/turn',
    { input: { text: input.text, ...(attachmentIds.length ? { attachmentIds } : {}) }, history: history.map(toWire), options },
    { timeoutMs: opts.timeoutMs ?? TIMEOUT_MS, port: opts.port },
  );
  if (typeof res?.response !== 'string') throw new Error('chat turn: Core returned no response');
  return {
    response: res.response,
    memory: (res.memory as MemoryTurnStamp | null) ?? null,
    identityVersion: typeof res.identityVersion === 'string' && res.identityVersion ? res.identityVersion.slice(0, 120) : null,
    confirm: coerceFrozenCall(res.confirm),
    audienceApplied: res.audience === true,
  };
}


/**
 * Core is not there to answer: the lane is closed, the connection was refused
 * or reset, or the gateway said 502/503/504. A caller that may wait (the
 * heartbeat) skips and tries again later rather than answering in some other
 * voice. A slow turn, a 4xx or a 500 is an answer, not an absence: false.
 */
export function isCoreUnreachable(err: unknown): boolean {
  if (!(err instanceof ExtractedAppError)) return false;
  return /service lane is closed|ECONNREFUSED|ECONNRESET|EHOSTUNREACH|ENOTFOUND|EAI_AGAIN|socket hang up|returned 50[234]\b/.test(err.message);
}
