import { describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';

vi.mock('$app/navigation', () => ({ invalidate: vi.fn() }));
import type { Work } from '$lib/releases/desk';
import { sendAct } from './desk-act';
import WorkDesk from './WorkDesk.svelte';

const work = (over: Partial<Work>): Work => ({
  key: 'idea-a', origin: 'idea', title: 'A handoff', repo: 'SR-Main', bay: 'yours', group: 'you', step: 'Ready for you to test', trouble: false,
  why: 'Because', promise: '', mustHave: [], note: '', test: 'http://preview.test/', home: '/jkai/develop/backlog?item=a', answer: 'a', drop: null, start: null, at: '2026-12-24T08:00:00Z', pull: null, ...over,
});
const page = (over = {}) => render(WorkDesk, { props: { desk: { work: [work({})], gone: [], missing: [], github: true, now: '2026-12-24T09:00:00Z', ...over } } }).body;

describe('the desk', () => {
  it('draws each piece of work once and links it to its line', () => {
    const html = page();
    expect(html).toContain('href="#idea-a"');
    expect(html).toContain('id="idea-a"');
    expect(html).toContain('It is good');
    expect(html).not.toContain('>Merge<');
    expect(html).toContain('What should change?');
  });
  it('keeps the rest and says so when GitHub is away', () => {
    const html = page({ github: false, missing: [{ what: 'Pull requests', error: 'GitHub answered 502' }] });
    expect(html).toContain('Pull requests could not be read.');
    expect(html).toContain('A handoff');
    expect(html).toContain('this is not the whole of it');
  });
  it('says so when nothing is waiting', () => {
    expect(page({ work: [] })).toContain('Nothing needs you.');
  });
});

describe('doing something from it', () => {
  it('sends an answer and a merge to their own endpoints, and repeats a refusal', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ ok: false, error: 'The branch moved.' }), { status: 409 }));
    expect(await sendAct({ action: 'merge', repo: 'z/x', number: 1, sha: 's' }, f as never)).toEqual({ ok: false, text: 'The branch moved.' });
    await sendAct({ action: 'answer', slug: 'a', good: true, why: '' }, f as never);
    await sendAct({ action: 'drop', slug: 'a' }, f as never);
    await sendAct({ action: 'start', slug: 'a' }, f as never);
    expect(JSON.parse(String((f.mock.calls.at(-1) as unknown as [string, RequestInit])[1].body))).toEqual({ slug: 'a', start: true });
    await sendAct({ action: 'ask', text: 'Bigger text' }, f as never);
    expect((f.mock.calls as unknown as string[][]).map((c) => c[0])).toEqual(['/api/pull-requests', '/api/pull-requests/answer', '/api/pull-requests/answer', '/api/pull-requests/answer', '/api/pull-requests/ask']);
  });
});
