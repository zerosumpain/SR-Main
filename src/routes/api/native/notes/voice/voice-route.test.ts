import { beforeEach, describe, expect, it, vi } from 'vitest';

// A spoken note from a phone, behind the real owner gate, with the notebook, the
// media store and the transcriber stubbed. Every fixture is synthetic.

const OWNER = 'owner@example.test';
const ID = '6f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

const h = vi.hoisted(() => ({
  identity: null as null | { id: string; ownerEmail: string; label: string | null; expiresAt: Date },
  env: {} as Record<string, string | undefined>,
  notes: new Map<string, { principalId: string; title: string; body: string }>(),
  recordings: [] as Array<{ id: string; noteId: string; transcript: string | null }>,
  files: [] as string[],
  extract: vi.fn(),
}));

vi.mock('$env/dynamic/private', () => ({ env: h.env }));
vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$lib/db', () => ({ db: {} }));
vi.mock('$lib/server/native-auth', () => ({ identifyDevice: async () => h.identity, touchDevice: async () => {} }));
vi.mock('$lib/server/grants', () => ({ loadMember: async () => null }));
vi.mock('$lib/jkai/extract/audio', () => ({ extractAudio: h.extract }));
vi.mock('$lib/jkai/media/storage', () => ({
  saveBuffer: async (buf: Buffer, ext: string) => {
    h.files.push(`f.${ext}`);
    return { diskPath: `f.${ext}`, sizeBytes: buf.byteLength };
  },
  deleteByDiskPath: async () => {},
}));
vi.mock('$lib/daydream/notebook/store', () => ({
  claimNote: async (id: string) => {
    if (h.notes.has(id)) return false;
    h.notes.set(id, { principalId: 'owner', title: '', body: '' });
    return true;
  },
  getNote: async (id: string) => h.notes.get(id) ?? null,
  listRecordings: async (id: string) => h.recordings.filter((r) => r.noteId === id),
  addRecording: async (r: { noteId: string }) => {
    const row = { id: `r${h.recordings.length}`, noteId: r.noteId, transcript: null };
    h.recordings.push(row);
    return row;
  },
  setTranscript: async (id: string, words: { transcript: string }) => {
    const row = h.recordings.find((r) => r.id === id);
    if (row) row.transcript = words.transcript;
  },
  appendTranscriptToBody: async (id: string, text: string) => {
    const note = h.notes.get(id)!;
    note.body += text;
    return note;
  },
  saveNote: async ({ id, title }: { id: string; title: string }) => Object.assign(h.notes.get(id)!, { title }),
}));

const { POST } = await import('./+server');

/** The start of a Watch's own recording: an MP4 whose brand is Apple's. */
const m4a = () => Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from('ftypM4A \0\0\0\0M4A mp42isom'), Buffer.alloc(64)]);

const send = (body: Uint8Array, query = `id=${ID}&durationSec=12`) => {
  const url = new URL(`https://example.test/api/native/notes/voice?${query}`);
  const request = new Request(url, { method: 'POST', headers: { 'content-type': 'audio/mp4' }, body: body as BodyInit });
  return POST({ request, url, params: {}, locals: {} } as never) as Promise<Response>;
};
const heard = () => vi.waitFor(() => expect(h.recordings[0]?.transcript).not.toBeNull());

beforeEach(() => {
  h.identity = { id: 'd1', ownerEmail: OWNER, label: null, expiresAt: new Date(Date.now() + 1e6) };
  h.env.AUTH_ALLOWED_EMAILS = OWNER;
  h.notes.clear();
  h.recordings.length = 0;
  h.files.length = 0;
  h.extract.mockReset().mockResolvedValue({ text: 'Shed wiring. Armoured cable.', meta: { engine: 'remote' } });
});

describe('POST /api/native/notes/voice', () => {
  it('keeps the recording, then writes the words and a title', async () => {
    const res = await send(m4a());
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, noteId: ID });
    expect(h.files).toEqual(['f.m4a']);
    await heard();
    await vi.waitFor(() => expect(h.notes.get(ID)).toMatchObject({ title: 'Shed wiring', body: 'Shed wiring. Armoured cable.' }));
  });

  it('makes one note of a recording sent twice', async () => {
    await send(m4a());
    await heard();
    const again = await send(m4a());
    expect(again.status).toBe(200);
    expect(h.recordings).toHaveLength(1);
    expect(h.extract).toHaveBeenCalledTimes(1);
  });

  it('answers before the words are ready, and keeps the audio when they never come', async () => {
    h.extract.mockRejectedValue(new Error('down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await send(m4a())).status).toBe(201);
    await vi.waitFor(() => expect(h.extract).toHaveBeenCalledTimes(2));
    expect(h.recordings).toEqual([{ id: 'r0', noteId: ID, transcript: null }]);
    expect(h.notes.get(ID)?.body).toBe('');
  });

  it('leaves somebody else’s note alone', async () => {
    h.notes.set(ID, { principalId: 'u_other', title: 'Theirs', body: 'x' });
    expect((await send(m4a())).status).toBe(409);
    expect(h.files).toEqual([]);
  });

  it('refuses what is not a recording, or has no id', async () => {
    expect((await send(Buffer.from('not audio at all'))).status).toBe(415);
    expect((await send(Buffer.alloc(0))).status).toBe(400);
    expect((await send(m4a(), 'id=one')).status).toBe(400);
    expect(h.notes.size).toBe(0);
  });

  it('is the owner’s alone', async () => {
    h.identity = null;
    expect((await send(m4a())).status).toBe(401);
    h.identity = { id: 'd2', ownerEmail: 'someone@example.test', label: null, expiresAt: new Date(Date.now() + 1e6) };
    expect((await send(m4a())).status).toBe(403);
    expect(h.notes.size).toBe(0);
  });
});
