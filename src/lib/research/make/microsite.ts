/**
 * One self-contained page from a run's findings, in three shapes. PURE.
 *
 * Every word is escaped before it is placed. There is no script and nothing is
 * loaded from anywhere. Sources are named and linked and quoted briefly; the
 * text of a page is never carried over.
 */
import { CITATION, listed } from '../marks';
import { esc } from './html';
import { clip, sayDate, STANDING_WORDS, type Cite, type Finding, type Material } from './material';

export const MICROSITE_TEMPLATES = ['long-read', 'dossier', 'timeline'] as const;
export type MicrositeTemplate = (typeof MICROSITE_TEMPLATES)[number];

export const PAGE_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

const link = (url: string, text: string) =>
  /^https?:\/\//i.test(url) ? `<a href="${esc(url)}" rel="noopener noreferrer nofollow">${esc(text)}</a>` : esc(text);

const jumps = (ns: number[]) => ns.map((n) => `<a href="#s${n}">${n}</a>`).join(', ');

/** `**bold**` and `[n]`, on text already escaped. */
const inline = (text: string, known: ReadonlySet<number>): string =>
  esc(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(CITATION, (whole, inner: string) => {
      const ns = listed(inner).filter((n) => known.has(n));
      return ns.length ? `<sup>${jumps(ns)}</sup>` : whole;
    });

/** Paragraphs, lists, small headings and tables. Anything else is a paragraph. */
export function renderProse(markdown: string, known: ReadonlySet<number>): string {
  const out: string[] = [];
  let open: 'ul' | 'ol' | 'table' | null = null;
  const to = (next: typeof open) => {
    if (open === next) return;
    if (open) out.push(`</${open}>`);
    if (next) out.push(`<${next}>`);
    open = next;
  };
  for (const raw of markdown.split('\n')) {
    const line = raw.trim();
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    const bullet = /^[-*+]\s+(.*)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);
    if (!line) to(null);
    else if (line.startsWith('|')) {
      const cells = line.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
      to('table');
      out.push(`<tr>${cells.map((c) => `<td>${inline(c, known)}</td>`).join('')}</tr>`);
    } else if (heading) {
      to(null);
      out.push(`<h3>${inline(heading[1], known)}</h3>`);
    } else if (bullet || numbered) {
      to(bullet ? 'ul' : 'ol');
      out.push(`<li>${inline((bullet ?? numbered)![1], known)}</li>`);
    } else {
      to(null);
      out.push(`<p>${inline(line, known)}</p>`);
    }
  }
  to(null);
  return out.join('\n');
}

const marks = (f: Finding, known: ReadonlySet<number>) => {
  const [ns, against] = [f.cites, f.against].map((list) => list.filter((n) => known.has(n)));
  return `${ns.length ? ` <sup>${jumps(ns)}</sup>` : ''}${against.length ? ` <sup>against: ${jumps(against)}</sup>` : ''}`;
};

function finding(f: Finding, sources: Map<number, Cite>): string {
  const known = new Set(sources.keys());
  const quotes = f.quotes
    .filter((q) => sources.has(q.n))
    .slice(0, 2)
    .map((q) => {
      const s = sources.get(q.n)!;
      return `<blockquote${q.stance === 'contradicts' ? ' class="against"' : ''}><p>${esc(clip(q.text))}</p><cite>${q.stance === 'contradicts' ? 'Against: ' : ''}${link(s.url, s.publisher || s.title)}</cite></blockquote>`;
    });
  return `<article class="finding"><p><span class="standing ${esc(f.standing)}">${esc(STANDING_WORDS[f.standing] ?? f.standing)}</span> ${esc(f.content)}${marks(f, known)}</p>${quotes.join('')}</article>`;
}

const sourceList = (list: Cite[]) =>
  `<section id="sources"><h2>Sources</h2><ul class="sources">${list
    .map((s) => `<li id="s${s.n}"><b>${s.n}</b> ${link(s.url, s.title)}<small>${esc([s.publisher, s.date ? sayDate(s.date) : null].filter(Boolean).join(', '))}</small></li>`)
    .join('')}</ul></section>`;

const CSS = `
:root{--bg:#fbfaf7;--fg:#1d1d1b;--dim:#62625c;--rule:#dcd9d0;--card:#fff;--accent:#1f4f8b;--warn:#9a3b12}
@media (prefers-color-scheme:dark){:root{--bg:#141416;--fg:#e9e7e1;--dim:#a3a29b;--rule:#34343a;--card:#1d1d21;--accent:#8fbcf0;--warn:#f0a27a}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:1.0625rem/1.65 Georgia,'Times New Roman',serif;overflow-wrap:anywhere}
main{max-width:44rem;margin:0 auto;padding:2.5rem 1.25rem 4rem}
h1,h2,h3,.standing,small,cite,nav{font-family:system-ui,-apple-system,'Segoe UI',sans-serif}
h1{font-size:clamp(1.7rem,5vw,2.6rem);line-height:1.15;margin:0 0 .5rem}
h2{font-size:1.3rem;margin:2.5rem 0 .75rem;padding-top:1rem;border-top:1px solid var(--rule)}
h3{font-size:1.05rem;margin:1.5rem 0 .5rem}
a{color:var(--accent)}
.lede{font-size:1.2rem}
.made,small,cite{color:var(--dim);font-size:.85rem;font-style:normal}
small{display:block}
.finding{margin:0 0 1.25rem}
.standing{font-size:.72rem;text-transform:uppercase;letter-spacing:.04em;color:var(--dim)}
.standing.disputed,.standing.contradicted{color:var(--warn)}
blockquote{margin:.4rem 0 .4rem 0;padding-left:.9rem;border-left:3px solid var(--rule)}
blockquote.against{border-color:var(--warn)}
blockquote p{margin:0}
table{border-collapse:collapse;width:100%;display:block;overflow-x:auto;font-size:.95rem}
td{border:1px solid var(--rule);padding:.35rem .5rem;vertical-align:top}
.sources{list-style:none;padding:0}
.sources li{margin-bottom:.6rem}
body.dossier main{max-width:56rem}
body.dossier .finding,body.dossier .run{background:var(--card);border:1px solid var(--rule);border-radius:6px;padding:.9rem 1rem}
body.dossier .run{margin-bottom:1rem}
.when{list-style:none;margin:0;padding:0 0 0 1.1rem;border-left:2px solid var(--rule)}
.when>li{position:relative;padding-bottom:.25rem}
.when>li::before{content:'';position:absolute;left:-1.5rem;top:.55rem;width:.7rem;height:.7rem;border-radius:50%;background:var(--accent)}
time{font:600 .9rem system-ui,sans-serif;color:var(--accent)}
@media print{:root{--bg:#fff;--fg:#000;--dim:#333;--rule:#999;--card:#fff;--accent:#000;--warn:#000}body{font-size:11pt}main{max-width:none;padding:0}.finding,.sources li{break-inside:avoid}}
`;

export function renderMicrosite(template: MicrositeTemplate, m: Material, o: { title: string; now?: Date }): string {
  const sources = new Map(m.sources.map((s) => [s.n, s]));
  const known = new Set(sources.keys());
  const made = sayDate((o.now ?? new Date()).toISOString().slice(0, 10));
  const summaries = m.runs.filter((r) => r.summary).map((r) => `<p class="lede">${inline(r.summary, known)}</p>`).join('');
  const prose = (r: Material['runs'][number]) =>
    [
      r.answer ? renderProse(r.answer, known) : '',
      ...r.sections.map((s) => `<h2>${esc(s.title)}</h2>${renderProse(s.markdown, known)}`),
      r.openQuestions.length ? `<h2>Still open</h2><ul>${r.openQuestions.map((q) => `<li>${inline(q, known)}</li>`).join('')}</ul>` : '',
    ].join('\n');
  const shown = m.findings.slice(0, 200);

  let body: string;
  if (template === 'timeline') {
    const dated = shown.filter((f) => f.date).sort((a, b) => a.date!.localeCompare(b.date!));
    const rest = shown.filter((f) => !f.date);
    body = [
      summaries,
      `<ol class="when">${dated.map((f) => `<li><time datetime="${esc(f.date!.slice(0, 10))}">${esc(sayDate(f.date!))}</time>${finding(f, sources)}</li>`).join('')}</ol>`,
      rest.length ? `<h2>Without a date</h2>${rest.map((f) => finding(f, sources)).join('')}` : '',
    ].join('\n');
  } else if (template === 'dossier') {
    const group = (title: string, list: Finding[]) => (list.length ? `<h2>${title}</h2>${list.map((f) => finding(f, sources)).join('')}` : '');
    body = [
      m.runs.map((r) => (r.summary ? `<section class="run"><h3>${esc(r.topic)}</h3><p>${inline(r.summary, known)}</p></section>` : '')).join(''),
      group('Disputed or contradicted', shown.filter((f) => f.standing === 'disputed' || f.standing === 'contradicted')),
      group('Agreed', shown.filter((f) => f.standing === 'agreed')),
      group('From one source', shown.filter((f) => !['agreed', 'disputed', 'contradicted'].includes(f.standing))),
    ].join('\n');
  } else {
    body = [
      summaries,
      m.runs.map((r) => (m.runs.length > 1 ? `<h2>${esc(r.topic)}</h2>` : '') + prose(r)).join(''),
      shown.length ? `<h2>What was found</h2>${shown.map((f) => finding(f, sources)).join('')}` : '',
    ].join('\n');
  }

  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${PAGE_CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(o.title)}</title>
<style>${CSS}</style>
</head>
<body class="${template}">
<main>
<h1>${esc(o.title)}</h1>
<p class="made">Put together by software from research sources on ${esc(made)}. Check anything you rely on against the source.</p>
${body}
${sourceList(m.sources)}
</main>
</body>
</html>`;
}
