import { describe, expect, it, vi } from 'vitest';
import { runAsker } from './run-asker';

const run = {
  'research:r1': { name: null, thing: { ref: 'research:r1', kind: 'research', title: 'Heat pumps' }, with: [], ties: [
    { id: 'n1', label: 'Ofgem', group: 'organisation', how: 'in it' },
    { id: 'research:r2', label: 'Boilers', group: 'thing', kind: 'research', how: 'Both read one page.' },
    { id: 'blog:warm', label: 'Warm', group: 'thing', kind: 'blog', how: 'named' },
    { id: 'article:s1', label: 'A report', group: 'thing', kind: 'article', how: 'read for it' },
  ] },
  n1: { name: { id: 'n1', name: 'Ofgem', group: 'organisation', type: 'organisation', summary: null, things: 1 }, thing: null, with: [], ties: [] },
  'research:r2': { name: null, thing: { ref: 'research:r2', kind: 'research', title: 'Boilers' }, with: [], ties: [{ id: 'n2', label: 'Grid', group: 'topic', how: 'in it' }] },
  n2: { name: { id: 'n2', name: 'Grid', group: 'topic', type: 'topic', summary: null, things: 1 }, thing: null, with: [], ties: [] },
} as Record<string, unknown>;

const found = { names: [{ id: 'core-9', name: 'ofgem' }], loose: false, things: [{ ref: 'email:7', kind: 'email', title: 'Your tariff' }] };

function world(core: (url: string) => Response) {
  return vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.startsWith('/api/jkai/')) return core(url);
    const about = new URL(url, 'http://x').searchParams.get('about')!;
    return about in run ? Response.json(run[about]) : Response.json({ error: 'That is no longer in the graph.' }, { status: 404 });
  });
}
const off = () => new Response('', { status: 502 });

describe('where a walk from a run fetches from', () => {
  it('asks the run that introduced a name, and never the other app for a member', async () => {
    const f = world(off);
    const ask = runAsker({ runId: 'r1', outside: false, fetch: f });
    const root = await ask('research:r1');
    expect(root.ok && root.data.ties.map((t) => [t.kind, t.label])).toEqual([[undefined, 'Ofgem'], ['research', 'Boilers'], ['post', 'Warm'], [undefined, 'Page: A report']]);
    await ask('research:r2');
    await ask('n2');
    expect(f.mock.calls.at(-1)![0]).toBe('/api/research/r2/graph?about=n2');
    expect(f.mock.calls.some(([u]) => String(u).startsWith('/api/jkai/'))).toBe(false);
  });

  it('carries on into the owner’s other things, and opens them there', async () => {
    const f = world((url) => Response.json(url.includes('q=') ? found : { name: null, thing: { ref: 'email:7' }, ties: [], with: [] }));
    const ask = runAsker({ runId: 'r1', outside: true, fetch: f });
    await ask('research:r1');
    const got = await ask('n1');
    expect(got.ok && got.data.ties.map((t) => t.id)).toEqual(['email:7']);
    expect(ask.outsideName('n1')).toBe('core-9');
    await ask('email:7');
    expect(f.mock.calls.at(-1)![0]).toBe('/api/jkai/intel/things?about=email%3A7');
  });

  it('stands on its own when the other app does not answer', async () => {
    const ask = runAsker({ runId: 'r1', outside: true, fetch: world(off) });
    await ask('research:r1');
    const name = await ask('n1');
    expect([name.ok, ask.away]).toEqual([true, true]);
    const post = await ask('blog:warm');
    expect(post.ok && post.data.thing?.title).toBe('Warm');
  });

  it('keeps the server’s sentence for a refusal', async () => {
    const ask = runAsker({ runId: 'r1', outside: true, fetch: world(off) });
    expect(await ask('n404')).toEqual({ ok: false, status: 404 });
    expect(ask.said).toBe('That is no longer in the graph.');
  });
});
