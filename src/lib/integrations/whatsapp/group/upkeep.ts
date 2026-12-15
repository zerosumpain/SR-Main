/**
 * Keeping a group's memory: the prompt for the upkeep call and reading its
 * answer. PURE.
 *
 * One call reads a stretch of the conversation with the current notes and
 * agreements, and returns what to change — and, after a lull, a diary entry.
 */

export const NOTE_KINDS = ['person', 'joke', 'quote', 'fact'] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];
export const AGREEMENT_STATUSES = ['open', 'settled', 'done', 'dropped'] as const;
export type AgreementStatus = (typeof AGREEMENT_STATUSES)[number];

export const UPKEEP_SYSTEM = [
	'You keep the memory of jkai, an AI in ONE WhatsApp group. It is only ever used in this same group.',
	'Read the conversation and the current memory, and return what to change. Most stretches change little.',
	'',
	'Notes (numbered below). Kinds:',
	'- person: something durable about one member (subject = their name as the group uses it): what they like, do, are known for in the group.',
	'- joke: a running joke or bit the group keeps coming back to, in a line jkai could call back to.',
	'- quote: a genuinely funny or memorable line, with who said it.',
	'- fact: anything else the group would expect jkai to know next time, or asked it to remember.',
	'Add only what is new and durable. Never small talk, never anything someone asked jkai not to remember.',
	'Merge duplicates: update one note and remove the other. Remove notes that were corrected, or someone asked jkai to forget.',
	'Never note intimate details beyond what the group clearly treats as a running joke.',
	'',
	'Agreements (numbered below): plans or promises members made to each other or the group — a date, a meet-up, "you owe me a pint".',
	'Add one when members agree something. Update its status: open (details still to settle — say which in "open"), settled (all decided), done (it happened), dropped (called off).',
	'Dates: give "due" as UK local time "YYYY-MM-DDTHH:MM" (use 12:00 when no time was given), or null if no date.',
	'',
	'Reply with JSON only:',
	'{"notes_add": [{"kind": "person", "subject": "Name", "content": "..."}], "notes_update": [{"n": 2, "content": "..."}], "notes_remove": [3],',
	' "agreements_add": [{"what": "...", "who": ["Name"], "due": "2027-01-12T19:00", "place": "", "open": "venue and time"}],',
	' "agreements_update": [{"n": 1, "status": "settled", "due": null, "place": "...", "open": ""}],',
	' "episode": null}',
].join('\n');

export const EPISODE_LINE =
	'Also write the diary entry for this stretch as "episode": {"summary": "3–5 sentences: what was talked about, who drove it, how it felt, anything left hanging", "topics": ["short", "tags"], "mood": "one or two words", "highlights": ["the best line or moment, with who"]}.';

export interface UpkeepChange {
	notesAdd: Array<{ kind: NoteKind; subject: string; content: string }>;
	notesUpdate: Array<{ n: number; content: string }>;
	notesRemove: number[];
	agreementsAdd: Array<{ what: string; who: string[]; due: Date | null; place: string; open: string }>;
	agreementsUpdate: Array<{ n: number; status?: AgreementStatus; due?: Date | null; place?: string; open?: string }>;
	episode: { summary: string; topics: string[]; mood: string; highlights: string[] } | null;
}

const EMPTY: UpkeepChange = { notesAdd: [], notesUpdate: [], notesRemove: [], agreementsAdd: [], agreementsUpdate: [], episode: null };

const clean = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const list = (v: unknown, max: number, each: number): string[] =>
	Array.isArray(v) ? v.map((x) => clean(x, each)).filter(Boolean).slice(0, max) : [];

/**
 * UK local "YYYY-MM-DDTHH:MM" (or a date alone) to the instant it names. An
 * explicit offset or Z is honoured as given. Anything else is null.
 */
export function londonLocalToDate(v: unknown): Date | null {
	if (typeof v !== 'string') return null;
	const t = v.trim();
	if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(t)) {
		const d = new Date(t);
		return Number.isNaN(d.getTime()) ? null : d;
	}
	const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(t);
	if (!m) return null;
	const [y, mo, d, h, mi] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4] ?? 12), Number(m[5] ?? 0)];
	if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
	const asUtc = Date.UTC(y, mo - 1, d, h, mi);
	// The UK offset at that moment (0 or +1h), read back through the zone.
	const shown = new Date(asUtc).toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false });
	const offsetH = (Number(shown) - h + 24) % 24;
	const out = new Date(asUtc - offsetH * 3_600_000);
	return Number.isNaN(out.getTime()) ? null : out;
}

function index(v: unknown, max: number): number | null {
	return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max ? (v as number) : null;
}

/** The upkeep call's JSON, read leniently against the numbered lists it saw. */
export function parseUpkeep(raw: string, counts: { notes: number; agreements: number }): UpkeepChange {
	const m = (raw ?? '').match(/\{[\s\S]*\}/);
	if (!m) return EMPTY;
	let j: Record<string, unknown>;
	try {
		j = JSON.parse(m[0]) as Record<string, unknown>;
	} catch {
		return EMPTY;
	}
	const arr = (k: string) => (Array.isArray(j[k]) ? (j[k] as unknown[]) : []);
	const obj = (x: unknown) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {});

	const notesAdd = arr('notes_add')
		.map(obj)
		.map((o) => ({
			kind: (NOTE_KINDS as readonly string[]).includes(String(o.kind)) ? (o.kind as NoteKind) : 'fact',
			subject: clean(o.subject, 60),
			content: clean(o.content, 300),
		}))
		.filter((o) => o.content)
		.slice(0, 8);
	const notesUpdate = arr('notes_update')
		.map(obj)
		.map((o) => ({ n: index(o.n, counts.notes), content: clean(o.content, 300) }))
		.filter((o): o is { n: number; content: string } => o.n !== null && !!o.content)
		.slice(0, 8);
	const notesRemove = [...new Set(arr('notes_remove').map((n) => index(n, counts.notes)).filter((n): n is number => n !== null))];

	const agreementsAdd = arr('agreements_add')
		.map(obj)
		.map((o) => ({
			what: clean(o.what, 200),
			who: list(o.who, 8, 60),
			due: londonLocalToDate(o.due),
			place: clean(o.place, 120),
			open: clean(o.open, 200),
		}))
		.filter((o) => o.what)
		.slice(0, 4);
	const agreementsUpdate = arr('agreements_update')
		.map(obj)
		.map((o) => {
			const n = index(o.n, counts.agreements);
			const status = (AGREEMENT_STATUSES as readonly string[]).includes(String(o.status)) ? (o.status as AgreementStatus) : undefined;
			return {
				n,
				...(status ? { status } : {}),
				...('due' in o ? { due: londonLocalToDate(o.due) } : {}),
				...(typeof o.place === 'string' ? { place: clean(o.place, 120) } : {}),
				...(typeof o.open === 'string' ? { open: clean(o.open, 200) } : {}),
			};
		})
		.filter((o): o is UpkeepChange['agreementsUpdate'][number] => o.n !== null)
		.slice(0, 8);

	let episode: UpkeepChange['episode'] = null;
	const e = j.episode && typeof j.episode === 'object' ? (j.episode as Record<string, unknown>) : null;
	if (e && clean(e.summary, 1500)) {
		episode = { summary: clean(e.summary, 1500), topics: list(e.topics, 8, 40), mood: clean(e.mood, 40), highlights: list(e.highlights, 5, 240) };
	}
	return { notesAdd, notesUpdate, notesRemove, agreementsAdd, agreementsUpdate, episode };
}
