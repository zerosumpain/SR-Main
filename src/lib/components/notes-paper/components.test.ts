import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import DateStamp from './DateStamp.svelte';
import EndMark from './EndMark.svelte';
import PencilDot from './PencilDot.svelte';
import Tally from './Tally.svelte';

describe('notes-paper components', () => {
  it('draws a tally a stroke a count, and names it only when asked', () => {
    const named = render(Tally, { props: { count: 7, label: 'seven minute read' } }).body;
    expect(named).toContain('role="img"');
    expect(named).toContain('aria-label="seven minute read"');
    // One gate (four uprights and a slash) and two odd strokes: seven moves.
    expect((named.match(/M/g) ?? []).length).toBe(7);
    const quiet = render(Tally, { props: { count: 3 } }).body;
    expect(quiet).toContain('aria-hidden="true"');
    expect(render(Tally, { props: { count: 0 } }).body).not.toContain('<svg');
  });

  it('stamps a date as a time element when given a machine date', () => {
    const body = render(DateStamp, { props: { date: '28 Sept 2026', datetime: '2026-09-28', sub: 'essays' } }).body;
    expect(body).toMatch(/<time class="np-stamp-d[^"]*" datetime="2026-09-28">28 Sept 2026<\/time>/);
    expect(body).toContain('essays');
  });

  it('marks a word with the same pencil every time, as decoration', () => {
    const a = render(PencilDot, { props: { word: 'essays' } }).body;
    expect(a).toBe(render(PencilDot, { props: { word: 'Essays' } }).body);
    expect(a).toContain('aria-hidden="true"');
    expect(render(EndMark, { props: {} }).body).toContain('class="np-end');
  });
});
