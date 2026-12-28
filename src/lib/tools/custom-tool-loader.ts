import { runAuthored, validateHandler } from '$lib/jkai/grounding/authored.server';
import { currentExecution } from '$lib/jkai/grounding/execution';
// src/lib/tools/custom-tool-loader.ts

import { db } from '$lib/db';
import { customTools } from '$lib/db/schema';
import { eq, sql } from 'drizzle-orm';
import { register } from './registry-internal';
import type { ToolResult } from './registry-internal';
import { refuseDestructiveCall, refuseNonReadCall } from './platform-guard';
import { isRegisteredTool } from './catalogue';
import { createHash } from 'node:crypto';
import { customToolsetFor } from './custom-tools-enabled';
import { toolPins } from './kept-tools.server';
import { executeSiteTool } from './executor';

// Module-level guard against custom-tool recursion. Depth reflects how deeply
// nested custom-tool → platform.call → custom-tool chains can go before we
// refuse further calls. Prevents runaway loops if the LLM writes a tool that
// calls itself.
const MAX_PLATFORM_CALL_DEPTH = 5;
let currentDepth = 0;

/**
 * Platform object injected into every custom tool's handler. Lets the tool
 * compose existing registered tools (built-in OR other custom tools) without
 * having to re-implement credentials or API clients.
 *
 * Example:
 *   const state = await platform.call('ha_query_state', { entity_id: 'light.x' });
 *   if (!state.success) return { success: false, error: state.error };
 */
export interface ToolPlatform {
  /** Invoke any registered tool by name. Returns { success, data?, error? }. */
  call: (name: string, args: Record<string, unknown>) => Promise<ToolResult>;
}

function buildPlatform(callerName: string, opts: { readOnly?: boolean } = {}): ToolPlatform {
  return {
    async call(name: string, args: Record<string, unknown>): Promise<ToolResult> {
      if ((currentExecution()?.depth ?? 0) >= MAX_PLATFORM_CALL_DEPTH) {
        return {
          success: false,
          error: `platform.call depth limit (${MAX_PLATFORM_CALL_DEPTH}) exceeded while calling "${name}" from "${callerName}". Check for tools calling each other in a loop.`,
        };
      }
      const refusal = opts.readOnly ? await refuseNonReadCall(name, callerName) : await refuseDestructiveCall(name, callerName);
      if (refusal) return refusal;
      // Through the executor seam, which is also what keeps the circular init
      // between registry.ts and this module from coming back. The spread
      // carries the CALLER's principal and allowedTools: a custom tool reaches
      // nothing its caller could not.
      try {
        return await executeSiteTool(name, args, { emit: () => {}, ...currentExecution(), depth: (currentExecution()?.depth ?? 0) + 1 });
      } finally {

      }
    },
  };
}

/**
 * Wraps handler_code string into a callable async function.
 * The handler receives:
 *   - args: the tool arguments passed by the LLM
 *   - fetch: global fetch for HTTP calls
 *   - platform: { call(toolName, args) } to invoke other registered tools
 *       (this is how custom tools reach authenticated services like HA,
 *        Whoop, etc. — without managing credentials themselves)
 * Must return { success: boolean, data?: unknown, error?: string }.
 */
function buildHandler(name: string, code: string, opts: { readOnly?: boolean } = {}): (args: Record<string, unknown>) => Promise<ToolResult> {
  validateHandler(code);
  const platform = buildPlatform(name, opts);

  return async (args: Record<string, unknown>) => {
    let result: ToolResult;
    try {
      result = await runAuthored(code, args, platform.call);
    } catch (err) {
      result = { success: false, error: `Custom tool "${name}" failed: ${err instanceof Error ? err.message : String(err)}` };
    }

    // Fire-and-forget run tracking — don't let DB issues break the tool call
    const isError = !result.success;
    db.update(customTools)
      .set({
        runCount: sql`${customTools.runCount} + 1`,
        errorCount: isError ? sql`${customTools.errorCount} + 1` : customTools.errorCount,
        lastRunAt: new Date(),
      })
      .where(eq(customTools.name, name))
      .catch((err: unknown) => {
        console.warn(`[custom-tools] Run-count update failed for "${name}":`, err instanceof Error ? err.message : err);
      });

    return result;
  };
}

/**
 * Load the re-enabled custom tools into this process (plan P2-0a).
 *
 * Only rows that are enabled AND pinned, by the reviewed list
 * (`REENABLED_CUSTOM_TOOLS`) or by John's own yes (`kept-tools.server`), load; the rest of the table stays dark. Each one
 * is re-homed under `custom:<toolset>`, declared read, and given a
 * `platform.call` that may only reach read tools. A name that collides with
 * a built-in tool is skipped, never registered over it. Called once from
 * `hooks.server.ts`, in the web process only.
 */
export function handlerCodeHash(code: string): string {
  return createHash('sha256').update(code, 'utf8').digest('hex');
}

/**
 * Put a pinned tool in the registry, as it is after a restart: under
 * `custom:<toolset>`, so for the owner on an attended turn alone, and read-only
 * unless it is one that asks every time.
 */
export function registerKept(row: { name: string; description: string; toolset: string; parameters: unknown; handlerCode: string }, asks: boolean): void {
  register({
    name: row.name,
    description: row.description,
    toolset: customToolsetFor(row.toolset),
    parameters: row.parameters as { type: 'object'; properties: Record<string, unknown>; required?: string[] },
    category: 'Custom Tool',
    ...(asks ? { effect: 'destructive' as const, destructive: true } : { effect: 'read' as const }),
    handler: buildHandler(row.name, row.handlerCode, { readOnly: !asks }),
  });
}

export async function loadCustomTools(allowed?: ReadonlySet<string>, givenPins?: ReadonlyMap<string, string>): Promise<{ loaded: string[]; skipped: Array<{ name: string; reason: string }> }> {
  const out = { loaded: [] as string[], skipped: [] as Array<{ name: string; reason: string }> };
  const kept = givenPins ? { pins: givenPins, asks: new Set<string>() } : await toolPins();
  const pins = kept.pins;
  const allow = allowed ?? new Set(pins.keys());
  if (allow.size === 0) return out;
  let rows;
  try {
    rows = await db.select().from(customTools).where(eq(customTools.enabled, true));
  } catch {
    // Table may not exist yet on first run
    console.warn('[custom-tools] Table not found — skipping');
    return out;
  }

  for (const row of rows) {
    if (!allow.has(row.name)) continue;
    // Pinned to the reviewed code: a row edited since the review stays dark.
    const pinned = pins.get(row.name);
    const actual = handlerCodeHash(row.handlerCode ?? '');
    if (!pinned || pinned !== actual) {
      console.warn(`[custom-tools] "${row.name}" not loaded: handler_code sha256 ${actual.slice(0, 12)}… does not match the reviewed pin ${pinned ? pinned.slice(0, 12) + '…' : '(none)'}`);
      out.skipped.push({ name: row.name, reason: 'handler_code does not match the reviewed sha256' });
      continue;
    }
    try {
      if (await isRegisteredTool(row.name)) {
        out.skipped.push({ name: row.name, reason: 'collides with a registered tool' });
        continue;
      }
      registerKept(row, kept.asks.has(row.name));
      out.loaded.push(row.name);
    } catch (err) {
      out.skipped.push({ name: row.name, reason: err instanceof Error ? err.message : String(err) });
    }
  }

  for (const s of out.skipped) console.warn(`[custom-tools] Skipped "${s.name}": ${s.reason}`);
  if (out.loaded.length) console.log(`[custom-tools] Loaded ${out.loaded.length} re-enabled custom tool(s): ${out.loaded.join(', ')}`);
  return out;
}

export { buildHandler };
