import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/db', () => ({ db: {} }));

import { keepsAsking, type Thread } from './noticed.server';

const thread = (id: string, message: string): Thread => ({ id, title: 'A chat', messages: [message] });
const threads = [
  thread('t3', 'Which sourdough starter works in a cold kitchen?'),
  thread('t2', 'My sourdough starter has gone flat, Ada said to feed it'),
  thread('t1', 'How long should a sourdough starter sit?'),
  thread('o1', 'Ada asked about the fence panels'),
  thread('o2', 'What did Ada want for the fence?'),
  thread('o3', 'Ada again, about my sleep'),
  thread('o4', 'My sleep was poor'),
  thread('o5', 'Why is my sleep so bad'),
];

describe('what he keeps asking about', () => {
  it('lists the subject in his words, once, with no name and nothing about health', () => {
    expect(keepsAsking(threads, { names: ['Ada Example'], covered: [] })).toEqual([{ text: 'sourdough starter, in 3 chats', href: '/jkai?c=t3' }]);
  });

  it('leaves out what an ambition already covers', () => {
    expect(keepsAsking(threads, { names: ['Ada Example'], covered: ['Bake a good sourdough loaf'] })).toEqual([]);
  });

  it('needs three threads', () => {
    expect(keepsAsking(threads.slice(1, 3), { names: [], covered: [] })).toEqual([]);
  });
});
