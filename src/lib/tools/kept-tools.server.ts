// src/lib/tools/kept-tools.server.ts
//
// The custom tools John has said yes to keeping for good (John, 2026-12-28:
// "jkai can ask whether it should be made permanent"). His yes to the approval
// card is the review, so it pins the exact code he was asked about: the same
// SHA-256 pin as the list in `custom-tools-enabled.ts`, kept in settings rather
// than in the source. Code changed any other way no longer matches, and does
// not load.
//
// Written only by the handlers of `promote_ephemeral_tool`, `update_tool` and
// `delete_tool`, which run on his yes and never unattended.

import { getSetting, setSetting } from '$lib/server/models/settings';
import { REENABLED_CUSTOM_TOOL_HASHES } from './custom-tools-enabled';
import { refuseNonReadCall } from './platform-guard';

const KEY = 'jkai.kept_tools';

/**
 * JKAI_CUSTOM_TOOLS: `off` loads no saved tool at all (the kill switch), `kept`
 * only those John has said yes to, anything else the reviewed list as well.
 */
export function savedToolsMode(env: NodeJS.ProcessEnv = process.env): 'off' | 'kept' | 'all' {
  const v = (env.JKAI_CUSTOM_TOOLS ?? '').trim().toLowerCase();
  return v === 'off' || v === 'kept' ? v : 'all';
}

export interface KeptTool {
  sha256: string;
  /** It can do more than read, so it asks him every time it runs. */
  asks: boolean;
  keptAt: string;
}

export async function keptTools(): Promise<Record<string, KeptTool>> {
  const kept = await getSetting<Record<string, KeptTool>>(KEY);
  return kept && typeof kept === 'object' ? kept : {};
}

export async function keepTool(name: string, sha256: string, asks: boolean): Promise<void> {
  await setSetting(KEY, { ...(await keptTools()), [name]: { sha256, asks, keptAt: new Date().toISOString() } satisfies KeptTool });
}

export async function letGoOfTool(name: string): Promise<void> {
  const { [name]: was, ...rest } = await keptTools();
  if (was) await setSetting(KEY, rest);
}

/** Every pin a stored tool may load by, as the switch has it: the reviewed list, then his own yes, which is the later word. */
export async function toolPins(): Promise<{ pins: Map<string, string>; asks: Set<string> }> {
  const mode = savedToolsMode();
  if (mode === 'off') return { pins: new Map(), asks: new Set() };
  const kept = await keptTools();
  const pins = new Map(mode === 'all' ? REENABLED_CUSTOM_TOOL_HASHES : []);
  for (const [name, k] of Object.entries(kept)) pins.set(name, k.sha256);
  return { pins, asks: new Set(Object.entries(kept).filter(([, k]) => k.asks).map(([name]) => name)) };
}

/**
 * Must this code ask every time it runs? It need not when it can only read: each
 * tool it calls is named outright and only reads. One that both reads his things
 * and fetches from outside asks too, since an address can carry what it read.
 * (Outside, the sandbox allows GET alone.)
 */
export async function asksEveryTime(name: string, code: string): Promise<boolean> {
  const reaches = code.match(/\bplatform\b/g)?.length ?? 0;
  const named = [...code.matchAll(/\bplatform\s*\.\s*call\s*\(\s*(['"`])([\w-]+)\1/g)].map((m) => m[2]);
  if (named.length !== reaches) return true;
  if (reaches && /\bfetch\b/.test(code)) return true;
  for (const tool of new Set(named)) if (await refuseNonReadCall(tool, name)) return true;
  return false;
}

/** What jkai says of a tool he has just been told to keep. */
export function keptNote(asks: boolean): string {
  if (savedToolsMode() === 'off')
    return "John's yes is recorded, but saved tools are switched off on this server (JKAI_CUSTOM_TOOLS=off), so it goes at the next restart. Tell him that; do not call it permanent.";
  return `Permanent: John's yes pinned this exact code, so it is still here after a restart. ${asks ? 'It can do more than read, so it asks him each time it runs.' : 'It only reads, so it runs without asking.'}`;
}
