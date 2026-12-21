/**
 * Where a season lives: one row per group. The state is one document because
 * only one process writes it (the WhatsApp worker, one message at a time); the
 * panel writes the switch, the hours and a one-off command, never the state.
 *
 * Not the datastore on purpose: jkai's own tools read that, and what a group
 * says in the game must not reach jkai.
 */
import { db } from '$lib/db';
import { whatsappLife } from '$lib/db/schema';
import { eq } from 'drizzle-orm';
import { newState, type LifeSettings, type LifeState } from './types';

const CACHE_MS = 10_000;
let cache: { at: number; rows: Map<string, LifeSettings> } | null = null;
let complained = false;

const hour = (v: number, fallback: number) => (Number.isInteger(v) && v >= 0 && v <= 23 ? v : fallback);

async function settings(): Promise<Map<string, LifeSettings>> {
	if (cache && Date.now() - cache.at < CACHE_MS) return cache.rows;
	const rows = await db
		.select({ jid: whatsappLife.jid, enabled: whatsappLife.enabled, paused: whatsappLife.paused, openHour: whatsappLife.openHour, settleHour: whatsappLife.settleHour, command: whatsappLife.command })
		.from(whatsappLife);
	cache = { at: Date.now(), rows: new Map(rows.map((r) => [r.jid, { ...r, openHour: hour(r.openHour, 9), settleHour: hour(r.settleHour, 19) }])) };
	return cache.rows;
}

/** The game's settings where it is switched on, else null. A failed read is "off": ordinary group chat carries on. */
export async function lifeFor(jid: string): Promise<LifeSettings | null> {
	try {
		const row = (await settings()).get(jid);
		return row?.enabled ? row : null;
	} catch (err) {
		if (!complained) console.error('[wa-life] could not read the game settings; treating every group as off:', err instanceof Error ? err.message : err);
		complained = true;
		return null;
	}
}

export async function liveGames(): Promise<LifeSettings[]> {
	cache = null;
	return [...(await settings()).values()].filter((r) => r.enabled);
}

export async function loadState(jid: string): Promise<LifeState> {
	const [row] = await db.select({ state: whatsappLife.state }).from(whatsappLife).where(eq(whatsappLife.jid, jid)).limit(1);
	const s = row?.state as unknown as LifeState | undefined;
	return s?.v === 1 ? s : newState();
}

export async function saveState(jid: string, state: LifeState): Promise<void> {
	await db.update(whatsappLife).set({ state: state as unknown as Record<string, unknown>, updatedAt: new Date() }).where(eq(whatsappLife.jid, jid));
}

export async function clearCommand(jid: string): Promise<void> {
	await db.update(whatsappLife).set({ command: null }).where(eq(whatsappLife.jid, jid));
	cache = null;
}

// ── The panel ───────────────────────────────────────────────────────────────

export async function listGames(): Promise<Array<LifeSettings & { state: LifeState }>> {
	const rows = await db.select().from(whatsappLife);
	return rows.map((r) => ({
		jid: r.jid, enabled: r.enabled, paused: r.paused, openHour: r.openHour, settleHour: r.settleHour, command: r.command,
		state: (r.state as unknown as LifeState)?.v === 1 ? (r.state as unknown as LifeState) : newState(),
	}));
}

export async function saveSettings(jid: string, v: { enabled: boolean; paused: boolean; openHour: number; settleHour: number }): Promise<void> {
	await db
		.insert(whatsappLife)
		.values({ jid, ...v, state: newState() as unknown as Record<string, unknown> })
		.onConflictDoUpdate({ target: whatsappLife.jid, set: { ...v, updatedAt: new Date() } });
	cache = null;
}

export async function sendCommand(jid: string, command: 'next' | 'reset'): Promise<void> {
	await db.update(whatsappLife).set({ command, updatedAt: new Date() }).where(eq(whatsappLife.jid, jid));
	cache = null;
}
