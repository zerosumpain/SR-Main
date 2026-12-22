import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The one row, and a database that reads and writes it. */
const row = vi.hoisted(() => ({ value: undefined as unknown, down: false }));
vi.mock('$lib/db', () => {
  const read = async () => {
    if (row.down) throw new Error('database is down');
    return row.value === undefined ? [] : [{ value: row.value }];
  };
  // Read when it is awaited, plain or `for('update')`, as drizzle does.
  const limit = () => ({ for: read, then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => read().then(ok, no) });
  const select = () => ({ from: () => ({ where: () => ({ limit }) }) });
  const insert = () => ({ values: ({ value }: { value: unknown }) => ({ onConflictDoUpdate: async () => void (row.value = structuredClone(value)) }) });
  return { db: { select, insert, transaction: (fn: (tx: unknown) => unknown) => fn({ select, insert }) } };
});

const fresh = async () => {
  vi.resetModules();
  return import('./studio.server');
};
const night = (hex: string) => ({ accent: { night: hex } });
/** Publish over what is there now, as a studio that has just looked does. */
async function put(s: Awaited<ReturnType<typeof fresh>>, settings: unknown) {
  const r = await s.saveStudio(settings, s.stampOf(await s.loadStudio()));
  if (!('saved' in r) || 'moved' in r) throw new Error(JSON.stringify(r));
  return r;
}

beforeEach(() => {
  row.value = undefined;
  row.down = false;
});

describe('named versions', () => {
  it('saves one beside what is published, and does not publish it', async () => {
    const s = await fresh();
    const r = await s.saveVersion({ name: '  Autumn\n look ', settings: night('#ff0000') });
    if ('error' in r) throw new Error(r.error);
    expect(r.versions).toMatchObject([{ id: r.id, name: 'Autumn look', settings: { accent: { night: '#ff0000' } } }]);
    expect((await s.loadStudio()).accent).toEqual({});
    expect((await s.findVersion(r.id))?.name).toBe('Autumn look');
    expect(await s.findVersion('nope')).toBeNull();
  });

  it('publishes one, keeping the design before and the version itself', async () => {
    const s = await fresh();
    const base = s.stampOf((await put(s, night('#00ff00'))).saved);
    const r = await s.saveVersion({ name: 'Red', settings: night('#ff0000') });
    if ('error' in r) throw new Error(r.error);
    expect(await s.publishVersion(r.id, base)).toMatchObject({ saved: { accent: { night: '#ff0000' } } });
    const all = await s.loadStudioWithHistory();
    expect(all.history[0].settings.accent.night).toBe('#00ff00');
    expect(all.versions).toHaveLength(1);
    expect(await s.publishVersion('gone', s.stampOf(all.current))).toHaveProperty('error');
    expect((await s.loadStudio()).accent.night).toBe('#ff0000');
  });

  it('keeps every version when the studio publishes', async () => {
    const s = await fresh();
    await s.saveVersion({ name: 'Red', settings: night('#ff0000') });
    await put(s, night('#7777ff'));
    expect((await s.loadStudioWithHistory()).versions).toHaveLength(1);
  });

  it('refuses one with no name, and one too many', async () => {
    const s = await fresh();
    expect(await s.saveVersion({ name: ' ', settings: {} })).toHaveProperty('error');
    for (let i = 0; i < s.VERSIONS; i++) await s.saveVersion({ name: `v${i}`, settings: {} });
    expect(await s.saveVersion({ name: 'one more', settings: {} })).toHaveProperty('error');
    expect((await s.loadStudioWithHistory()).versions).toHaveLength(s.VERSIONS);
  });

  it('drops a stored version it cannot trust', async () => {
    const s = await fresh();
    const savedAt = '2026-12-01T00:00:00.000Z';
    const parsed = s.parseStored({
      versions: [{ id: '../x', name: 'a', savedAt }, { id: 'ok', name: 'b', savedAt, settings: { accent: { night: 'red;}' } } }, null, 'x'],
    });
    expect(parsed.versions).toMatchObject([{ id: 'ok', name: 'b', settings: { accent: {} } }]);
  });
});

it('never loses the saved versions to a database that is down', async () => {
  let s = await fresh();
  await s.saveVersion({ name: 'Red', settings: night('#ff0000') });
  s = await fresh();
  row.down = true;
  await expect(s.saveStudio(night('#7777ff'), '')).rejects.toThrow();
  expect((await s.loadStudio()).accent).toEqual({});
  row.down = false;
  expect((await s.loadStudioWithHistory()).versions).toHaveLength(1);
});

describe('publishing', () => {
  it('refuses to undo what was published since the studio looked, and says what is there', async () => {
    const s = await fresh();
    const mine = s.stampOf(await s.loadStudio());
    const theirs = await put(s, { knobs: { corners: 14 } });
    const late = await s.saveStudio({ knobs: { buttonCorners: 6 } }, mine);
    expect(late).toMatchObject({ moved: true, saved: { knobs: { corners: 14 } } });
    expect(await s.loadStudio()).toEqual(theirs.saved);
    expect((await s.loadStudioWithHistory()).history).toHaveLength(1);
    // Looked again: now it goes.
    expect(await s.saveStudio({ knobs: { buttonCorners: 6 } }, s.stampOf(theirs.saved))).toMatchObject({ saved: { knobs: { buttonCorners: 6 } }, history: [{}, {}] });
  });

  it('holds a saved version to the same', async () => {
    const s = await fresh();
    const r = await s.saveVersion({ name: 'Red', settings: night('#ff0000') });
    if ('error' in r) throw new Error(r.error);
    await put(s, { knobs: { corners: 14 } });
    expect(await s.publishVersion(r.id, '')).toMatchObject({ moved: true });
  });

  it('refuses a design nobody could read, and leaves the site as it was', async () => {
    const s = await fresh();
    const same = { palette: { night: { ink: '#14100c' } } };
    expect(await s.saveStudio(same, '')).toMatchObject({ error: expect.stringContaining('Text on the page, dark: 1.0 to 1') });
    expect(await s.saveStudio({ scopes: [{ route: '/blog', exact: false, ...same }] }, '')).toMatchObject({ error: expect.stringContaining('/blog: Text') });
    expect(row.value).toBeUndefined();
  });
});
