/**
 * The group engine's separation, as a test: nothing under ./group may import
 * jkai (chat, tools, memory, intel, MCP, workflows, daydream) or the Core
 * client. Only the modules listed here are allowed — a new import has to be
 * added on purpose, with the reason, or CI fails.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(process.cwd(), 'src/lib/integrations/whatsapp/group');

/** Every import the engine may make, and why. */
const ALLOWED: Record<string, string> = {
	'$lib/db': 'its own tables',
	'$lib/db/schema': 'its own tables',
	'drizzle-orm': 'queries',
	'$lib/llm/client': 'the house rule: every model call through the client',
	'@anthropic-ai/sdk': 'the Anthropic route: a plain Messages call on the engine\'s own key, no tools (llm.server.ts only)',
	'$lib/constants/default-models': 'the Anthropic route\'s default model id',
	'$lib/server/models/capabilities': 'whether the fallback model can look at pictures (the model catalogue)',
	'@napi-rs/canvas': 'opening and shrinking a picture before the model sees it (look.server.ts only)',
	'$lib/context/activity': 'cost booking to the whatsapp-group workload',
	'$lib/server/models/workload-settings': 'resolveWhatsAppGroupModel (OpenRouter only)',
	'$lib/models/thinking': 'turning reasoning off on the request',
	'$lib/deepdive/web-search': 'the one outside call: the search balancer, when the group allows search',
	'../contact-policy': 'group policy types and the chat key (pure)',
	'../contacts.server': "the group's own settings (mute, unprompted)",
	'../types': 'WhatsApp message types',
};

function importsOf(src: string): string[] {
	const out: string[] = [];
	for (const m of src.matchAll(/(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]/g)) out.push(m[1]);
	for (const m of src.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push(m[1]);
	return out;
}

describe('the group engine boundary', () => {
	const files = readdirSync(DIR).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));

	it('has files to check', () => {
		expect(files.length).toBeGreaterThan(5);
	});

	for (const f of files) {
		it(`${f} imports only what the engine is allowed`, () => {
			const bad = importsOf(readFileSync(join(DIR, f), 'utf8')).filter((i) => !i.startsWith('./') && !(i in ALLOWED));
			expect(bad).toEqual([]);
		});
	}

	it('the bridge sends group messages to the engine, not to Core', () => {
		const bridge = readFileSync(join(DIR, '..', 'orchestrator-bridge.ts'), 'utf8');
		const start = bridge.indexOf('private async handleGroupMessage(');
		const end = bridge.indexOf('\n\t}\n', start);
		const body = bridge.slice(start, end);
		expect(start).toBeGreaterThan(0);
		expect(body).toContain('engine.reply(');
		expect(body).not.toMatch(/chatTurn|runSharedTurn|recordAndReply|ensureThread|orchestratorChats/);
	});
});
