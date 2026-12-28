// John's Drive, changed from chat: save a text file, rename or move files, and
// delete one. Reads are in ./files.
//
// SR-Drive owns the rows, the bytes, the index and the intel jobs, so every
// change goes to it through the lane his phone uses ($lib/drive/native-drive),
// and its rules hold here too: a taken name is refused, the Incoming folders
// stay, and a member's own files are out of reach.
//
// Saving, renaming and moving can be put back, so they go ahead. Deleting is
// for good and always asks. Two things stay shut: a file whose "read" switch
// is off on /drive is one he keeps from his agents, and a file saved here is
// recorded as his, so file_share_link will not publish it.

import { and, eq, inArray } from 'drizzle-orm';
import { isHttpError } from '@sveltejs/kit';
import { db } from '$lib/db';
import { workflowFiles } from '$lib/db/schema';
import { getOwnerEmails } from '$lib/server/access';
import type { AppDriveCaller } from '$lib/drive/native-drive';
import { register, type ToolExecContext, type ToolResult } from '../registry-internal';
import { refuseUnlessOwner } from './owner-only';

const MAX_MOVE = 50;
const MAX_TEXT_BYTES = 2 * 1024 * 1024;
const TYPES: Record<string, string> = { md: 'text/markdown', txt: 'text/plain', csv: 'text/csv', json: 'application/json', html: 'text/html', gpx: 'application/gpx+xml', ics: 'text/calendar', xml: 'application/xml', yaml: 'application/yaml', yml: 'application/yaml' };

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const no = (error: string): ToolResult => ({ success: false, error });
const said = (err: unknown) => (isHttpError(err) ? err.body.message : err instanceof Error ? err.message : String(err)).slice(0, 300);
const folderOf = (name: string) => (name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : '');

function caller(name: string, ctx?: ToolExecContext): AppDriveCaller | ToolResult {
  const refused = refuseUnlessOwner(name, ctx);
  if (refused) return refused;
  const email = getOwnerEmails()[0]?.trim().toLowerCase();
  return email ? { kind: 'owner', email } : no('No site owner is configured, so Drive cannot be reached.');
}

/** His own files by id, each one he lets his agents read. */
async function held(ids: string[]): Promise<Map<string, string> | string> {
  const good = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  const rows = good.length ? await db.select({ id: workflowFiles.id, name: workflowFiles.name, permissions: workflowFiles.permissions }).from(workflowFiles).where(and(eq(workflowFiles.principalId, 'owner'), inArray(workflowFiles.id, good))) : [];
  const names = new Map(rows.map((r) => [r.id, r.name]));
  const missing = ids.filter((id) => !names.has(id));
  if (missing.length) return `No file has the id ${missing.slice(0, 3).join(', ')}. file_list and file_search give the ids.`;
  const kept = rows.find((r) => (r.permissions as { read?: boolean } | null)?.read === false);
  return kept ? `${kept.name} is switched off for assistants on /drive, so it is left alone.` : names;
}

register({
  name: 'file_save',
  effect: 'mutate',
  confirm: 'light',
  description:
    "Save text as a new file in John's Drive: notes, a list, a table as CSV, a document as Markdown. Give the finished text, not a promise of it. It never overwrites: if the name is taken, the new file gets a number after its name, and the result gives the name it really has. For a page to read in chat use write_document; use this when he wants it kept in Drive.",
  parameters: {
    type: 'object',
    properties: {
      name: { type: 'string', description: `File name with its ending, one of ${Object.keys(TYPES).join(', ')}. Example: packing-list.md` },
      folder: { type: 'string', description: 'Folder path such as "House/Boiler". Made if it is new. Leave out for the top of Drive.' },
      content: { type: 'string', description: 'The whole text of the file.' },
    },
    required: ['name', 'content'],
  },
  category: 'Files',
  toolset: 'files',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const who = caller('file_save', ctx);
    if ('success' in who) return who;
    const name = str(args.name);
    const content = typeof args.content === 'string' ? args.content : '';
    if (!name || name.includes('/')) return no('name is the file name alone; put the folder in folder.');
    const mimeType = TYPES[name.split('.').pop()?.toLowerCase() ?? ''];
    if (!mimeType) return no(`The name must end in one of ${Object.keys(TYPES).join(', ')}.`);
    if (!content.trim()) return no('content is empty, so there is nothing to save.');
    const bytes = Buffer.from(content, 'utf8');
    if (bytes.byteLength > MAX_TEXT_BYTES) return no('That is over 2 MB of text. Save it in parts.');
    try {
      const { uploadFile } = await import('$lib/drive/native-drive');
      const { file, duplicate } = await uploadFile(who, { space: 'mine', folder: str(args.folder).replace(/^\/+|\/+$/g, '') || null, filename: name, mimeType, bytes });
      return { success: true, data: { id: file.id, name: file.path, sizeBytes: file.sizeBytes, url: '/drive', ...(duplicate ? { note: 'Drive already held a file with exactly this text, so nothing new was saved. This is that file.' } : {}) } };
    } catch (err) {
      return no(`Drive did not save it: ${said(err)}`);
    }
  },
});

register({
  name: 'file_move',
  effect: 'mutate',
  confirm: 'light',
  description:
    `Rename one file in John's Drive, or move up to ${MAX_MOVE} into a folder. The folder is made if it is new. The result gives each file's old name, so it can be put back the same way. A name already taken is refused, never overwritten.`,
  parameters: {
    type: 'object',
    properties: {
      ids: { type: 'array', items: { type: 'string' }, description: 'File ids from file_list or file_search.' },
      folder: { type: 'string', description: 'Where they should go, such as "House/Boiler". Leave out to rename in place. For the top of Drive, use "/".' },
      name: { type: 'string', description: 'A new file name with its ending. Only for one file.' },
    },
    required: ['ids'],
  },
  category: 'Files',
  toolset: 'files',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const who = caller('file_move', ctx);
    if ('success' in who) return who;
    const ids = [...new Set((Array.isArray(args.ids) ? args.ids : [args.ids]).map(str).filter(Boolean))];
    const name = str(args.name);
    const asked = str(args.folder);
    if (!ids.length) return no('ids is required.');
    if (ids.length > MAX_MOVE) return no(`At most ${MAX_MOVE} files at a time.`);
    if (!name && !asked) return no('Say a new name, a folder, or both.');
    if (name && ids.length > 1) return no('A new name is for one file.');
    if (name.includes('/')) return no('name is the file name alone; put the folder in folder.');
    // Empty means "leave it where it is": a model fills in a field it has no use for.
    const folder = asked ? asked.replace(/^\/+|\/+$/g, '') : null;
    const names = await held(ids);
    if (typeof names === 'string') return no(names);
    const { renameOrMove } = await import('$lib/drive/native-drive');
    const moved: Array<{ id: string; from: string; to: string }> = [];
    const failed: Array<{ id: string; name: string; why: string }> = [];
    for (const id of ids) {
      const from = names.get(id)!;
      try {
        const { file } = await renameOrMove(who, id, { space: 'mine', name: name || null, folder });
        moved.push({ id, from, to: file.path });
      } catch (err) {
        failed.push({ id, name: from, why: said(err) });
      }
    }
    if (!moved.length) return no(`Nothing was moved. ${failed.slice(0, 5).map((f) => `${f.name}: ${f.why}`).join(' ')}`);
    return { success: true, data: { moved, failed, undo: moved.map((m) => ({ ids: [m.id], folder: folderOf(m.from) || '/', name: m.from.split('/').pop() })), url: '/drive' } };
  },
});

register({
  name: 'file_delete',
  effect: 'destructive',
  destructive: true,
  confirm: 'always',
  description: "Delete one file from John's Drive for good. There is no bin. Only when he has asked for that file to go; to tidy it away, use file_move. Pass the name file_list gave, so he can see what he is agreeing to.",
  parameters: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'File id from file_list or file_search.' },
      name: { type: 'string', description: "The file's name, exactly as file_list gives it. The delete is refused if they do not match." },
    },
    required: ['id', 'name'],
  },
  category: 'Files',
  toolset: 'files',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const who = caller('file_delete', ctx);
    if ('success' in who) return who;
    const id = str(args.id);
    const names = await held([id]);
    if (typeof names === 'string') return no(names);
    const name = names.get(id)!;
    // The card shows the name, so the name is what he agreed to.
    if (str(args.name) !== name) return no(`That id is ${name}, not ${str(args.name) || 'a named file'}. Nothing was deleted.`);
    try {
      const { deleteOne } = await import('$lib/drive/native-drive');
      await deleteOne(who, id);
      return { success: true, data: { deleted: name } };
    } catch (err) {
      return no(`Drive did not delete it: ${said(err)}`);
    }
  },
});
