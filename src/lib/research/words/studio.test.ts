import { describe, expect, it } from 'vitest';
import { previewOf } from '$lib/research/make/preview';
import { analyse, markUnsupported, move, readDraft, speechPieces, stateWords, type Found } from '$lib/research/words/studio';

const DRAFT = [
  '## What matters first', '', 'Insulate the hall first. [1] (against: 2)', '', 'We suggest a second quote.', '',
  '## Sources', '', '1. [A guide](https://council.test/a) (4 May 2026)', '2. A file of yours', '',
  'Drafted by software from the findings cited above. Check it before you use it.',
].join('\n');

describe('readDraft', () => {
  it('keeps each paragraph with its own numbers and reads the list of sources', () => {
    const d = readDraft(DRAFT);
    expect(d.paragraphs).toEqual([
      { heading: 'What matters first', text: 'Insulate the hall first.', cites: [1], against: [2] },
      { heading: null, text: 'We suggest a second quote.', cites: [], against: [] },
    ]);
    expect(d.sources).toEqual([
      { n: 1, title: 'A guide', url: 'https://council.test/a', date: '4 May 2026' },
      { n: 2, title: 'A file of yours', url: null, date: null },
    ]);
    expect(d.note).toMatch(/^Drafted by software/);
  });
  it('takes the note from the end when nothing was cited', () => {
    const d = readDraft('Hello.\n\nDrafted by software from the findings cited above. Check it before you use it.');
    expect(d.paragraphs).toHaveLength(1);
    expect(d.note).toMatch(/^Drafted/);
  });
});

describe('markUnsupported', () => {
  it('marks only the sentence with nothing behind it', () => {
    expect(markUnsupported('It is warm. It costs £900. It is quiet.', ['It costs £900.'])).toEqual([
      { text: 'It is warm. ', bare: false },
      { text: 'It costs £900.', bare: true },
      { text: ' It is quiet.', bare: false },
    ]);
  });
  it('still finds a sentence the splitter took a full stop from', () => {
    expect(markUnsupported('Fuels, e.g. oil, cost more.', ['Fuels, e.g oil, cost more.'])[0].bare).toBe(true);
  });
  it('leaves the text whole when nothing matches', () => {
    expect(markUnsupported('One. Two.', ['Three.'])).toEqual([{ text: 'One. Two.', bare: false }]);
  });
});

describe('analyse', () => {
  const f = (topic: string, standing: string, date: string | null) => ({ topic, standing, date }) as Found;
  it('counts by research, by standing and by year, and picks out disagreement', () => {
    const a = analyse([f('A', 'agreed', '2025-01-01'), f('A', 'disputed', null), f('B', 'single', '2026-03-01')]);
    expect(a.byRun).toEqual([{ label: 'A', n: 2 }, { label: 'B', n: 1 }]);
    expect(a.byYear.map((y) => y.label)).toEqual(['2025', '2026']);
    expect(a.undated).toBe(1);
    expect(a.disagree).toHaveLength(1);
  });
});

describe('small parts', () => {
  it('moves a finding within the tray and not off its ends', () => {
    expect(move([1, 2, 3], 2, -1)).toEqual([1, 3, 2]);
    expect(move([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
  });
  it('gives the voice short pieces and loses no words', () => {
    const text = `${'A short sentence. '.repeat(30)}${'word '.repeat(100)}`;
    const pieces = speechPieces(text);
    expect(pieces.every((p) => p.length <= 200)).toBe(true);
    expect(pieces.join(' ').split(/\s+/)).toEqual(text.trim().split(/\s+/));
  });
  it('says a waiting pack is waiting, not failed', () => {
    expect(stateWords({ status: 'working', error: 'Casebook has a question for you.' })).toBe('Waiting for you');
    expect(stateWords({ status: 'failed', error: 'x' })).toBe('Could not be made');
  });
  it('shows a page as its own first words, as text', () => {
    const p = previewOf({ type: 'html', html: '<h1>T</h1><p class="made">Put together by software.</p><p class="lede">Warm &amp; dry<sup>1</sup></p>' });
    expect(p).toEqual({ type: 'html', text: 'Warm & dry' });
  });
});
