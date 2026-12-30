import { unattendedPrincipal } from '$lib/tools/in-process-principal';
import { db } from '$lib/db';
import { orchestratorChats, scheduledCallbacks } from '$lib/db/schema';
import { eq } from 'drizzle-orm';
import type { ScheduledCallback } from '$lib/db/schema';
import type { FireResult, ReplyPayload, ToolPayload, OrchestratorTurnPayload } from './types';

/**
 * Tell the owner a callback he asked for is not going to arrive.
 *
 * A failed callback used to write `status='failed'` and stop. Nothing reads
 * that column on a schedule, so the only person who could notice was someone
 * already querying the table. On 2026-08-28 a "remind me in 3 minutes" asked
 * for over WhatsApp was scheduled against a conversation id the model had
 * invented; it died on the foreign key at fire time, and the reminder simply
 * never came. The user had been told "Done." and had no reason to doubt it.
 *
 * The scheduling bug is fixed at the tool. This is the backstop for the next
 * one: a promise that silently evaporates is worse than one that never got
 * made. Bounded by construction — a callback fires once and is not retried, so
 * this is at most one message per failure. Never throws; a failed warning must
 * not mask the failure it is reporting.
 */
async function warnOwner(row: ScheduledCallback, error: string): Promise<void> {
  try {
    // Through the notifier, so the warning is in the ledger (and on the phone)
    // even when the WhatsApp session is the thing that is down.
    const { notifyOwner, deliveryReport } = await import('$lib/server/notify');
    const text = `⚠ Scheduled callback "${row.name}" failed and will not arrive: ${error.slice(0, 200)}`;
    const report = deliveryReport(
      await notifyOwner({
        category: 'system',
        title: 'Scheduled callback failed',
        body: text,
        severity: 'warn',
        whatsappText: text,
        dedupeKey: `scheduled:${row.id}`,
      }),
    );
    if (!report.raised || report.whatsapp === 'failed') {
      console.warn(`[scheduled] warning about ${row.name}: ${report.channels}`);
    }
  } catch (err) {
    console.error('[scheduled] warnOwner threw:', err instanceof Error ? err.message : err);
  }
}

/**
 * Execute one scheduled callback. Marks status='fired' on success or
 * 'failed' on error. Returns a FireResult summary so the engine can log
 * cleanly. Each kind handler is intentionally tiny — no shared abstractions
 * because the three behaviours are genuinely different.
 */
/**
 * How long a callback may wait for jkai core to come back before it is failed
 * and the owner told. A "lights off at 11" that fires at 11:20 is still worth
 * doing; one at 3am is not, and silence then would be the broken promise
 * `warnOwner` exists for.
 */
export const DEFER_GRACE_MS = 30 * 60_000;

/** Given up because everything was on hold when it was due. */
export async function passOver(row: ScheduledCallback): Promise<FireResult> {
  const error = 'everything was on hold when it was due';
  await db.update(scheduledCallbacks).set({ status: 'failed', firedAt: new Date(), error, updatedAt: new Date() }).where(eq(scheduledCallbacks.id, row.id));
  await warnOwner(row, error);
  return { ok: false, summary: error, error };
}

export async function fireCallback(row: ScheduledCallback, now: Date = new Date()): Promise<FireResult> {
  try {
    let result: FireResult;
    switch (row.kind) {
      case 'reply':
        result = await fireReply(row);
        break;
      case 'tool':
        result = await fireTool(row);
        break;
      case 'orchestrator-turn':
        result = await fireOrchestratorTurn(row);
        break;
      default:
        result = { ok: false, summary: `unknown kind ${row.kind}`, error: `unknown kind ${row.kind}` };
    }

    if (result.deferred) {
      const late = now.getTime() - new Date(row.fireAt).getTime();
      // Left pending: the next tick fires it again once core answers.
      if (late < DEFER_GRACE_MS) return result;
      result = { ok: false, summary: result.summary, error: `${result.error ?? 'deferred'} (gave up after ${Math.round(late / 60_000)} min)` };
      await warnOwner(row, result.error!);
    }

    await db.update(scheduledCallbacks).set({
      status: result.ok ? 'fired' : 'failed',
      firedAt: new Date(),
      error: result.error ?? null,
      totalCostUsd: ((Number(row.totalCostUsd) || 0) + (result.costUsd ?? 0)).toFixed(6),
      updatedAt: new Date(),
    }).where(eq(scheduledCallbacks.id, row.id));

    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await db.update(scheduledCallbacks).set({
      status: 'failed',
      firedAt: new Date(),
      error: msg.slice(0, 500),
      updatedAt: new Date(),
    }).where(eq(scheduledCallbacks.id, row.id));
    await warnOwner(row, msg);
    return { ok: false, summary: msg.slice(0, 200), error: msg };
  }
}

async function fireReply(row: ScheduledCallback): Promise<FireResult> {
  const payload = row.payload as ReplyPayload;
  if (!row.conversationId) return { ok: false, summary: 'reply requires conversation_id', error: 'no conversation_id' };
  if (!payload.text) return { ok: false, summary: 'reply requires payload.text', error: 'no text' };

  await db.insert(orchestratorChats).values({
    conversationId: row.conversationId,
    role: 'assistant',
    content: payload.text,
    metadata: { scheduledCallback: { id: row.id, name: row.name, kind: 'reply' } },
  });

  if (payload.notifyWhatsApp) {
    try {
      const { notifySubscribers } = await import('$lib/jkai/chat/followup-queue');
      notifySubscribers(row.conversationId, { role: 'assistant', content: payload.text, source: 'scheduled' });
    } catch {
      // noop — SSE delivery is best-effort
    }
  }

  return { ok: true, summary: `posted reply (${payload.text.length} chars)` };
}

async function fireTool(row: ScheduledCallback): Promise<FireResult> {
  const payload = row.payload as ToolPayload;
  if (!payload.toolName) return { ok: false, summary: 'tool requires payload.toolName', error: 'no toolName' };

  const { executeSiteTool, isRegisteredTool } = await import('$lib/tools/executor');
  if (!(await isRegisteredTool(payload.toolName))) {
    return { ok: false, summary: `unknown tool ${payload.toolName}`, error: `tool not registered` };
  }

  const ctx = {
    emit: () => {},
    conversationId: row.conversationId ?? undefined,
    // The one tool this callback names, unattended. `schedule_tool_call_at`
    // already refuses to defer a destructive tool; this refuses it again here.
    allowedTools: [payload.toolName],
    principal: unattendedPrincipal('scheduled', [payload.toolName], 'heartbeat'),
  };
  const out = await executeSiteTool(payload.toolName, payload.args ?? {}, ctx);

  // If we have a conversation, drop a small note so the user sees what happened.
  if (row.conversationId) {
    const summary = out?.success
      ? `[scheduled] ${payload.toolName} fired — ${describeData(out.data)}`
      : `[scheduled] ${payload.toolName} failed: ${out?.error ?? 'unknown error'}`;
    await db.insert(orchestratorChats).values({
      conversationId: row.conversationId,
      role: 'assistant',
      content: summary,
      metadata: { scheduledCallback: { id: row.id, name: row.name, kind: 'tool', tool: payload.toolName, success: out?.success } },
    });
  }

  return {
    ok: !!out?.success,
    summary: out?.success ? `tool ${payload.toolName} ok` : `tool ${payload.toolName} failed`,
    error: out?.success ? undefined : out?.error,
  };
}

async function fireOrchestratorTurn(row: ScheduledCallback): Promise<FireResult> {
  const payload = row.payload as OrchestratorTurnPayload;
  if (!row.conversationId) return { ok: false, summary: 'orchestrator-turn requires conversation_id', error: 'no conversation_id' };
  if (!payload.message) return { ok: false, summary: 'orchestrator-turn requires payload.message', error: 'no message' };

  // Re-engage the orchestrator by inserting a synthetic user message and
  // running a focused chat turn against it. Uses the heartbeat turn, which is
  // a Core chat turn on the 'heartbeat' surface (no plan/clarify phases — this
  // is system-driven, not user-driven), offered the home tools.
  const { runHeartbeatTurn, HeartbeatSkipped } = await import('$lib/heartbeat/llm');
  let turn: Awaited<ReturnType<typeof runHeartbeatTurn>>;
  try {
    turn = await runHeartbeatTurn({
      conversationId: row.conversationId,
      userText: payload.message,
      activityName: row.name,
      instruction:
        'You are responding to a scheduled re-engagement of this conversation. Treat the message above as a system reminder. Be concise and concrete. You may call the tools offered (follow-ups, heartbeat, schedule and home) to actually do things — e.g. turn off lights or set a scene — not just narrate. Nothing else can be called from here.',
      maxTokens: 800,
      toolsEnabled: true,
    });
  } catch (err) {
    // Core is down: nothing was written, and the turn is not answered in any
    // other voice. Try again on a later tick (see DEFER_GRACE_MS).
    if (err instanceof HeartbeatSkipped) return { ok: false, deferred: true, summary: 'jkai core unreachable — deferred', error: err.message };
    throw err;
  }
  return {
    ok: true,
    summary: `orchestrator turn — ${turn.reply.slice(0, 120)}`,
    costUsd: 0, // cost is approximated separately; runHeartbeatTurn doesn't compute USD
  };
}

function describeData(data: unknown): string {
  if (data == null) return 'no data';
  if (typeof data !== 'object') return String(data).slice(0, 80);
  try {
    return JSON.stringify(data).slice(0, 120);
  } catch {
    return '[object]';
  }
}
