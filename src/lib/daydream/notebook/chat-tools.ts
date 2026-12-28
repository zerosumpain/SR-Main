// src/lib/daydream/notebook/chat-tools.ts
//
// jkai's notebook tools (workflow knit 2026-11-11, slice 3): the notes at
// /jkai/notes.
//
//   notebook_search   John's notes matching some words, a folder or a tag
//   notebook_read     one note, whole
//   notebook_add      write a new note                         (light: a mutate)
//   notebook_edit     change, archive or bring back a note     (light: a mutate)
//
// All go through `./store`. Searching is a filter over `listNotes`, which
// reads the owner's notes only; no second query. Adding only ever CREATES. An
// edit always answers with what the note said before, so it can be put back,
// and nothing here deletes: archiving is as far as chat goes.
//
// Owner-only, not member-safe. Registered from here (src/hooks.server.ts
// imports this module at boot).

import { register } from '$lib/tools/registry-internal';
import { refuseUnlessOwner } from '$lib/tools/tools/owner-only';
import { getNote, listNotes, MAX_BODY, saveNote, type NoteRow, type SaveInput } from './store';

const PAGE = '/jkai/notes';
/** How much of a note's body one search result carries. */
export const NOTE_SNIPPET = 400;
/** The longest body a chat turn may write in one note. */
export const NOTE_BODY_MAX = 8000;

const text = (raw: unknown, max: number) => (typeof raw === 'string' ? raw.trim().slice(0, max) : '');
const int = (raw: unknown, min: number, max: number, fallback: number) =>
  typeof raw === 'number' && Number.isFinite(raw) ? Math.max(min, Math.min(max, Math.trunc(raw))) : fallback;

/** The part of `body` around the first match of `q`, or its opening. PURE. */
export function noteSnippet(body: string, q: string, cap = NOTE_SNIPPET): string {
  const b = body ?? '';
  if (b.length <= cap) return b;
  const at = q ? b.toLowerCase().indexOf(q.toLowerCase()) : -1;
  const start = at < 0 ? 0 : Math.max(0, at - Math.floor(cap / 4));
  return `${start > 0 ? '…' : ''}${b.slice(start, start + cap)}${start + cap < b.length ? '…' : ''}`;
}

register({
  name: 'notebook_search',
  description:
    "Search John's notebook (/jkai/notes): notes whose title, body, folder or tags contain the words, optionally within one folder or tag. Returns each note's title, folder, tags and the part of the body around the match; notebook_read gives a whole one. With no words it lists the newest notes. Read-only.",
  parameters: {
    type: 'object',
    properties: {
      q: { type: 'string', description: 'Words to look for. Every word must appear.' },
      folder: { type: 'string', description: 'Optional: only this folder.' },
      tag: { type: 'string', description: 'Optional: only notes with this tag.' },
      limit: { type: 'number', minimum: 1, maximum: 25, description: 'Most notes. Default 10.' },
    },
    required: [],
  },
  category: 'Notes',
  toolset: 'notes',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('notebook_search', ctx);
    if (refused) return refused;
    const q = text(args.q, 200);
    const folder = text(args.folder, 80).toLowerCase();
    const tag = text(args.tag, 40).toLowerCase();
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    try {
      const notes = (await listNotes()).filter((n) => {
        if (folder && n.folder.toLowerCase() !== folder) return false;
        if (tag && !n.tags.some((t) => t.toLowerCase() === tag)) return false;
        const hay = `${n.title}\n${n.body}\n${n.folder}\n${n.tags.join(' ')}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      });
      const shown = notes.slice(0, int(args.limit, 1, 25, 10)).map((n) => ({
        id: n.id,
        title: n.title || n.body.split('\n')[0]?.slice(0, 80) || '(untitled)',
        folder: n.folder || null,
        tags: n.tags,
        pinned: n.pinned,
        updatedAt: n.updatedAt,
        snippet: noteSnippet(n.body, words[0] ?? ''),
      }));
      return { success: true, data: { matched: notes.length, notes: shown, url: PAGE, message: shown.length ? undefined : 'No note matched.' } };
    } catch (err) {
      return { success: false, error: `notebook_search could not be read: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300) };
    }
  },
});

register({
  name: 'notebook_add',
  description:
    `Write a new note in John's notebook (/jkai/notes) when he asks for something to be noted down: a title, the body (up to ${NOTE_BODY_MAX} characters), and optionally a folder and tags. It only ever creates a note; to change one he already has, use notebook_edit. For a fact about John that jkai should remember, use save_memory instead.`,
  parameters: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'A short title.' },
      body: { type: 'string', description: 'The note, in plain text or markdown.' },
      folder: { type: 'string', description: 'Optional folder name.' },
      tags: { type: 'array', items: { type: 'string' }, description: 'Optional tags.' },
    },
    required: ['body'],
  },
  category: 'Notes',
  toolset: 'notes',
  effect: 'mutate',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('notebook_add', ctx);
    if (refused) return refused;
    const body = typeof args.body === 'string' ? args.body.trim() : '';
    if (!body) return { success: false, error: 'body is required: the text of the note.' };
    if (body.length > NOTE_BODY_MAX) return { success: false, error: `body is at most ${NOTE_BODY_MAX} characters; this is ${body.length}.` };
    const tags = Array.isArray(args.tags) ? args.tags.filter((t): t is string => typeof t === 'string').slice(0, 12) : undefined;
    try {
      const note = await saveNote({ title: text(args.title, 200), body, folder: text(args.folder, 80) || undefined, tags, principalId: 'owner' });
      return { success: true, data: { id: note.id, title: note.title, folder: note.folder || null, url: PAGE } };
    } catch (err) {
      return { success: false, error: `notebook_add failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300) };
    }
  },
});

const titleOf = (n: NoteRow) => n.title || n.body.split('\n')[0]?.slice(0, 80) || '(untitled)';

/** One of his own notes by id. A member's note reads as missing. */
async function ownNote(raw: unknown): Promise<NoteRow | null> {
  const id = text(raw, 80);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const note = await getNote(id);
  return note?.principalId === 'owner' ? note : null;
}
const NO_NOTE = { success: false as const, error: 'No note has that id. Use notebook_search to find it.' };

register({
  name: 'notebook_read',
  description: "Read one whole note from John's notebook, by the id notebook_search gives. Read it before changing any of its words with notebook_edit.",
  parameters: { type: 'object', properties: { id: { type: 'string', description: 'The note id, from notebook_search.' } }, required: ['id'] },
  category: 'Notes',
  toolset: 'notes',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('notebook_read', ctx);
    if (refused) return refused;
    try {
      const n = await ownNote(args.id);
      if (!n) return NO_NOTE;
      return { success: true, data: { id: n.id, title: titleOf(n), body: n.body, folder: n.folder || null, tags: n.tags, pinned: n.pinned, archived: n.status === 'archived', updatedAt: n.updatedAt, url: PAGE } };
    } catch (err) {
      return { success: false, error: `notebook_read failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300) };
    }
  },
});

register({
  name: 'notebook_edit',
  description:
    "Change one of John's notes when he asks: add to the end, swap some words for others, retitle it, move it to a folder, set its tags, or archive it. Only what you give changes. It answers with what was there before, so it can be put back. It never deletes a note.",
  parameters: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'The note id, from notebook_search.' },
      append: { type: 'string', description: 'Text to add at the end of the note.' },
      find: { type: 'string', description: 'Words in the note to replace, exactly as notebook_read gives them. They must appear once.' },
      replace: { type: 'string', description: 'What to put in place of find. Leave out to take those words away.' },
      title: { type: 'string', description: 'A new title.' },
      folder: { type: 'string', description: 'The folder to move it to.' },
      tags: { type: 'array', items: { type: 'string' }, description: 'The whole new set of tags.' },
      status: { type: 'string', enum: ['archived', 'active'], description: 'archived puts it away; active brings it back.' },
    },
    required: ['id'],
  },
  category: 'Notes',
  toolset: 'notes',
  effect: 'mutate',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('notebook_edit', ctx);
    if (refused) return refused;
    try {
      const was = await ownNote(args.id);
      if (!was) return NO_NOTE;
      const patch: SaveInput = {};
      // A model fills in every field it is shown, so an empty one is "not given".
      const find = typeof args.find === 'string' ? args.find : '';
      const append = typeof args.append === 'string' ? args.append.trim() : '';
      let body = was.body;
      if (find) {
        const times = body.split(find).length - 1;
        if (times !== 1) return { success: false, error: times ? `Those words appear ${times} times: give a longer piece, so it is clear which.` : 'Those words are not in the note. Read it with notebook_read and copy them exactly.' };
        const at = body.indexOf(find);
        body = body.slice(0, at) + (typeof args.replace === 'string' ? args.replace : '') + body.slice(at + find.length);
      }
      if (append) body = body.trimEnd() ? `${body.trimEnd()}\n\n${append}` : append;
      // The store cuts a long body short without saying so.
      if (body.length > MAX_BODY) return { success: false, error: `That would make the note ${body.length} characters; the most is ${MAX_BODY}. Start a new note instead.` };
      if (body !== was.body) patch.body = body;
      const title = text(args.title, 200);
      if (title && title !== was.title) patch.title = title;
      const folder = text(args.folder, 80);
      if (folder && folder !== was.folder) patch.folder = folder;
      const tags = Array.isArray(args.tags) ? args.tags.filter((t): t is string => typeof t === 'string' && !!t.trim()) : [];
      if (tags.length && tags.join('\n') !== was.tags.join('\n')) patch.tags = tags;
      if ((args.status === 'archived' || args.status === 'active') && args.status !== was.status) patch.status = args.status;
      const changed = Object.keys(patch) as Array<keyof SaveInput>;
      if (!changed.length) return { success: false, error: 'Nothing to change: that is what the note says already, or nothing was given.' };
      const before = Object.fromEntries(changed.map((k) => [k, was[k as keyof NoteRow]]));
      const now = await saveNote({ id: was.id, ...patch });
      return { success: true, data: { id: now.id, title: titleOf(now), changed, before, url: PAGE } };
    } catch (err) {
      return { success: false, error: `notebook_edit failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300) };
    }
  },
});
