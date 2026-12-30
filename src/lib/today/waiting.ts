// src/lib/today/waiting.ts
//
// THE one list of what needs the owner (John, 2026-12-24: "I only want one list,
// one collective place it's all managed"). It is drawn whole by Drive's Needs
// attention and by his phone, read and worked by jkai (`needs_me`), and counted by
// the /jkai front page, the home desk and /admin. A new kind of thing that needs
// him goes on here; nothing keeps a second list. PURE: `waiting.server.ts` reads the sources and carries
// the answers out.
//
// An item brings its own words AND its own answers. The app draws whatever it
// is sent, so a new kind of waiting thing, or a better word for an old one,
// needs no new app. The exception is a jkai turn stopped mid-sentence: its
// `gate` is the frame the chat already draws, and it is answered through the
// chat's own route, with its own Face ID.
//

import { fixFor } from '$lib/connectors/fix';
import type { NeedsAttentionItem } from '$lib/connectors/watch-core';
import type { JoinedNote } from '$lib/daydream/joined/joined.server';
import type { PlanView, Serious } from '$lib/brain/types';
import { STAKE_LABEL, STREAM_LABEL, streamsInWords } from '$lib/daydream/joined/shape';
import type { WaitingReason } from '$lib/daydream/think/relevance';
import type { KeyForm } from '$lib/secrets/key-form';
import type { Handoff } from '$lib/selfimprove/handoff';
import type { BacklogItemData } from '$lib/selfimprove/types';
import { troubleSentence, wentWrong, workflowHref, type WorkflowAsking, type WorkflowDay } from '$lib/workflows-client/day';
import type { DoctorStoryCard } from '$lib/workflows-client/doctor-client';
import type { MailAsk } from './mail-asks.server';
import { forTheWall } from '$lib/daydream/mail-words';
import { shortWords, type Changed, type Coming } from './mail-dates';
import { daysTo, londonDay, type Todo } from './needs-state';
import type { NeedsRow } from './site-needs';

/**
 * `now`: jkai has stopped mid-turn and is holding for him.
 * `stopped`: something has given up and will not move until he looks.
 * `due`: nothing has stopped, but something asks it of him: an email, a paper,
 * his own to-do.
 * `later`: nothing is held up; it is for whenever he likes, and is never
 * counted as waiting.
 */
export type WaitingPart = 'now' | 'stopped' | 'due' | 'later';

export type WaitingKind =
  | 'approval' | 'plan' | 'question' | 'key'
  | 'cut' | 'connection' | 'site' | 'flow' | 'build'
  | 'todo' | 'email' | 'document'
  | 'joined' | 'fix' | 'note' | 'idea'
  /** A plan offered or stopped for him, and an ambition's question (`$lib/brain`). `plan` above is a chat turn's. */
  | 'proposal' | 'ambition';

export interface WaitingAnswer {
  op: string;
  label: string;
  tone?: 'yes' | 'no';
  /** It needs words: what to show in the empty box. */
  text?: string;
  /** The phone signs this one with Face ID (`asksFaceId`, `waitingSubject`). */
  faceId?: true;
  /** What it asks jkai, in the item's own `thread` or a new one. The app sends
   *  it, after the site has taken the answer. `op: 'ask'` is only that. */
  ask?: string;
  /** While it is being carried out, when that takes a while. */
  busy?: string;
}

export interface WaitingRow {
  label: string;
  value: string;
}

export interface WaitingItem {
  id: string;
  kind: WaitingKind;
  part: WaitingPart;
  title: string;
  /** One line under the title. */
  detail: string | null;
  /** When it began to wait. */
  at: string | null;
  /** The rest of it, for reading before answering. */
  rows: WaitingRow[];
  answers: WaitingAnswer[];
  /** jkai is writing something for it now, so there is nothing to answer yet
   *  and it is worth looking again shortly. */
  writing?: true;
  /** What he read. Sent back with an answer, so a yes to something that has
   *  changed since is refused rather than spent on the new version. */
  version?: string;
  /** The frame the chat draws, for a turn that is stopped. */
  gate?: { jobId: string; key: string; kind: string; payload: Record<string, unknown> };
  /** What answers it is a key or a password, typed into the app's private form
   *  and sent to `/api/native/keys`, never here. */
  form?: KeyForm;
  /** Its chat, its daydream note, its workflow: pages the app has of its own. */
  thread?: string;
  note?: string;
  flow?: string;
  /** Anywhere else, in the browser. */
  link?: { label: string; url: string };
  /** The day it is wanted by, YYYY-MM-DD. */
  due?: string;
  /** Who is asking: a sender, a file's name. */
  from?: string;
  /** Where to go for it, on the site or off it. */
  href?: string;
  /** About money owed, sign-ins, school or health: listed, but not for the front page. */
  quiet?: true;
}

export interface WaitingList {
  /** Everything that needs him: all but `later`. Ideas do not wait on anybody. */
  count: number;
  items: WaitingItem[];
  /** How many more ideas there are than were sent. */
  moreIdeas: number;
  /** What could not be read, so the page never says "nothing" when it does not know. */
  missing: string[];
  /** What he has put off, soonest back first. Not in the count. */
  putOff?: WaitingItem[];
}

const DAY = 86_400_000;

const oneLine = (s: string | null | undefined, max = 200): string => {
  const line = (s ?? '').replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
};
const orNull = (s: string): string | null => s || null;
const rows = (...all: [string, string | null | undefined][]): WaitingRow[] =>
  all.map(([label, value]) => ({ label, value: (value ?? '').trim() })).filter((r) => r.value);
const bullets = (list: readonly string[] | undefined): string => (list ?? []).map((s) => s.trim()).filter(Boolean).join('\n');
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** A model's list, a line each, without its dashes. */
const lines = (text: string): string[] => text.split('\n').map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean);
/** `zerosumpain/SR-Health`, as he says it. */
const short = (repo: string): string => repo.replace(/^.*\//, '');

// ── jkai, stopped mid-turn ─────────────────────────────────────────────────

export interface GateRow {
  jobId: string;
  key: string;
  /** The frame's own type: `confirm`, `plan`, `clarify`, `secret_request`. */
  kind: string;
  conversationId: string | null;
  payload: Record<string, unknown>;
  openedAt: string;
  /** Its turn's state. Only `gated` and `running` can still take an answer. */
  status: string;
}

/** How long a cut-off turn is worth mentioning. After that he has moved on. */
const CUT_FOR = DAY;

interface GateWords {
  kind: WaitingKind;
  title: string;
  detail: string | null;
}

function gateWords(g: GateRow): GateWords | null {
  const p = g.payload;
  const text = (v: unknown): string => (typeof v === 'string' ? v : '');
  if (g.kind === 'confirm') {
    const card = (p.card ?? {}) as { title?: unknown; rows?: unknown };
    const said = (Array.isArray(card.rows) ? card.rows : [])
      .map((r) => oneLine(text((r as { value?: unknown })?.value), 60))
      .filter(Boolean);
    const title = oneLine(text(card.title) || text(p.prompt).split('\n')[0], 120);
    return { kind: 'approval', title: title || 'jkai wants a yes', detail: orNull(said.slice(0, 2).join(' · ')) };
  }
  if (g.kind === 'plan') {
    const plan = (p.plan ?? {}) as { summary?: unknown; steps?: unknown };
    const steps = Array.isArray(plan.steps) ? plan.steps.length : 0;
    return { kind: 'plan', title: 'Go ahead with this plan?', detail: orNull(oneLine(text(plan.summary)) || (steps ? `${steps} ${steps === 1 ? 'step' : 'steps'}` : '')) };
  }
  if (g.kind === 'clarify') {
    const asked = (Array.isArray(p.questions) ? p.questions : []).map((q) => text((q as { text?: unknown })?.text)).filter(Boolean);
    if (!asked.length) return null;
    return { kind: 'question', title: oneLine(asked[0], 160), detail: asked.length > 1 ? `And ${asked.length - 1} more to answer` : 'jkai needs this to carry on' };
  }
  if (g.kind === 'secret_request') {
    const title = text((p.form as { title?: unknown } | undefined)?.title) || text(p.title);
    return { kind: 'key', title: oneLine(title, 120) || 'jkai needs a key', detail: orNull(oneLine(text(p.reason))) };
  }
  return null;
}

export function gateItem(g: GateRow, now: Date): WaitingItem | null {
  const said = gateWords(g);
  if (!said) return null;
  const at = g.openedAt;
  const thread = g.conversationId ?? undefined;
  if (g.status === 'gated' || g.status === 'running') {
    return {
      id: `gate:${g.jobId}:${g.key}`, kind: said.kind, part: 'now', title: said.title, detail: said.detail, at, rows: [], answers: [],
      gate: { jobId: g.jobId, key: g.key, kind: g.kind, payload: g.payload }, thread,
      ...(g.kind === 'secret_request' && g.payload.form ? { form: g.payload.form as KeyForm } : {}),
    };
  }
  // The turn died holding for him (a restart, usually). Nothing can take the
  // answer any more, so it says that instead of offering a button that fails.
  if (g.status !== 'interrupted' || !thread || now.getTime() - Date.parse(at) > CUT_FOR) return null;
  // A plan's title is the question; what it was for is the line under it.
  const what = said.kind === 'plan' && said.detail ? said.detail : said.title;
  return {
    id: `cut:${g.jobId}`, kind: 'cut', part: 'stopped', title: oneLine(what, 120), at, thread, rows: [],
    detail: 'jkai was cut off while it waited for you',
    answers: [{ op: 'ask', label: 'Ask it again', tone: 'yes', ask: `You were cut off while you waited for my answer on this: ${oneLine(what, 300)} Please pick it up again from there.` }],
  };
}

/** Off the list for a week, or until the day before it is due. */
const NOT_NOW: WaitingAnswer = { op: 'snooze', label: 'Not now' };

// ── Connections and workflows ──────────────────────────────────────────────

export function connectionItem(c: NeedsAttentionItem): WaitingItem {
  const signIn = c.status === 'auth_expired';
  // How it is really repaired: typed into a form, done on one page, or neither,
  // and then it says so and offers nothing to press.
  const { form, web, note } = fixFor(c);
  const todo = note ?? form?.note ?? c.fixHint;
  const link = web ?? (form ? { label: 'Do it on the website instead', url: c.fixUrl } : undefined);
  return {
    id: `link:${c.id}`, kind: 'connection', part: 'stopped',
    title: signIn ? `${c.label} needs signing in again` : `${c.label} has stopped working`,
    detail: orNull(oneLine(form?.why ?? todo ?? c.detail)),
    at: c.since,
    rows: rows(['What it said', c.detail], ['What to do', todo]),
    answers: [NOT_NOW],
    href: c.fixUrl.replace(/^https:\/\/strangeramblings\.com(?=\/)/, '') || '/admin/connections',
    ...(link ? { link } : {}),
    ...(form ? { form } : {}),
  };
}

/** What jkai is told when it is handed something broken. */
const fixWords = (what: string, said: string | null | undefined): string =>
  `${what}${said ? ` It said “${oneLine(said, 300)}”.` : ''} Find out why, tell me in a line or two, and fix it if you can.`;

/** Answered on the workflow's own page, which the app has and which keeps the
 *  half-built workflow beside the question. */
export const askingItem = (w: WorkflowAsking): WaitingItem => ({
  id: `flow-build:${w.slug}`, kind: 'flow', part: 'stopped', title: w.title, detail: oneLine(w.question ?? '') || 'jkai has a question before it can build it', at: w.at,
  rows: [], answers: [], flow: w.slug,
});

export function flowItems(day: WorkflowDay | null): WaitingItem[] {
  if (!day) return [];
  const stopped = day.waiting.map((w): WaitingItem => ({
    id: `flow-ask:${w.slug ?? w.title}`, kind: 'flow', part: 'stopped', title: w.title, detail: 'It has stopped until you answer', at: w.at,
    rows: [], answers: [], ...(w.slug ? { flow: w.slug } : {}), link: { label: 'Answer it on the website', url: workflowHref(w.slug) },
  }));
  const failed = day.rows.filter(wentWrong).map((r): WaitingItem => ({
    id: `flow:${r.workflowId}`, kind: 'flow', part: 'stopped', title: r.title, detail: troubleSentence(r), at: r.lastAt,
    rows: rows(['What it said', r.error]),
    answers: [
      { op: 'run', label: 'Run it again', tone: 'yes' },
      { op: 'ask', label: 'Ask jkai to fix it', ask: fixWords(`The workflow “${r.title}” went wrong. ${troubleSentence(r)}.`, r.error) },
    ],
    ...(r.slug ? { flow: r.slug } : {}),
  }));
  return [...stopped, ...failed];
}

// ── The workflow doctor ────────────────────────────────────────────────────

/** The doctor's notes on the timer that runs every two minutes for the site's
 *  own sake. The desk leaves it out for the same reason: it is not his, and it
 *  misses a beat at every release. */
const HOUSEKEEPING = 'Daydream commissioning maintenance';
/** A note that only says "sign in again" says nothing the connection does not. */
const SIGN_IN = new Set(['expired-oauth', 'missing-credential']);

export type DoctorNote = Pick<DoctorStoryCard, 'id' | 'status' | 'fixKind' | 'workflowId' | 'workflowName' | 'canvasSlug' | 'symptom' | 'cause' | 'fix' | 'occurrences' | 'lastSeen'>;

const flowName = (name: string): string => {
  const plain = name.replace(/^canvas:/, '').replace(/[-_]+/g, ' ').trim();
  return capital(plain || 'A workflow');
};

/**
 * One item per workflow, however many notes the doctor has on it. A workflow
 * that is already listed as failed takes the doctor's cause as rows of its own
 * instead: one broken thing is one item.
 */
export function withFixes(flows: WaitingItem[], notes: readonly DoctorNote[], connectionsDown: boolean): { flows: WaitingItem[]; fixes: WaitingItem[] } {
  const byFlow = new Map<string, DoctorNote[]>();
  for (const n of notes) {
    if (n.status !== 'proposed' || n.workflowName === HOUSEKEEPING) continue;
    if (connectionsDown && SIGN_IN.has(n.fixKind)) continue;
    byFlow.set(n.workflowId, [...(byFlow.get(n.workflowId) ?? []), n]);
  }
  const out = flows.map((f) => {
    const found = f.id.startsWith('flow:') ? byFlow.get(f.id.slice('flow:'.length)) : undefined;
    if (!found) return f;
    byFlow.delete(f.id.slice('flow:'.length));
    return { ...f, rows: [...f.rows, ...rows(['Why', found[0].cause], ['The fix', found[0].fix])] };
  });
  const fixes = [...byFlow.values()].map((all): WaitingItem => {
    const n = all[0];
    const name = flowName(n.workflowName);
    return {
      id: `fix:${n.workflowId}`, kind: 'fix', part: 'later', title: `${name} keeps going wrong`, detail: orNull(oneLine(n.cause)), at: n.lastSeen,
      rows: rows(
        ['What happens', n.symptom],
        ['Why', n.cause],
        ['The fix', n.fix],
        ['Seen', n.occurrences ? `${n.occurrences} ${n.occurrences === 1 ? 'time' : 'times'}` : null],
        ['Also', all.length > 1 ? `${all.length - 1} more ${all.length === 2 ? 'note' : 'notes'} on the same workflow` : null],
      ),
      answers: [
        { op: 'fix', label: 'Fix it with jkai', tone: 'yes', ask: fixWords(`The workflow “${name}” keeps going wrong. The doctor thinks this is why: ${oneLine(n.cause, 300)} It suggests: ${oneLine(n.fix, 300)}`, n.symptom) },
        { op: 'leave', label: 'Leave it', tone: 'no' },
      ],
      ...(n.canvasSlug ? { flow: n.canvasSlug } : {}),
    };
  });
  return { flows: out, fixes };
}

// ── Finished work ──────────────────────────────────────────────────────────

/** A yes that sets Claude Code going. It is signed for. */
const GOES = { tone: 'yes', faceId: true } as const;

/**
 * Does this answer need Face ID? The rule the ROUTE goes by. What an item says
 * about its own answers is only there so the phone can ask in time, and a test
 * holds the two together.
 */
export const asksFaceId = (id: string, op: string): boolean =>
  id.startsWith('build:') || (id.startsWith('idea:') && op === 'accept') || (id.startsWith('prop:') && op === 'sign');

export interface ReadyRow {
  slug: string;
  title: string;
  detail: string;
  criteria: readonly string[];
  handoff: Handoff;
}

/**
 * Something Claude Code has finished, for him to try. Merging it stays on the
 * site, beside its checks and what it would do; from here he can open it, or
 * send it back.
 */
export function readyItem(i: ReadyRow, desk: string): WaitingItem | null {
  const h = i.handoff;
  if (h.state !== 'ready' || h.approvedAt) return null;
  return {
    id: `build:${i.slug}`, kind: 'build', part: 'stopped', title: oneLine(i.title, 120), at: h.at, version: h.at,
    detail: 'Ready for you to test',
    rows: rows(['What it does', i.detail], ['It must', bullets(i.criteria)], ['Last note', h.note], ['In', h.repo]),
    answers: [{ op: 'back', label: 'Send it back', text: 'What is wrong with it?', tone: 'no', faceId: true }],
    link: h.link ? { label: 'Try it', url: h.link } : { label: 'Open it on the site', url: desk },
  };
}

// ── Daydream ───────────────────────────────────────────────────────────────

export interface NoteRow {
  id: string;
  title: string;
  reason: WaitingReason;
  reasonLabel: string;
  createdAt: string;
}

/** Answered on the note itself, which the app already draws with its answers. */
export const noteItem = (n: NoteRow): WaitingItem => ({
  id: `note:${n.id}`, kind: 'note', part: 'later', title: n.title, detail: n.reasonLabel, at: n.createdAt, rows: [], answers: [], note: n.id,
});

// ── What goes together ───────────────────────────────

/** What the button says, by what the press does. The whole of it is in the rows. */
const PRESS: Record<string, string> = {
  reminder: 'Set the reminder', calendar_event: 'Put it in the diary', calendar_move: 'Move it in the diary', calendar_batch: 'Put them in the diary', event_hold: 'Hold the time',
  email_draft: 'Draft the email', track: 'Track it', watch: 'Keep watch', home: 'Do it now',
};
const undoFor = (n: JoinedNote): WaitingAnswer[] => (n.press?.undoable ? [{ op: 'undo', label: 'Undo' }] : []);

/** The emails on the list that a join is about: `mail:` items with a row of their own otherwise. */
export const mailIn = (n: Pick<JoinedNote, 'parts'>, mail: readonly MailAsk[]): MailAsk[] => mail.filter((m) => n.parts.some((p) => p.ref === `email:${m.id}`));

/** The emails he has not put off: one he has is no part of what a join asks. */
export const notPutOff = (mail: readonly MailAsk[], later: Readonly<Record<string, string>>, now: Date): MailAsk[] => mail.filter((m) => !(later[`mail:${m.id}`] > londonDay(now)));

/**
 * Things from different places that matter more together (`daydream/joined`).
 * What it says first is why. `mail` is what the list asks of him by email: one
 * of those in the join has no row of its own while the join is there, so the
 * join takes its place among what is asked of him, its date and its Done.
 */
export function joinedItem(n: JoinedNote, mail: readonly MailAsk[] = []): WaitingItem {
  const asked = mailIn(n, mail);
  const due = [n.until, ...asked.map((m) => m.due)].filter((d): d is string => !!d).sort()[0];
  const press = n.press;
  const sources = n.parts.map((p) => `${STREAM_LABEL[p.stream].toLowerCase()} “${p.title}”`).join(', ');
  return {
    id: `joined:${n.id}`, kind: 'joined', part: asked.length ? 'due' : 'later', title: oneLine(n.title, 140), detail: oneLine(n.why, 200), at: n.createdAt,
    rows: rows(
      ['What it found', n.summary], ['What to do', n.next], ['The button', press && !press.done ? press.label : null],
      ...asked.map((m): [string, string] => ['The email asks', oneLine(m.what, 240)]), ['At stake', `${STAKE_LABEL[n.stake]}, ${n.worth} out of 100`], ...n.parts.map((p): [string, string] => [STREAM_LABEL[p.stream], p.title]),
    ),
    answers: press?.done ? undoFor(n) : [
      ...(press ? [{ op: 'do', label: PRESS[press.kind] ?? 'Do it', tone: 'yes' as const, busy: 'Doing it now' }] : []),
      { op: 'ask', label: 'Sort it with jkai', ask: `Sort this out with me: “${oneLine(n.title, 140)}”. It is daydream note ${n.id}, from my ${sources}. Read the note and what it rests on, check it still holds, then do what you can and tell me what only I can do.` },
      asked.length ? DONE : { op: 'good', label: 'Good to know' }, NOT_NOW, { op: 'no', label: 'Not this one', tone: 'no' },
    ],
    href: `/jkai/daydreams?note=${encodeURIComponent(n.id)}`,
    ...(due ? { due } : {}),
    from: streamsInWords(n.parts.map((p) => p.stream)),
    ...(n.parts.some((p) => p.quiet) || !forTheWall({ category: null, words: `${n.title} ${n.why}` }) ? { quiet: true as const } : {}),
  };
}

// ── Ideas ────────────────────────────────────────────

/** Kinds something can be done with. An `engine` idea is a note about itself. */
const BUILDABLE = new Set<BacklogItemData['kind']>(['feature', 'tool', 'source', 'watch']);
/** What the backlog keeps against one he said no to here, so it stays gone. */
export const TURNED_DOWN = 'Turned down on the phone.';

const asks = (i: BacklogItemData): number => i.citations?.length ?? 0;

/** Words every other idea has in its title. */
const COMMON = new Set(
  ('a an and as at by for from in into it of on or our out the their to up via when with your '
    + 'add automate automated build create enable expose improve integrate integration make new provide set surface '
    + 'api apis app assistant data daydream feature feed jkai news page signal site source tool uk').split(' '),
);
const subject = (title: string): Set<string> =>
  new Set(title.toLowerCase().split(/[^a-z0-9]+/).map((w) => (w.length > 4 ? w.replace(/s$/, '') : w)).filter((w) => w.length > 1 && !COMMON.has(w)));

/**
 * Are these two about one thing? Looser than `isSameIdea`, which decides what
 * is MERGED and so must be sure: “Event discovery via Ticketmaster” and “Add
 * Ticketmaster as a Daydream event-discovery source” pass that as two. Nothing
 * is lost here by being wrong. The other one waits its turn.
 */
function alike(a: Set<string>, b: Set<string>): boolean {
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return shared >= 2 && shared / Math.min(a.size, b.size) >= 0.6;
}

const candidate = (i: BacklogItemData, maxAttempts: number): boolean =>
  i.status === 'open' && BUILDABLE.has(i.kind) && !i.buildRef && !i.commissionId && !i.foldedInto && !i.grooming?.acceptedAt && i.attempts < maxAttempts;
/** Decided already: built, building, in the queue, or turned down here. */
const settled = (i: BacklogItemData): boolean => i.status === 'shipped' || !!i.buildRef || !!i.grooming?.acceptedAt || i.parkedReason === TURNED_DOWN;

/**
 * The ideas worth putting to him, best first: what matters most, then what
 * keeps coming up, then the newest. One that is about the same thing as
 * another on the list, or as something already decided, is left out.
 * `all` is the whole backlog, whatever its state.
 */
export function bestIdeas(all: readonly BacklogItemData[], maxAttempts: number, wanted: number): { ideas: BacklogItemData[]; more: number } {
  const open = all.filter((i) => candidate(i, maxAttempts))
    .sort((a, b) => a.priority - b.priority || asks(b) - asks(a) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  const seen = all.filter(settled).map((i) => subject(i.title));
  const ideas: BacklogItemData[] = [];
  let at = 0;
  // Only as far as it has to go: there are hundreds, and this is a page load.
  for (; at < open.length && ideas.length < wanted; at++) {
    const about = subject(open[at].title);
    if (seen.some((s) => alike(s, about))) continue;
    seen.push(about);
    ideas.push(open[at]);
  }
  return { ideas, more: open.length - at };
}

/** The others still open about the same thing: “not now” is about all of them. */
export function likeIt(item: BacklogItemData, all: readonly BacklogItemData[], maxAttempts: number): BacklogItemData[] {
  const about = subject(item.title);
  return all.filter((i) => i.slug !== item.slug && candidate(i, maxAttempts) && alike(about, subject(i.title)));
}

const LATER: WaitingAnswer = { op: 'later', label: 'Not now' };
const NO: WaitingAnswer = { op: 'no', label: 'No', tone: 'no' };

function raised(i: BacklogItemData): string | null {
  const n = asks(i);
  if (n < 2) return null;
  const since = new Date(i.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Europe/London' });
  return `${n} times since ${since}`;
}

/** The question-miner files its ideas as “[tool for jkai] why Value: what
 *  Integration path: how”. */
function parts(detail: string): { why: string; value: string; how: string } {
  const [said, how = ''] = detail.replace(/^\s*\[[^\]]{1,60}\]\s*/, '').split(/\s*Integration path:\s*/, 2);
  const [why, value = ''] = said.split(/\s*\bValue:\s*/, 2);
  return { why, value, how };
}

/** Which brief he read, so what is built is what he said yes to. Plain
 *  characters only, as everything Face ID may sign has to be. */
export const ideaVersion = (i: Pick<BacklogItemData, 'grooming'>): string | undefined =>
  i.grooming ? `${i.grooming.revision}:${i.grooming.groomedAt}` : undefined;

/** An idea on its own, or with the brief jkai has written for it. */
export function ideaItem(i: BacklogItemData): WaitingItem {
  const base = { id: `idea:${i.slug}`, kind: 'idea' as const, part: 'later' as const, title: oneLine(i.title, 140), at: i.createdAt };
  const brief = i.grooming;
  if (!brief) {
    const { why, value, how } = parts(i.detail ?? '');
    return {
      ...base,
      detail: orNull(oneLine(value || why)),
      rows: value ? rows(['What you would get', value], ['Why', why], ['How', how], ['Come up', raised(i)]) : rows(['The idea', why], ['Come up', raised(i)]),
      answers: [{ op: 'brief', label: 'Yes, plan it', tone: 'yes', busy: 'jkai is writing the plan' }, LATER, NO],
    };
  }
  return {
    ...base,
    version: ideaVersion(i),
    detail: orNull(oneLine(brief.assistantSummary || brief.outcome)),
    rows: rows(
      ['What you would get', brief.outcome],
      ['Done when', bullets(brief.acceptanceCriteria)],
      ['Left out', bullets(brief.nonGoals)],
      ['It is guessing that', bullets(brief.assumptions)],
      ['Still open', bullets(brief.openQuestions)],
      ['Size', `${capital(brief.effort)}, ${brief.risk} risk`],
    ),
    answers: [{ op: 'accept', label: 'Yes, build it', ...GOES }, LATER, NO],
  };
}

// ── The list ───────────────────────────────────────────────────────────────

// ── What is asked of him: email, papers, his own to-dos, the site itself ───

const say = (day: string) => {
  // From parts: ICU's short September is "Sept" on newer Node.
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).formatToParts(new Date(`${day}T00:00:00Z`));
  const get = (t: string) => parts.find((p) => p.type === t)?.value.slice(0, 3) ?? '';
  return `${get('weekday')} ${get('day')} ${get('month')}`;
};
/** "By Mon 28 Dec", "Due today", "Was due Tue 22 Dec". */
export function dueWords(due: string | null | undefined, now: Date): string {
  if (!due) return '';
  const days = daysTo(due, now);
  return days < 0 ? `Was due ${say(due)}` : days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `By ${say(due)}`;
}
const joined = (...parts: (string | null | undefined)[]): string | null => parts.filter(Boolean).join(' · ') || null;
const DONE: WaitingAnswer = { op: 'done', label: 'Done', tone: 'yes' };

export function emailItem(m: MailAsk, now: Date): WaitingItem {
  return {
    id: `mail:${m.id}`, kind: 'email', part: 'due', title: oneLine(m.what, 240), detail: joined(dueWords(m.due, now), m.from), at: m.at,
    rows: rows(['Email', m.title], ['Sent', say(m.at.slice(0, 10))], ['Here because', m.why]),
    answers: [DONE, NOT_NOW, { op: 'ask', label: 'Do it with jkai', ask: `Help me with this email${m.from ? ` from ${m.from}` : ''}: “${oneLine(m.title, 200)}”. It asks: ${oneLine(m.what, 300)} Read it, then do or draft what you can.` }],
    ...(m.due ? { due: m.due } : {}),
    ...(m.from ? { from: m.from } : {}),
    ...(m.url ? { link: { label: 'Open the email', url: m.url }, href: m.url } : {}),
    ...(forTheWall({ category: m.category, words: `${m.title} ${m.what}` }) ? {} : { quiet: true as const }),
  };
}

/** One paper in Drive that asks for something (SR-Drive's `/api/files/attention`). */
export interface PaperAsk {
  fileId: string;
  name: string;
  docType: string;
  action: string;
  due: string | null;
}

export function documentItem(d: PaperAsk, now: Date): WaitingItem {
  const file = d.name.replace(/^.*\//, '');
  const href = `/drive?file=${encodeURIComponent(d.fileId)}`;
  return {
    id: `doc:${d.fileId}`, kind: 'document', part: 'due', title: oneLine(d.action, 240), detail: joined(dueWords(d.due, now), oneLine(file, 80)), at: null,
    rows: rows(['Document', d.name]),
    answers: [DONE, NOT_NOW],
    ...(d.due ? { due: d.due } : {}),
    from: file, href, link: { label: 'Open the document', url: `https://strangeramblings.com${href}` },
    // A paper's own words are not sorted into kinds: only what it says can tell.
    ...(forTheWall({ category: null, words: `${d.name} ${d.action}` }) ? {} : { quiet: true as const }),
  };
}

/**
 * A question an ambition has for him (`$lib/brain`). His sentence may be about
 * his health or his family, so every one is quiet. It is `due` only where his
 * answer is holding up something with a date.
 */
export const ambitionItem = (a: { ambitionId: string; words: string; ask: { id: string; text: string; at: string }; by: string | null }): WaitingItem => ({
  id: `amb:${a.ambitionId}:${a.ask.id}`, kind: 'ambition', part: a.by ? 'due' : 'later', title: oneLine(a.ask.text, 240), detail: oneLine(a.words, 200), at: a.ask.at,
  rows: [], answers: [{ op: 'answer', label: 'Answer', text: 'Your answer' }, NOT_NOW], quiet: true, href: `/jkai/ambitions/${encodeURIComponent(a.ambitionId)}`,
  ...(a.by ? { due: a.by } : {}),
});

export const todoItem = (t: Todo, now: Date): WaitingItem => ({
  id: `todo:${t.id}`, kind: 'todo', part: 'due', title: t.text, detail: joined(dueWords(t.due, now)), at: t.at, rows: [],
  answers: [DONE, NOT_NOW, { op: 'ask', label: 'Do it with jkai', ask: `This is on my list: ${t.text} Do it, or as much of it as you can.` }],
  ...(t.due ? { due: t.due } : {}),
  ...(forTheWall({ category: null, words: t.text }) ? {} : { quiet: true as const }),
});

/** The site's own house-keeping, from the lines /admin has always written (`site-needs.ts`). */
export const siteItem = (r: NeedsRow): WaitingItem => ({
  id: `site:${r.id}`, kind: 'site', part: r.tone === 'watch' ? 'later' : 'stopped', title: r.text, detail: r.detail ?? null, at: null, rows: [], answers: [NOT_NOW],
  href: r.href.startsWith('#') ? `/admin${r.href}` : r.href,
  link: { label: 'Open it on the website', url: `https://strangeramblings.com${r.href.startsWith('#') ? `/admin${r.href}` : r.href}` },
});

// ── jkai's plans ───────────────────────────────────────────────────────────

/** What to say to jkai to have a plan changed. The old one closes when the new one is offered. */
export const changeAsk = (plan: { id: string; title: string }, words = ''): string =>
  `I want to change your plan "${plan.title}" (plan ${plan.id}) before I agree to it.${words ? ` ${words.slice(0, 500)}` : ' Ask me what to change.'} Then offer a new plan that replaces it.`;

/** An offer this close to going quiet is shown with its day. */
const RUNS_OUT_SOON = 3 * DAY;
/** His money and his family. With `forTheWall`, what is not written large on the front page. */
const PRIVATE_PLAN = /[£$€]|\b(?:pay|paid|payment|money|bank|salary|pension|mortgage|insurance|tax|bill|price|cost|debt|family|wife|husband|partner|sons?|daughters?|child|children|kids?|mum|dad|birthday)\b/i;
const VERB: Partial<Record<Serious, string>> = { message: 'Send it', spend: 'Pay it', delete: 'Delete it', publish: 'Publish it' };

const exactLines = (s: PlanView['steps'][number]): string => s.exact.map((e) => `${e.label}: ${e.value}`).join('\n');

/**
 * A plan of jkai's that wants him: offered, stopped for his yes or his answer,
 * or stopped part way. `runsOut`: when an offer goes quiet. A step he signs for
 * answers with `sign`, which the phone signs with Face ID (`asksFaceId`).
 */
export function proposalItem(plan: PlanView, o: { runsOut?: string | null; now?: Date } = {}): WaitingItem {
  const now = o.now ?? new Date();
  const asked = plan.asks ? plan.steps.find((s) => s.id === plan.asks!.step) : undefined;
  const yes = (label: string): WaitingAnswer => (plan.faceId ? { op: 'sign', label, ...GOES } : { op: 'do', label, tone: 'yes' });
  const talk = (label: string): WaitingAnswer => ({ op: 'ask', label, ask: changeAsk(plan) });
  const stop: WaitingAnswer = { op: 'stop', label: 'Stop the plan', tone: 'no' };
  const failed = plan.state === 'failed';
  const stuck = failed ? plan.steps.find((s) => s.state === 'unsure' || s.state === 'failed') : undefined;
  const soon = plan.state === 'offered' && !!o.runsOut && Date.parse(o.runsOut) - now.getTime() < RUNS_OUT_SOON;
  const said = [plan.title, plan.why, plan.asks?.text, stuck?.proof, ...plan.steps.map((s) => `${s.title} ${exactLines(s)}`)].join(' ');
  // What serves an ambition says what it is about, as its questions do.
  const quiet = !!plan.ambitionId || !forTheWall({ category: null, words: said }) || PRIVATE_PLAN.test(said) || plan.steps.some((s) => s.serious === 'spend');
  return {
    id: `prop:${plan.id}`,
    kind: 'proposal',
    part: failed ? 'stopped' : plan.state === 'waiting' ? 'now' : soon ? 'due' : 'later',
    title: oneLine(plan.title, 160),
    detail: orNull(
      oneLine(
        failed
          ? (stuck?.proof ?? 'It stopped part way.')
          : plan.asks?.kind === 'words'
            ? plan.asks.text
            : plan.asks
              ? `Stopped for your yes: ${plan.asks.text}`
              : plan.why,
        240,
      ),
    ),
    at: plan.offeredAt,
    rows: rows(
      ...(asked && plan.asks?.kind === 'yes' ? ([['Exactly', exactLines(asked)]] as [string, string][]) : []),
      ['What it will do', plan.steps.map((s) => `${s.seq}. ${s.title}${s.state === 'done' ? ' (done)' : s.state === 'unsure' ? ' (may have happened)' : ''}`).join('\n')],
      // What each will really be called with: the titles above are jkai's own words for it.
      ...plan.steps.filter((s) => (s.kind === 'act' || s.kind === 'read') && s.state !== 'done' && !(s === asked && plan.asks?.kind === 'yes')).map((s) => [s.title, exactLines(s)] as [string, string]),
      ['Checked', bullets(plan.checked)],
      ['Touches', bullets(plan.touches)],
    ),
    answers: failed
      ? [{ op: 'seen', label: 'Seen it' }, talk('Talk about it')]
      : plan.asks?.kind === 'words'
        ? [{ op: 'answer', label: 'Answer', text: 'Your answer' }, stop]
        : plan.asks
          ? [yes((asked?.serious && VERB[asked.serious]) || 'Do it'), stop]
          : [yes('Do it'), { op: 'notnow', label: 'Not now', tone: 'no' }, talk('Change it')],
    version: plan.version,
    ...(soon ? { due: londonDay(new Date(o.runsOut!)) } : {}),
    ...(plan.thread ? { thread: plan.thread } : {}),
    ...(plan.note ? { note: plan.note } : {}),
    ...(plan.ambitionId ? { href: `/jkai/ambitions/${encodeURIComponent(plan.ambitionId)}` } : {}),
    ...(quiet ? { quiet: true as const } : {}),
  };
}

/** Everything goes somewhere: its chat, its workflow, its note. */
function withHref(i: WaitingItem): WaitingItem {
  const href = i.thread ? `/jkai?c=${encodeURIComponent(i.thread)}` : i.flow ? workflowHref(i.flow) : i.note ? `/jkai/daydreams?note=${encodeURIComponent(i.note)}` : i.link?.url.replace(/^https:\/\/strangeramblings\.com(?=\/)/, '');
  return href ? { ...i, href } : i;
}

/** The list with the rest of what is ahead: Drive's page and jkai read this one. */
export interface NeedsList extends WaitingList {
  /** Dates coming in papers, email and the family calendar, soonest first. */
  coming: ComingLine[];
  /** Prices and terms that moved on something he has, newest first. */
  changed: Changed[];
}
export type ComingLine = Coming & { fileId?: string; quiet?: true };

/** A date in one of his papers that nothing is asked about (`/api/files/attention`). */
export interface PaperDate {
  fileId: string;
  name: string;
  label: string;
  date: string;
  days: number;
}

export const comingLines = (papers: readonly PaperDate[], coming: readonly Coming[]): ComingLine[] =>
  [
    ...papers.map((d): ComingLine => ({ id: `${d.fileId}:${d.date}:${d.label}`.slice(0, 180), day: d.date, days: d.days, what: shortWords(d.label), from: d.name.replace(/^.*\//, ''), mailId: null, title: null, url: `/drive?file=${encodeURIComponent(d.fileId)}`, amount: null, category: 'document', fileId: d.fileId })),
    ...coming,
  ]
    .map((c): ComingLine => (forTheWall({ category: c.category, words: `${c.what} ${c.from ?? ''}` }) ? c : { ...c, quiet: true }))
    .sort((a, b) => a.day.localeCompare(b.day));

/** Apart what he has put off and whose day has not come. Nothing jkai is holding for can be. */
export function splitPutOff(items: readonly WaitingItem[], later: Readonly<Record<string, string>>, now: Date): { on: WaitingItem[]; off: WaitingItem[] } {
  const today = londonDay(now);
  const until = (i: WaitingItem) => (i.part !== 'now' && later[i.id] > today ? later[i.id] : null);
  return {
    on: items.filter((i) => !until(i)),
    off: items.filter(until).sort((a, b) => later[a.id].localeCompare(later[b.id])).map((i) => ({ ...withHref(i), detail: `Back on ${say(later[i.id])}`, answers: [{ op: 'unsnooze', label: 'Bring it back' }] })),
  };
}

/**
 * For the app as it is: it knows three parts and drops an item in any other, and
 * calls what counts "stopped until you look". So what is asked of him is under
 * "When you like" there, first, and stays out of that count.
 */
export function forPhone(list: WaitingList): WaitingList {
  return {
    count: list.items.filter((i) => i.part === 'now' || i.part === 'stopped').length,
    items: list.items.map((i) => (i.part === 'due' ? { ...i, part: 'later' as const } : i)),
    moreIdeas: list.moreIdeas,
    missing: list.missing,
  };
}

const PARTS: readonly WaitingPart[] = ['now', 'stopped', 'due', 'later'];
const KINDS: readonly WaitingKind[] = ['approval', 'plan', 'question', 'key', 'proposal', 'ambition', 'cut', 'connection', 'site', 'flow', 'build', 'todo', 'email', 'document', 'joined', 'fix', 'note', 'idea'];

/** What jkai holds for comes longest-held first, what is asked of him soonest due first. The rest is by kind, newest first; ideas and joins keep their rank. */
export function assemble(items: readonly WaitingItem[], more: { moreIdeas: number; missing: string[] }): WaitingList {
  const at = (i: WaitingItem) => (i.at ? Date.parse(i.at) : 0) || 0;
  const sorted = items
    .map((item, ix) => ({ item, ix }))
    .sort((a, b) => {
      const part = PARTS.indexOf(a.item.part) - PARTS.indexOf(b.item.part);
      if (part) return part;
      if (a.item.part === 'now') return at(a.item) - at(b.item);
      if (a.item.part === 'due') return (a.item.due ?? '9').localeCompare(b.item.due ?? '9') || a.ix - b.ix;
      const kind = KINDS.indexOf(a.item.kind) - KINDS.indexOf(b.item.kind);
      if (kind) return kind;
      return a.item.kind === 'idea' || a.item.kind === 'joined' ? a.ix - b.ix : at(b.item) - at(a.item);
    })
    .map((x) => (x.item.href ? x.item : withHref(x.item)));
  return { count: sorted.filter((i) => i.part !== 'later').length, items: sorted, ...more };
}
