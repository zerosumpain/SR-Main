/** A copy of a made thing in the run's own folder in Drive. The owner's only, because Drive is his. */
import { eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { workflowFiles, type ResearchArtefact } from '$lib/db/schema';
import { ensureResearchFolderPolicy, slug } from '$lib/deepdive/to-drive';
import { reindexFileInBackground } from '$lib/file-index/store';
import { allocateDiskPath, deleteFile, saveBuffer } from '$lib/file-store/storage';
import { ensureRunFolder } from '../drive.server';
import { MakeError, serveArtefact } from '../make.server';

const EXTENSIONS: Array<[string, string]> = [['text/html', 'html'], ['image/svg', 'svg'], ['wordprocessingml', 'docx'], ['text/markdown', 'md'], ['application/json', 'txt']];

export async function saveArtefactToDrive(a: ResearchArtefact): Promise<{ folder: string; name: string; fileId: string }> {
  if (a.principalId !== 'owner' || !a.sessionId) throw new MakeError('Only your own research can be kept in Drive.', 409);
  const served = await serveArtefact(a);
  let mimeType = served.headers.get('content-type')!.split(';')[0];
  const extension = EXTENSIONS.find(([part]) => mimeType.includes(part))![1];
  let body = Buffer.from(await served.arrayBuffer());
  // Chapters are kept as something a person can read.
  if (a.content && (a.content as { type?: string }).type === 'chapters') {
    const { chapters } = JSON.parse(body.toString('utf8')) as { chapters: Array<{ title: string; text: string }> };
    body = Buffer.from(chapters.map((c) => `${c.title}\n\n${c.text}`).join('\n\n\n'), 'utf8');
    mimeType = 'text/plain';
  }
  const folder = await ensureRunFolder(a.sessionId);
  const file = `${slug(a.title, 60)}-${a.id.slice(-6)}.${extension}`;
  const name = `${folder}/${file}`;
  const diskPath = await allocateDiskPath(name);
  await saveBuffer(diskPath, body);
  const [had] = await db.select({ diskPath: workflowFiles.diskPath }).from(workflowFiles).where(eq(workflowFiles.name, name)).limit(1);
  const [row] = await db
    .insert(workflowFiles)
    .values({
      name,
      description: a.title,
      mimeType,
      sizeBytes: body.byteLength,
      diskPath,
      permissions: { read: true, write: false, append: false, delete: false },
      uploadedBy: 'research',
    })
    .onConflictDoUpdate({ target: workflowFiles.name, set: { diskPath, sizeBytes: body.byteLength } })
    .returning({ id: workflowFiles.id });
  if (had) await deleteFile(had.diskPath).catch(() => {});
  reindexFileInBackground(row.id);
  await ensureResearchFolderPolicy(folder).catch((err) => console.error('[research] drive folder policy sync failed:', err));
  return { folder, name: file, fileId: row.id };
}
