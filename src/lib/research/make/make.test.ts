/** The templates, drawings and text made from findings. All pure. */
import { describe, expect, it } from 'vitest';
import { speakable, toChapters } from './audio';
import { assemble, DRAFT_NOTE } from './draft.server';
import { libraryOf } from './casebook.server';
import { clip, publicOnly, renumber, sayDate, type Material } from './material';
import { MICROSITE_TEMPLATES, PAGE_CSP, renderMicrosite } from './microsite';
import { markdownDocx, reportMarkdown } from './report';
import { chartOf, figureOf, networkOf, timelineOf, wrap } from './svg';

const long = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ');
const material = (): Material => ({
  runs: [{
    id: 'r1', topic: 'Bus fares <b>', private: false, summary: 'Fares rose [1].', answer: '## Answer\nFares rose by 12% [1]. <script>alert(1)</script>',
    sections: [{ title: 'Detail', markdown: '- One [1, 9]' }], tables: [{ title: 'Options', columns: ['A', 'B'], rows: [['x|y', 'z']] }],
    disputes: [], openQuestions: ['Will it last?'], wouldChange: [],
  }],
  findings: [
    { id: 'f1', sessionId: 'r1', content: 'The fare rose by 12% in 2024.', standing: 'agreed', date: '2024-01-01T00:00:00.000Z', quotes: [{ n: 1, text: long, stance: 'supports' }], cites: [1], against: [], private: false },
    { id: 'f2', sessionId: 'r1', content: 'Ridership fell 4 per cent.', standing: 'single', date: '2025-03-05T00:00:00.000Z', quotes: [{ n: 2, text: 'from a private note', stance: 'supports' }], cites: [2], against: [], private: true },
  ],
  sources: [
    { n: 1, url: 'https://example.org/a?x=1&y="2"', title: 'A report "quoted"', publisher: 'Example', date: '2024-05-02T00:00:00.000Z', private: false },
    { n: 2, url: '', title: 'A file of yours', publisher: null, date: null, private: true },
  ],
});

describe('material', () => {
  it('moves citation numbers on and drops ones with no page', () => {
    expect(renumber('a [1] b [2, 3] c [9]', new Map([[1, 4], [2, 5], [3, 5]]))).toBe('a [4] b [5] c ');
  });
  it('leaves a range, an index and code as they were written', () => {
    const said = 'a range [0, 1], items[2] and `list[2]` but fares rose [2]';
    expect(renumber(said, new Map([[1, 7], [2, 8]]))).toBe('a range [0, 1], items[2] and `list[2]` but fares rose [8]');
  });
  it('keeps quotations under forty words', () => {
    expect(clip(long).split(' ')).toHaveLength(39);
  });
  it('takes everything private out of what may leave, including the prose of a run that read files', () => {
    const m = material();
    m.runs[0].private = true;
    const open = publicOnly(m);
    expect(JSON.stringify(open)).not.toMatch(/private note|A file of yours|Fares rose/);
    expect(open.findings.map((f) => f.id)).toEqual(['f1']);
  });
  it('says a bare year as a year', () => {
    expect(sayDate('2024-01-01')).toBe('2024');
    expect(sayDate('2025-03-05')).toBe('5 March 2025');
  });
});

describe('the page', () => {
  it.each(MICROSITE_TEMPLATES)('%s escapes everything, runs nothing and prints whole', (template) => {
    const html = renderMicrosite(template, publicOnly(material()), { title: 'Fares <img src=x onerror=1>' });
    expect(html).toContain(`content="${PAGE_CSP}"`);
    expect(html).not.toMatch(/<script|<img|<details|private note/i);
    expect(html).toContain('href="https://example.org/a?x=1&amp;y=&quot;2&quot;"');
    expect(html).toContain('prefers-color-scheme:dark');
    expect(html).toContain('@media print');
    expect(html).not.toContain('word39');
  });
  it('does not turn a script address into a link', () => {
    const m = material();
    m.sources[0].url = 'javascript:alert(1)';
    expect(renderMicrosite('long-read', m, { title: 't' })).not.toContain('href="javascript');
  });
});

describe('reports', () => {
  it('cites findings, lists sources and makes a Word file', async () => {
    const md = reportMarkdown(material(), { title: 'Report' });
    expect(md).toContain('- The fare rose by 12% in 2024. [1] (Agreed by separate sources)');
    expect(md).toContain('1. [A report "quoted"](https://example.org/a?x=1&y="2") (Example, 2 May 2024)');
    expect(md).toContain('| x\\|y | z |');
    const docx = await markdownDocx(md);
    expect(docx.subarray(0, 2).toString()).toBe('PK');
  });
  it('gives only the chosen findings and their sources when asked', () => {
    const m = material();
    m.findings = m.findings.slice(0, 1);
    const md = reportMarkdown(m, { title: 'R', selected: true });
    expect(md).not.toContain('## Answer');
    expect(md).not.toContain('A file of yours');
  });
});

describe('a finding that sources disagree on', () => {
  const m = (): Material => {
    const all = material();
    all.sources[1] = { n: 2, url: 'https://example.net/b', title: 'Another view', publisher: 'Other', date: null, private: false };
    all.findings = [{ ...all.findings[0], standing: 'disputed', against: [2], quotes: [...all.findings[0].quotes, { n: 2, text: 'it did not rise', stance: 'contradicts' }] }];
    return all;
  };
  it('names the page against it apart from the one behind it, everywhere it is cited', () => {
    const md = reportMarkdown(m(), { title: 'R', selected: true });
    expect(md).toContain('in 2024. [1] (against: 2) (Disputed)');
    expect(md).toContain('Another view');
    expect(renderMicrosite('dossier', m(), { title: 'R' })).toContain('<sup>against: <a href="#s2">2</a></sup>');
    const draft = assemble([{ text: 'The fare rose by 12% in 2024.', facts: ['F1'] }], m().findings, m().sources);
    expect(draft.markdown).toContain('in 2024. [1] (against: 2)');
    expect(draft.markdown).toContain('2. [Another view]');
  });
  it('does not call a page against a paragraph it also backs', () => {
    const both = [m().findings[0], { ...m().findings[0], id: 'f3', content: 'The fare did not rise.', cites: [2], against: [1] }];
    expect(assemble([{ text: 'One page says the fare rose and another that it did not.', facts: ['F1', 'F2'] }], both, m().sources).markdown).toContain('[1, 2]\n');
  });
  it('sends Casebook only what each page said', () => {
    const [first, second] = libraryOf(m());
    expect(first.text).toContain('The fare rose by 12% in 2024.');
    expect(second.text).toBe('"it did not rise"');
  });
});

describe('drawings', () => {
  const finding = (id: string, content: string, date: string | null = null) => ({ id, sessionId: 'r', content, standing: 'single', date, quotes: [], cites: [1], against: [], private: false });
  it('reads percentages and money, not years or counts', () => {
    expect(figureOf('In 2024 there were 30 schools')).toBeNull();
    expect(figureOf('costs £1.2 billion a year')).toMatchObject({ unit: '£', value: 1.2e9 });
    expect(figureOf('up 7.5 per cent since 2019')).toMatchObject({ unit: '%', value: 7.5 });
    expect(figureOf('$3,000 each')).toMatchObject({ unit: '$', value: 3000 });
  });
  it('charts only like with like', () => {
    expect(chartOf([finding('a', 'up 7%'), finding('b', '£3 million')], 't')).toBeNull();
    const c = chartOf([finding('a', 'up 7% <x>'), finding('b', 'down 3%'), finding('c', '£3 million')], 't')!;
    expect(c.svg).toContain('&lt;x&gt;');
    expect(c.svg.match(/<rect/g)).toHaveLength(2);
    expect(c.alt).toContain('7%');
  });
  it('puts dated findings in order', () => {
    expect(timelineOf([finding('a', 'x')], 't')).toBeNull();
    const t = timelineOf([finding('b', 'second', '2025-01-01'), finding('a', 'first', '2020-01-01')], 't')!;
    expect(t.svg.indexOf('first')).toBeLessThan(t.svg.indexOf('second'));
  });
  it('draws a network from the best connected outwards', () => {
    const names = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Alone'].map((name) => ({ id: name, name, type: 'organisation' }));
    const n = networkOf(names, [{ a: 'Alpha', b: 'Beta', how: 'funds' }, { a: 'Alpha', b: 'Gamma', how: 'runs' }, { a: 'Gamma', b: 'Delta', how: 'owns' }], 'Ties')!;
    expect(n.svg.match(/<circle/g)).toHaveLength(4);
    expect(n.svg.match(/<line/g)).toHaveLength(3);
    expect(n.alt).toContain('Alpha to Beta (funds)');
    expect(n.svg).not.toContain('NaN');
  });
  it('wraps text without losing the end silently', () => {
    expect(wrap('one two three four five six', 8, 2)).toEqual(['one two', 'three…']);
  });
});

describe('listening', () => {
  it('says figures and short forms as words', () => {
    expect(speakable('Costs rose 12% to £1.2bn in 2010–2015 [3], e.g. fares & fuel.')).toBe(
      'Costs rose 12 per cent to 1.2 billion pounds in 2010 to 2015, for example, fares and fuel.',
    );
    expect(toChapters([{ title: '', text: '[1]' }, { title: '', text: 'Hello.' }])).toEqual([{ title: 'Part 2', text: 'Hello.' }]);
  });
});

describe('drafts', () => {
  const m = material();
  it('cites from the named findings and lists what rests on nothing', () => {
    const d = assemble(
      [
        { heading: 'Fares', text: 'The fare rose by 12% in 2024 [77].', facts: ['F1'] },
        { text: 'The fare rose by 40% in the same year.', facts: ['F1'] },
        { text: 'Everyone in town agrees that it is unfair.', facts: ['F9'] },
      ],
      [{ ...m.findings[0], quotes: [] }],
      m.sources,
    );
    expect(d.markdown).toContain('The fare rose by 12% in 2024. [1]');
    expect(d.markdown).not.toContain('77');
    expect(d.unsupported).toEqual(['The fare rose by 40% in the same year.', 'Everyone in town agrees that it is unfair.']);
    expect(d.usedFactIds).toEqual(['f1']);
    expect(d.markdown.endsWith(DRAFT_NOTE)).toBe(true);
  });
});

describe('what goes to Casebook', () => {
  it('is findings and short quotations by page, never a file', () => {
    const library = libraryOf(publicOnly(material()));
    expect(library).toHaveLength(1);
    expect(library[0]).toMatchObject({ url: 'https://example.org/a?x=1&y="2"', dateLabel: '2024-05-02' });
    expect(library[0].text).not.toContain('private note');
  });

  it('is the page in its own words when we hold them, up to a limit', () => {
    const m = publicOnly(material());
    const [item] = libraryOf(m, new Map([[m.sources[0].url, `The page itself. ${'x'.repeat(70_000)}`], ['drive:secret', 'A file']]));
    expect(item.text.startsWith('The page itself.')).toBe(true);
    expect(item.text).toHaveLength(60_000);
  });
});
