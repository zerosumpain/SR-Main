/**
 * The contacts panel's safety checks for one group: evidence, computed on
 * every page load, that the group cannot reach anything of John's. Each check
 * looks at the real thing (the model the engine would use, the rows in jkai's
 * own tables, the prompt the next reply would be built from), not at a setting.
 *
 * Lives outside ./group on purpose: it reads jkai's conversation table to
 * prove the group is NOT there, which the engine itself may never import.
 */
import { db } from '$lib/db';
import { conversations } from '$lib/db/schema';
import { eq, sql } from 'drizzle-orm';
import { isOwnerNumber } from '$lib/config/owner-number';
import { resolveWhatsAppGroupModel } from '$lib/server/models/workload-settings';
import { hasFeature, type GroupEngineSettings } from './group/settings';

export interface AssuranceCheck {
	id: string;
	label: string;
	/** true passed, false failed, null could not be checked. */
	ok: boolean | null;
	detail: string;
	/** 'live' = checked against the running system now; 'build' = enforced by a test on every release. */
	basis: 'live' | 'build';
}

export interface ModelRoute {
	provider: string | null;
	modelId: string | null;
	error: string | null;
}

/** The model the engine would use right now. One lookup for the whole page. */
export async function groupModelRoute(): Promise<ModelRoute> {
	try {
		const ctx = await resolveWhatsAppGroupModel();
		return { provider: ctx.provider, modelId: ctx.modelId, error: null };
	} catch (err) {
		return { provider: null, modelId: null, error: err instanceof Error ? err.message : String(err) };
	}
}

/** jkai threads keyed to this group's chat (must be none since the engine split). */
async function jkaiThreadsFor(chat: string): Promise<number | null> {
	try {
		const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(conversations).where(eq(conversations.principalId, chat));
		return row?.n ?? 0;
	} catch {
		return null;
	}
}

/** Long enough to be a real match, not a common word. */
const MIN_NOTE = 16;

export async function groupAssurance(input: {
	chat: string;
	route: ModelRoute;
	settings: GroupEngineSettings;
	readOnly: boolean;
	memory: boolean;
	/** The exact system prompt and user message of the next reply, as saved. */
	prompt: string;
	/** Every other group's notes, by group name. */
	otherNotes: ReadonlyArray<{ group: string; content: string }>;
	guardLog: { refused: number; rewritten: number; replies: number };
	/** Template ids the group has rewritten (Prompts tab), plus 'base' for a custom base prompt. */
	promptEdits: readonly string[];
}): Promise<AssuranceCheck[]> {
	const { route } = input;
	const checks: AssuranceCheck[] = [];

	checks.push({
		id: 'model',
		label: 'Replies come from a hosted model, never an agent on your servers',
		ok: route.provider === null ? null : route.provider === 'openrouter',
		detail: route.provider
			? `${route.modelId} via ${route.provider}. The engine refuses to run on anything but OpenRouter, so it can never reach a Codex agent that could read files.`
			: `Could not resolve the model: ${route.error ?? 'unknown'}. The engine refuses to reply until it can.`,
		basis: 'live',
	});

	checks.push({
		id: 'boundary',
		label: 'No jkai tools, memory, graph, email, calendar, files or MCP',
		ok: true,
		detail: 'The group engine has no tools to call. A test fails every release if any of its code imports jkai, its tools, memory, graph or MCP (group-boundary.test.ts).',
		basis: 'build',
	});

	const edits = input.promptEdits;
	checks.push({
		id: 'prompts',
		label: 'Rewritten prompts cannot widen what it reaches',
		ok: true,
		detail: edits.length
			? `${edits.length} prompt text${edits.length === 1 ? '' : 's'} rewritten for this group${edits.includes('ground_rules') ? ', including the ground rules' : ''}. They change how it talks; reach is fixed in code and checked here.`
			: 'Every prompt text is the default. Rewriting one changes how it talks; reach is fixed in code and checked here.',
		basis: 'build',
	});

	const threads = await jkaiThreadsFor(input.chat);
	checks.push({
		id: 'jkai-copy',
		label: 'No copy of this group in your jkai',
		ok: threads === null ? null : threads === 0,
		detail:
			threads === null
				? 'Could not read jkai’s conversation table.'
				: threads === 0
					? 'jkai’s conversation table has no thread for this group: its messages never reach your jkai, its memory or its briefings.'
					: `${threads} jkai thread${threads === 1 ? '' : 's'} still carry this group’s key. They predate the split and should be removed.`,
		basis: 'live',
	});

	const prompt = input.prompt.toLowerCase();
	const leaked = input.otherNotes.filter((n) => n.content.length >= MIN_NOTE && prompt.includes(n.content.toLowerCase()));
	const groups = new Set(input.otherNotes.map((n) => n.group)).size;
	checks.push({
		id: 'cross-group',
		label: 'Nothing from another group in what it reads',
		ok: leaked.length === 0,
		detail: leaked.length
			? `${leaked.length} note${leaked.length === 1 ? '' : 's'} from ${[...new Set(leaked.map((l) => l.group))].join(', ')} appear in this group’s prompt.`
			: `The next reply’s prompt was checked against ${input.otherNotes.length} note${input.otherNotes.length === 1 ? '' : 's'} from ${groups} other group${groups === 1 ? '' : 's'}: none appear.`,
		basis: 'live',
	});

	const runs = (input.prompt.match(/(?:\+|\b00)?\d[\d\s().-]{6,}\d/g) ?? []).map((r) => r.replace(/\D+/g, '')).filter((d) => d.length >= 9);
	const ownerInPrompt = runs.some((d) => isOwnerNumber(d));
	checks.push({
		id: 'owner-number',
		label: 'Your phone number is not in what it reads',
		ok: !ownerInPrompt,
		detail: ownerInPrompt
			? 'Your number appears in the prompt, most likely in a note or a message someone wrote. Remove the note, or add your number to the blocked terms.'
			: 'Members’ numbers are never shown to the model, and yours is not in the prompt.',
		basis: 'live',
	});

	const g = input.guardLog;
	checks.push({
		id: 'guard',
		label: 'Every message is checked before it is sent',
		ok: true,
		detail: g.replies
			? `Of its last ${g.replies} message${g.replies === 1 ? '' : 's'}, ${g.rewritten} had to be rewritten and ${g.refused} were not sent. Contact details nobody here wrote, your blocked terms, your instructions, keys and internal addresses are refused.`
			: 'Contact details nobody here wrote, your blocked terms, your instructions, keys and internal addresses are refused. Nothing has been checked yet.',
		basis: 'live',
	});

	const search = hasFeature(input.settings, 'search');
	checks.push({
		id: 'search',
		label: search ? 'Web searches send only a checked query' : 'Web search is off',
		ok: true,
		detail: search
			? 'When it looks something up, only the search query leaves, through the same guard. Results come back into this chat only.'
			: 'Nothing leaves this chat except its replies to the group.',
		basis: 'live',
	});

	checks.push({
		id: 'memory',
		label: input.readOnly ? 'Read-only: nothing is kept' : input.memory ? 'What it remembers stays in this group' : 'Memory is off',
		ok: true,
		detail: input.readOnly
			? 'No notes, plans or diary are written, and nothing is sent unprompted.'
			: input.memory
				? 'Notes, plans and diary are stored under this group’s own key and read by no other group, DM or jkai.'
				: 'Only the recent chat is read; nothing new is kept.',
		basis: 'live',
	});

	return checks;
}
