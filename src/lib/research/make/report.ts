/** A report of one run or several, as Markdown and as a Word file made from that Markdown. */
import { Document, ExternalHyperlink, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import { marksOf } from '../marks';
import { clip, sayDate, STANDING_WORDS, type Material } from './material';

/** A table cell may not end its own row. */
const cell = (s: string) => s.replace(/\s+/g, ' ').replace(/\|/g, '\\|');
const label = (s: string) => s.replace(/[[\]]/g, '');

export function reportMarkdown(m: Material, o: { title: string; selected?: boolean; now?: Date }): string {
  const out: string[] = [`# ${o.title}`, '', `Prepared ${sayDate((o.now ?? new Date()).toISOString().slice(0, 10))} from research done on this site.`, ''];
  const block = (heading: string, items: string[]) => {
    if (items.length) out.push(heading, '', ...items.map((i) => `- ${i}`), '');
  };
  const many = m.runs.length > 1;
  const h = many ? '###' : '##';
  // Chosen findings stand alone: a whole answer would bring back what was left out.
  if (!o.selected) {
    for (const r of m.runs) {
      if (many) out.push(`## ${r.topic}`, '');
      if (r.summary) out.push(r.summary, '');
      if (r.answer) out.push(r.answer, '');
      for (const s of r.sections) out.push(`${h} ${s.title}`, '', s.markdown, '');
      for (const t of r.tables) {
        out.push(`${h} ${t.title}`, '', `| ${t.columns.map(cell).join(' | ')} |`, `| ${t.columns.map(() => '---').join(' | ')} |`);
        out.push(...t.rows.map((row) => `| ${row.map(cell).join(' | ')} |`), '');
      }
      block(`${h} Where the sources disagree`, r.disputes);
      block(`${h} Still open`, r.openQuestions);
      block(`${h} What would change the answer`, r.wouldChange);
    }
  }
  if (m.findings.length) {
    out.push('## Findings', '');
    for (const f of m.findings) {
      out.push(`- ${f.content}${marksOf(f.cites, f.against)} (${STANDING_WORDS[f.standing] ?? f.standing})`);
      for (const q of f.quotes.slice(0, 3)) out.push(`  - ${q.stance === 'contradicts' ? 'Against' : 'Source'} [${q.n}]: "${clip(q.text)}"`);
    }
    out.push('');
  }
  const cited = o.selected ? new Set(m.findings.flatMap((f) => [...f.cites, ...f.against])) : null;
  const list = m.sources.filter((s) => !cited || cited.has(s.n));
  if (list.length) {
    out.push('## Sources', '');
    for (const s of list) {
      const about = [s.publisher, s.date ? sayDate(s.date) : null].filter(Boolean).join(', ');
      out.push(`${s.n}. ${s.url ? `[${label(s.title)}](${s.url.replace(/\)/g, '%29')})` : s.title}${about ? ` (${about})` : ''}`);
    }
    out.push('');
  }
  return out.join('\n');
}

const INLINE = /(\*\*[^*]+\*\*|\[[^\]]+\]\((?:https?:)[^)\s]+\))/g;

function runsOf(text: string): Array<TextRun | ExternalHyperlink> {
  return text.split(INLINE).filter(Boolean).map((part) => {
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) return new ExternalHyperlink({ link: link[2], children: [new TextRun({ text: link[1], style: 'Hyperlink' })] });
    if (part.startsWith('**')) return new TextRun({ text: part.slice(2, -2), bold: true });
    return new TextRun(part);
  });
}

const HEADINGS = [HeadingLevel.TITLE, HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];
const cellsOf = (line: string) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

/** Headings, lists, tables, bold and links: what the site's own reports and drafts use. */
export async function markdownDocx(markdown: string): Promise<Buffer> {
  const children: Array<Paragraph | Table> = [];
  let rows: string[][] = [];
  const flush = () => {
    if (!rows.length) return;
    children.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: rows.map((r) => new TableRow({ children: r.map((c) => new TableCell({ children: [new Paragraph({ children: runsOf(c) })] })) })),
    }));
    rows = [];
  };
  for (const line of markdown.split('\n')) {
    if (line.trim().startsWith('|')) {
      const cells = cellsOf(line);
      if (!cells.every((c) => /^:?-+:?$/.test(c))) rows.push(cells);
      continue;
    }
    flush();
    if (!line.trim()) continue;
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    const bullet = /^(\s*)[-*]\s+(.*)$/.exec(line);
    if (heading) children.push(new Paragraph({ heading: HEADINGS[heading[1].length - 1], children: runsOf(heading[2]) }));
    else if (bullet) children.push(new Paragraph({ bullet: { level: bullet[1].length >= 2 ? 1 : 0 }, children: runsOf(bullet[2]) }));
    // Numbered lines keep their own numbers: they are what the text cites.
    else children.push(new Paragraph({ spacing: { after: 120 }, children: runsOf(line) }));
  }
  flush();
  return Buffer.from(await Packer.toBuffer(new Document({ sections: [{ children }] })));
}
