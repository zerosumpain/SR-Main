import { describe, expect, it, vi } from 'vitest';
import { getTableName, type Table } from 'drizzle-orm';

const rows = vi.hoisted(() => ({ hr: [] as unknown[] }));
vi.mock('$lib/db', () => {
  const chain = (table: Table) => {
    const c: Record<string, unknown> = {};
    for (const k of ['where', 'orderBy']) c[k] = () => c;
    c.limit = async () => (getTableName(table).startsWith('apple_health') ? rows.hr : []);
    return c;
  };
  return { db: { select: () => ({ from: chain }) } };
});
vi.mock('$lib/vitals/location', () => ({
  getVitalsLocation: async () => ({ lat: 51.51, lon: -0.13, town: null }),
  peekVitalsLocation: () => null,
  isColdFallback: () => true,
}));

const now = () => Date.now() / 1000;
async function read() {
  vi.resetModules();
  vi.stubGlobal('fetch', async () => Response.json({ current: { temperature_2m: 9, weather_code: 3, wind_speed_10m: 4, is_day: 1 } }));
  const { GET } = await import('./+server');
  return (await GET({} as never)).json();
}

describe('the public vitals feed', () => {
  it('says a reading is old, never what it was or how old', async () => {
    rows.hr = [{ value: 7300, date: now() - 10 * 3600 }];
    const s = await read();
    expect(s.pulse).not.toBe(73);
    expect(s.stale).toBe(true);
    expect(s.sources.heartRate).toBe(false);
    for (const k of ['pulseAt', 'dataAge', 'lastSyncedAt']) expect(s).not.toHaveProperty(k);
  });
  it('gives a fresh reading its time', async () => {
    rows.hr = [{ value: 6400, date: now() - 60 }];
    const s = await read();
    expect(s).toMatchObject({ pulse: 64, stale: false, sources: { heartRate: true } }); // the rows really were read
    expect(s.pulseAt).toBeTruthy();
  });
  it('holds nothing no page prints', async () => {
    const s = await read();
    for (const k of ['recovery', 'strain', 'sleepQuality']) expect(s).not.toHaveProperty(k);
  });
  it('does not call the fallback city his weather', async () => {
    expect((await read()).sources.weather).toBe(false);
  });
});
