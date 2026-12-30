/**
 * Keeping a run's material in Drive: `research/<topic>-<short id>/`, with a note
 * saying what the folder is. The owner's runs only, because Drive is his.
 *
 * SR-Drive ties a folder or a file back to its run by the file's description
 * (`aboutDescription`, `keptDescription`; read in SR-Drive's
 * `$lib/drive/research.server`). Change the shapes in both places. The note and
 * the files move with a renamed folder, so the description is what still holds.
 */
import { and, eq, inArray, like } from 'drizzle-orm';
import { db } from '$lib/db';
import { researchDocuments, researchSessions, sources, workflowFiles } from '$lib/db/schema';
import { driveFileStem, ensureResearchFolderPolicy, saveSourceToDrive, slug, type SaveOutcome } from '$lib/deepdive/to-drive';
import { reindexFileInBackground } from '$lib/file-index/store';
import { allocateDiskPath, deleteFile, saveBuffer } from '$lib/file-store/storage';

const ABOUT = 'About this research.md';

const likeText = (text: string) => text.replace(/[\\%_]/g, '\\$&');
// The question goes last, so nothing typed into it can pass for the rest.
export const aboutDescription = (id: string, topic: string) => `Research note /research/${id}. Question: ${topic}`;
export const keptDescription = (id: string, topic: string, url: string, readAt: Date) =>
  `From research /research/${id}. Read ${new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric' }).format(readAt)}. Original: ${url} Question: ${topic}`;

/**
 * Where a run's files are now: the stored folder while it holds anything, else
 * wherever its note went. Null when neither is there.
 */
export async function findRunFolder(id: string, stored: string | null): Promise<string | null> {
  if (stored) {
    const [file] = await db
      .select({ id: workflowFiles.id })
      .from(workflowFiles)
      .where(and(like(workflowFiles.name, `${likeText(stored)}/%`), eq(workflowFiles.principalId, 'owner')))
      .limit(1);
    if (file) return stored;
  }
  const [note] = await db
    .select({ name: workflowFiles.name })
    .from(workflowFiles)
    .where(
      and(
        like(workflowFiles.name, `%/${ABOUT}`),
        like(workflowFiles.description, `%/research/${likeText(id)}.%`),
        eq(workflowFiles.principalId, 'owner'),
      ),
    )
    .limit(1);
  return note ? note.name.slice(0, -ABOUT.length - 1) : null;
}

async function ownerRun(sessionId: string) {
  const [run] = await db
    .select({ id: researchSessions.id, topic: researchSessions.topic, principalId: researchSessions.principalId, driveFolder: researchSessions.driveFolder })
    .from(researchSessions)
    .where(eq(researchSessions.id, sessionId))
    .limit(1);
  if (!run) throw new Error('That research run no longer exists.');
  if (run.principalId !== 'owner') throw new Error('Only the owner\u2019s research can be kept in Drive.');
  return run;
}

export async function ensureRunFolder(sessionId: string): Promise<string> {
  const run = await ownerRun(sessionId);
  // A folder he renamed or moved is followed, not made again beside the old one.
  const now = run.driveFolder ? await findRunFolder(run.id, run.driveFolder) : null;
  if (run.driveFolder && (!now || now === run.driveFolder)) return run.driveFolder;
  // The same answer for every caller, so a race writes one value.
  const folder = now ?? `research/${slug(run.topic, 60)}-${run.id.slice(0, 8)}`;
  await db.update(researchSessions).set({ driveFolder: folder }).where(eq(researchSessions.id, sessionId));
  return folder;
}

const siteOrigin = () => (process.env.PUBLIC_SITE_URL || 'https://strangeramblings.com').replace(/\/+$/, '');

/** Write, or rewrite, the note at the top of the folder. */
async function writeAbout(sessionId: string, topic: string, folder: string): Promise<void> {
  const kept = await db
    .select({ number: sources.number, url: sources.url, title: sources.title })
    .from(sources)
    .innerJoin(researchDocuments, eq(researchDocuments.id, sources.documentId))
    .innerJoin(workflowFiles, eq(workflowFiles.id, researchDocuments.driveFileId))
    .where(eq(sources.sessionId, sessionId))
    .orderBy(sources.number);
  const body = Buffer.from(
    [
      '# About this research',
      '',
      `Question: ${topic}`,
      '',
      `[Open the research](${siteOrigin()}/research/${sessionId})`,
      '',
      '## Kept from it',
      '',
      ...kept.map((s) => `- [${s.number}] ${s.title?.trim() || s.url}: ${s.url}`),
      '',
    ].join('\n'),
    'utf8',
  );
  const name = `${folder}/${ABOUT}`;
  const description = aboutDescription(sessionId, topic);
  const diskPath = await allocateDiskPath(name);
  await saveBuffer(diskPath, body);
  const [had] = await db.select({ id: workflowFiles.id, diskPath: workflowFiles.diskPath }).from(workflowFiles).where(eq(workflowFiles.name, name)).limit(1);
  const [row] = await db
    .insert(workflowFiles)
    .values({
      name,
      description,
      mimeType: 'text/markdown',
      sizeBytes: body.byteLength,
      diskPath,
      permissions: { read: true, write: false, append: false, delete: false },
      uploadedBy: 'research',
    })
    .onConflictDoUpdate({ target: workflowFiles.name, set: { description, diskPath, sizeBytes: body.byteLength } })
    .returning({ id: workflowFiles.id });
  if (had) await deleteFile(had.diskPath).catch(() => {});
  reindexFileInBackground(row.id);
}

export async function keepInDrive(sessionId: string, sourceIds: string[]): Promise<{ folder: string; outcomes: SaveOutcome[] }> {
  const run = await ownerRun(sessionId);
  const folder = await ensureRunFolder(sessionId);
  const rows = sourceIds.length
    ? await db
        .select({ id: sources.id, url: sources.url, title: sources.title, domain: sources.domain, documentId: sources.documentId, held: researchDocuments.text, readAt: researchDocuments.fetchedAt, fileId: workflowFiles.id })
        .from(sources)
        .leftJoin(researchDocuments, eq(researchDocuments.id, sources.documentId))
        // Joined through to the file, so one deleted from Drive is saved again.
        .leftJoin(workflowFiles, eq(workflowFiles.id, researchDocuments.driveFileId))
        .where(and(eq(sources.sessionId, sessionId), inArray(sources.id, sourceIds)))
        .orderBy(sources.number)
    : [];

  const outcomes: SaveOutcome[] = [];
  // One at a time: many downloads at once from one host is how to be refused.
  for (const source of rows) {
    // A `drive:` source is already a file of his.
    if (source.fileId || source.url.startsWith('drive:')) {
      outcomes.push({ sourceId: source.id, name: source.title ?? source.url, status: 'already-there' });
      continue;
    }
    const outcome = await saveSourceToDrive(source, run.topic, folder, source.held);
    outcomes.push(outcome);
    if (outcome.status === 'failed' || !source.documentId) continue;
    const [file] = await db
      .select({ id: workflowFiles.id })
      .from(workflowFiles)
      .where(like(workflowFiles.name, `${driveFileStem(folder, source)}.%`))
      .limit(1);
    if (!file) continue;
    await db.update(researchDocuments).set({ driveFileId: file.id }).where(eq(researchDocuments.id, source.documentId));
    // One found there already keeps what it says: another run may have saved it.
    if (outcome.status === 'saved') {
      await db
        .update(workflowFiles)
        .set({ description: keptDescription(sessionId, run.topic, source.url, source.readAt ?? new Date()) })
        .where(eq(workflowFiles.id, file.id));
    }
  }

  if (outcomes.length) {
    await writeAbout(sessionId, run.topic, folder);
    // After the files: the policy sync walks what is beneath the path.
    await ensureResearchFolderPolicy(folder).catch((err) => console.error('[research] drive folder policy sync failed:', err));
  }
  return { folder, outcomes };
}
