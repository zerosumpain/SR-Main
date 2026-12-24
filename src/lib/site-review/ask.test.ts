import { describe, expect, it } from 'vitest';
import { ASK_MAX, askCard, askProblem, askTitle } from './ask';

describe('something he asks for himself', () => {
  it.each([
    ['Add a tide table to Trips.', 'Add a tide table to Trips'],
    ['# Tide times\n\nA page of them.', 'Tide times'],
    ['---\n##\nFix the menu', 'Fix the menu'],
    [`Add a tide table to Trips. ${'It should show the week ahead. '.repeat(6)}`, 'Add a tide table to Trips'],
  ])('is named by the first thing he said %#', (text, title) => expect(askTitle(text)).toBe(title));
  it('cuts a run-on sentence at a word', () => {
    const t = askTitle('word '.repeat(60));
    expect(t.length).toBeLessThanOrEqual(110);
    expect(t).toMatch(/word…$/);
  });
  it('has to say something, and not a whole document', () => {
    expect(askProblem('  ?? ')).toMatch(/Say what/);
    expect(askProblem('x '.repeat(ASK_MAX))).toMatch(/Keep it under/);
    expect(askProblem('Bigger text on the TV')).toBeNull();
  });
  it('is one label and one value a line after the first, which is how jkai draws it', () => {
    const [what, ...rest] = askCard({ text: 'Add X: now', repo: 'SR-Main', ahead: 1, criteria: 2 }).split('\n');
    expect(what).toBe('Ask Claude Code for: Add X: now');
    expect(rest.every((l) => /^[A-Z][a-z ]+: \S/.test(l))).toBe(true);
    expect(rest).toContain('In line: behind 1 other');
  });
});
