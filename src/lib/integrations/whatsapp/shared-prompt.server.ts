/**
 * jkai's WhatsApp persona: the base prompt for every WhatsApp chat that is not
 * John's own — contacts and groups — editable on /admin/connections/whatsapp.
 * It is its OWN prompt, not jkai's main persona (Core's soul): shared turns
 * never load the soul, and editing this never touches jkai anywhere else.
 *
 * '' means Core's default (SR-Jkai-Core `data/prompts/surfaces/shared.md`).
 * Whatever John writes replaces only the voice: Core always adds its ground
 * rules after it, and the tools and what may be shared are enforced in code,
 * so editing this can never widen what jkai offers anyone.
 *
 * Read by the WhatsApp worker on each shared turn, cached briefly like the
 * contacts so a save on the page reaches the worker within CACHE_MS.
 */
import { db } from '$lib/db';
import { whatsappConfig } from '$lib/db/schema';
import { eq } from 'drizzle-orm';
import { getFromExtracted } from '$lib/server/extracted-app';

export const MAX_SHARED_PROMPT = 8000;
const CACHE_MS = 10_000;

let cache: { at: number; text: string } | null = null;

/** John's base prompt, or '' for Core's default. Never throws. */
export async function getSharedPrompt(): Promise<string> {
	if (cache && Date.now() - cache.at < CACHE_MS) return cache.text;
	try {
		const [row] = await db.select({ text: whatsappConfig.sharedPrompt }).from(whatsappConfig).where(eq(whatsappConfig.id, 'default')).limit(1);
		cache = { at: Date.now(), text: (row?.text ?? '').trim() };
	} catch (err) {
		console.warn('[whatsapp] could not read the base prompt, using the default:', err instanceof Error ? err.message : err);
		cache = { at: Date.now(), text: '' };
	}
	return cache.text;
}

export async function saveSharedPrompt(text: string): Promise<void> {
	const clean = text.replace(/\r\n/g, '\n').trim().slice(0, MAX_SHARED_PROMPT);
	await db
		.insert(whatsappConfig)
		.values({ id: 'default', sharedPrompt: clean })
		.onConflictDoUpdate({ target: whatsappConfig.id, set: { sharedPrompt: clean, updatedAt: new Date() } });
	cache = null;
}

/** Core's default base prompt and the ground rules it always adds; nulls if Core can't be reached. */
export async function getSharedPromptDefaults(): Promise<{ text: string | null; groundRules: string | null }> {
	try {
		const res = await getFromExtracted<{ text?: unknown; groundRules?: unknown }>('jkai-core', '/api/jkai/service/identity?surface=shared', {
			timeoutMs: 3000,
		});
		return {
			text: typeof res?.text === 'string' ? res.text : null,
			groundRules: typeof res?.groundRules === 'string' ? res.groundRules : null,
		};
	} catch (err) {
		console.warn('[whatsapp] could not read the default base prompt from Core:', err instanceof Error ? err.message : err);
		return { text: null, groundRules: null };
	}
}
