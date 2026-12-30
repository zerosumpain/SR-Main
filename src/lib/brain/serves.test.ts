import { describe, expect, it } from 'vitest';
import { isAbout, MOVES_QUESTION, movesPrompt, quotesOne, readMoves, servedBy, type Aim } from './serves';

// Invented.
const piano: Aim = { id: 'a1', words: 'Play a whole piece on the piano without stopping', under: { now: 'Two pages in.', measure: { words: 'Evenings practised' } } };
const sail: Aim = { id: 'a2', words: 'Learn to sail a dinghy single handed' };
const both = [piano, sail];

describe('what a note serves', () => {
  it('is about one only when it names something of it', () => {
    expect(isAbout('A piano tuner has a free slot on Friday', piano)).toBe(true);
    expect(isAbout('Three pianos are for sale nearby', piano)).toBe(true);
    // "whole", "without" and "stopping" say nothing of what it is about.
    expect(isAbout('The whole road is closed without stopping', piano)).toBe(false);
  });
  it('drops an id that is not an active one', () => {
    expect(servedBy('gone', 'A piano tuner has a free slot', both)).toBeNull();
    expect(servedBy(null, 'A piano tuner has a free slot', both)).toBeNull();
    expect(servedBy('a1', 'A piano tuner has a free slot', [])).toBeNull();
  });
  it('drops a claim the cited cards do not bear out', () => {
    expect(servedBy('a2', 'A piano tuner has a free slot', both)).toBeNull();
    expect(servedBy('[a1]', 'A piano tuner has a free slot', both)).toBe('a1');
  });
});

describe('what may show on a locked phone', () => {
  it('is never his sentence', () => {
    expect(quotesOne('This moves “play a whole piece on the piano without stopping”.', both)).toBe(true);
    expect(quotesOne('A piano tuner has a free slot on Friday', both)).toBe(false);
  });
});

describe('the question put about a note', () => {
  const note = { title: 'A tuner has a slot', body: 'Friday at four.', next: 'Ring them' };
  it('asks it with the list, and needs nothing but the note and the ambitions', () => {
    const p = movesPrompt(note, both);
    expect(p).toContain(MOVES_QUESTION);
    expect(p).toContain('[a1] “Play a whole piece on the piano without stopping” Where it stands: Two pages in.');
    expect(p).toContain('[a2]');
    expect(p).toContain('A tuner has a slot');
    expect(p).toContain('It tells him to: Ring them');
  });
  it('reads an answer, and takes only an id that is on the list', () => {
    expect(readMoves('```json\n{"moves":"a1","how":"It keeps the piano in tune."}\n```', both)).toEqual({ moves: 'a1', how: 'It keeps the piano in tune.' });
    expect(readMoves('{"moves":null,"how":""}', both)).toEqual({ moves: null, how: '' });
    expect(readMoves('{"moves":"a9","how":"x"}', both)?.moves).toBeNull();
    // No answer says nothing either way.
    expect(readMoves('I could not tell.', both)).toBeNull();
    expect(readMoves('{"verdict":"holds"}', both)).toBeNull();
  });
});
