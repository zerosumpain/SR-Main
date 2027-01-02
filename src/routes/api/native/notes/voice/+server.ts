import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { fileTypeFromBuffer } from 'file-type';
import { withDevice } from '$lib/server/native-handler';
import { deleteByDiskPath, saveBuffer } from '$lib/jkai/media/storage';
import { extractAudio } from '$lib/jkai/extract/audio';
import { errMsg } from '$lib/daydream/types';
import {
  addRecording,
  appendTranscriptToBody,
  claimNote,
  getNote,
  listRecordings,
  saveNote,
  setTranscript,
} from '$lib/daydream/notebook/store';
import { extensionForAudioMime, resolveAudioMime, titleFromTranscript } from '$lib/daydream/notebook/voice';

/** The server's own body limit. Ten minutes from a Watch is about 2.5 MB. */
const MAX_AUDIO_BYTES = 12 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * POST /api/native/notes/voice?id=<uuid>&durationSec=12 — a spoken note, from
 * the phone or from the Watch through it, as a new note in the owner's notebook
 * (/jkai/notes). The same thing its "Voice note" button makes.
 *
 * Two differences from `/api/daydream/notes/audio`:
 * - the audio is the RAW body, never multipart: SvelteKit refuses a cross-site
 *   form POST before a handler runs.
 * - it answers as soon as the recording is kept, and the words follow. A phone
 *   woken by its Watch has seconds, and transcribing can take longer.
 *
 * `id` is made where the note was spoken and becomes the note's own, so a retry
 * after an answer that was lost is the same note and not a second one.
 *
 * Owner-only (`withDevice`): a member's phone gets the wrapper's 403.
 */
export const POST: RequestHandler = withDevice(async ({ request, url }) => {
  const id = (url.searchParams.get('id') ?? '').toLowerCase();
  if (!UUID.test(id)) return json({ error: 'id must be a UUID.' }, { status: 400 });

  const buf = Buffer.from(await request.arrayBuffer().catch(() => new ArrayBuffer(0)));
  if (buf.byteLength === 0) return json({ error: 'The recording was empty.' }, { status: 400 });
  if (buf.byteLength > MAX_AUDIO_BYTES) return json({ error: 'That recording is too long to send.' }, { status: 413 });
  const mime = resolveAudioMime((await fileTypeFromBuffer(buf))?.mime, request.headers.get('content-type'));
  if (!mime) return json({ error: 'That is not an audio file.' }, { status: 415 });

  if (!(await claimNote(id))) {
    const note = await getNote(id);
    if (note?.principalId !== 'owner') return json({ error: 'That id is taken.' }, { status: 409 });
    if ((await listRecordings(id)).length) return json({ ok: true, noteId: id });
    // Claimed, and stopped before the recording was kept: carry on.
  }

  const seconds = Number(url.searchParams.get('durationSec'));
  const ext = extensionForAudioMime(mime);
  const { diskPath, sizeBytes } = await saveBuffer(buf, ext);
  let recordingId: string;
  try {
    const kept = await addRecording({
      noteId: id,
      mimeType: mime,
      sizeBytes,
      diskPath,
      durationSec: Number.isFinite(seconds) && seconds > 0 ? seconds : null,
    });
    recordingId = kept.id;
  } catch (err) {
    await deleteByDiskPath(diskPath).catch(() => {});
    throw err;
  }

  void writeDown(id, recordingId, buf, mime, `voice.${ext}`);
  return json({ ok: true, noteId: id }, { status: 201 });
});

/**
 * The words, into the note. Listened to twice at most; after that the recording
 * stands with no transcript, which the page says, and the audio is there to play.
 */
async function writeDown(noteId: string, recordingId: string, buf: Buffer, mime: string, name: string): Promise<void> {
  try {
    const out = await extractAudio(buf, mime, name).catch((err) => {
      console.error('[native] voice note not heard the first time:', errMsg(err));
      return extractAudio(buf, mime, name);
    });
    const text = (out.text ?? '').trim();
    const meta = out.meta as { language?: string; engine?: string } | undefined;
    await setTranscript(recordingId, { transcript: text, language: meta?.language ?? null, engine: meta?.engine ?? null });
    const note = await appendTranscriptToBody(noteId, text);
    const title = titleFromTranscript(text);
    // Unless it was given one while this was listening.
    if (title && note?.title === '') await saveNote({ id: noteId, title });
  } catch (err) {
    console.error('[native] voice note not written down:', errMsg(err));
  }
}
