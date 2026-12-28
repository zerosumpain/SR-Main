import { describe, expect, it } from 'vitest';
import type { WaitingItem } from '$lib/today/waiting';
import { chatSays, headSays, type ChatTurn } from './head';

const item = (over: Partial<WaitingItem>): WaitingItem => ({ id: 'gate:1:a', kind: 'question', part: 'now', title: 'Which one?', detail: 'The blue or the red', at: null, rows: [], answers: [], ...over });

describe('what jkai’s head says', () => {
  it('puts what he is holding for first, then what he found, then what he is at', () => {
    const says = headSays({
      asks: [item({ thread: 'c 1' })],
      found: [item({ id: 'joined:9', kind: 'joined', rows: [{ label: 'What it found', value: 'Two things clash' }], href: '/jkai/daydreams?note=9' })],
      dream: { name: 'daydream-mail', since: '2026-12-28T10:00:00Z' },
    });
    expect(says.map((s) => s.kind)).toEqual(['ask', 'told', 'dream']);
    expect(says[0]).toMatchObject({ text: 'The blue or the red', href: '/jkai?c=c%201' });
    expect(says[1]).toMatchObject({ text: 'Two things clash', href: '/jkai/daydreams?note=9' });
    expect(says[2].title).toBe('Reading through your email');
  });

  it('never leads off the site, and has words for a daydream it does not know', () => {
    const says = headSays({ asks: [item({ href: 'https://elsewhere.test/' }), item({ href: '//elsewhere.test' })], found: [], dream: { name: 'daydream-new', since: 'x' } });
    expect(says.slice(0, 2).map((s) => s.href)).toEqual(['/drive?tab=attention', '/drive?tab=attention']);
    expect(says[2].title).toBe('Having a think');
  });
});

describe('his chat turns', () => {
  const turn = (over: Partial<ChatTurn>): ChatTurn => ({ jobId: 'j', thread: 't', status: 'done', question: 'Which bin **today**?', answer: '## Bins\n\n**Blue** goes out, see [the list](https://x.test).', startedAt: 'a', endedAt: 'b', ...over });

  it('brings the answer in plain words, with the way back to its chat', () => {
    expect(chatSays([turn({})])[0]).toMatchObject({ id: 'chat:j', kind: 'told', title: 'Which bin today?', text: 'Bins\n\nBlue goes out, see the list.', href: '/jkai?c=t', started: 'a', ended: 'b' });
  });
  it('shows one on its way, says when one was cut off, and leaves a held one to his questions', () => {
    const says = chatSays([turn({ status: 'running', endedAt: null }), turn({ status: 'interrupted' }), turn({ status: 'gated' }), turn({ status: 'cancelled' })]);
    expect(says.map((s) => [s.id, s.kind, !!s.upset])).toEqual([['chat:now:j', 'dream', false], ['chat:j', 'told', true]]);
  });
});
