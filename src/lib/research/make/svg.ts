/** Charts, timelines and networks drawn by code from what was found. PURE. */
import { begin, bounds, clipLabel, grow, type Graph, type Tie } from '$lib/things-graph/graph';
import { esc } from './html';
import { sayDate, type Finding } from './material';

export interface Drawing {
  svg: string;
  /** The same thing in words. */
  alt: string;
}

const STYLE = `<style>
svg{background:#fbfaf7;font-family:system-ui,-apple-system,'Segoe UI',sans-serif}
text{fill:#1d1d1b;font-size:13px}.dim{fill:#62625c}.title{font-size:17px;font-weight:600}
.bar,.dot{fill:#2a68ad}.line{stroke:#b9b5aa;stroke-width:1.5;fill:none}
.g0{fill:#2a68ad}.g1{fill:#a5521f}.g2{fill:#2f7d55}.g3{fill:#7a4b9a}.g4{fill:#6b6b63}
@media (prefers-color-scheme:dark){svg{background:#141416}text{fill:#e9e7e1}.dim{fill:#a3a29b}.bar,.dot,.g0{fill:#8fbcf0}.g1{fill:#f0a27a}.g2{fill:#8bd1a8}.g3{fill:#cda6e8}.g4{fill:#a3a29b}.line{stroke:#4a4a52}}
</style>`;

const frame = (x: number, y: number, w: number, h: number, title: string, desc: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}" role="img"><title>${esc(title)}</title><desc>${esc(desc)}</desc>${STYLE}${body}</svg>`;

const text = (x: number, y: number, s: string, extra = '') => `<text x="${x}" y="${y}"${extra ? ` ${extra}` : ''}>${esc(s)}</text>`;

/** Break at spaces into lines of about `width` characters, at most `max` lines. */
export function wrap(s: string, width: number, max: number): string[] {
  const lines: string[] = [''];
  for (const word of s.replace(/\s+/g, ' ').trim().split(' ')) {
    const w = word.length > width ? `${word.slice(0, width - 1)}…` : word;
    const at = lines.length - 1;
    if (!lines[at]) lines[at] = w;
    else if (lines[at].length + 1 + w.length <= width) lines[at] += ` ${w}`;
    else lines.push(w);
  }
  if (lines.length <= max) return lines;
  return [...lines.slice(0, max - 1), `${lines[max - 1].slice(0, width - 1)}…`];
}

export interface Figure {
  /** '%', '£', '$' or '€': only like is drawn beside like. */
  unit: string;
  value: number;
  said: string;
}

const FIGURE = /(?<![\w.,])([£$€])?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\s?%|\s(?:per cent|percent)\b|\s?(?:trillion|billion|bn|million|thousand|m|k)\b)?/gi;
const SCALE: Record<string, number> = { thousand: 1e3, k: 1e3, million: 1e6, m: 1e6, billion: 1e9, bn: 1e9, trillion: 1e12 };

/** The first percentage or sum of money a finding states. */
export function figureOf(content: string): Figure | null {
  for (const m of content.matchAll(FIGURE)) {
    const [said, currency, whole, part = '', tail = ''] = m;
    const suffix = tail.trim().toLowerCase();
    const percent = suffix === '%' || suffix.startsWith('per');
    if (!percent && !currency) continue;
    const value = Number(whole.replace(/,/g, '') + part) * (percent ? 1 : (SCALE[suffix] ?? 1));
    if (Number.isFinite(value)) return { unit: percent ? '%' : currency!, value, said: said.trim() };
  }
  return null;
}

const MAX_BARS = 14;

export function chartOf(findings: Finding[], title: string): Drawing | null {
  const groups = new Map<string, Array<{ f: Finding; fig: Figure }>>();
  for (const f of findings) {
    const fig = figureOf(f.content);
    if (fig) groups.set(fig.unit, [...(groups.get(fig.unit) ?? []), { f, fig }]);
  }
  const best = [...groups.values()].sort((a, b) => b.length - a.length)[0];
  if (!best || best.length < 2) return null;
  const rows = best.slice(0, MAX_BARS);
  // In date order when every one is dated, else largest first.
  rows.sort((a, b) => (rows.every((r) => r.f.date) ? a.f.date!.localeCompare(b.f.date!) : b.fig.value - a.fig.value));
  const unit = best[0].fig.unit === '%' ? 'percentages' : 'sums of money';
  const max = Math.max(...rows.map((r) => r.fig.value)) || 1;
  const W = 640;
  let y = 56;
  const body: string[] = [text(16, 26, clipLabel(title, 70), 'class="title"'), text(16, 45, `The ${unit} the findings give. They may not measure the same thing: read each label.`, 'class="dim"')];
  for (const { f, fig } of rows) {
    const marks = f.cites.length ? ` [${f.cites.join(', ')}]` : '';
    for (const line of wrap(`${f.content}${marks}`, 92, 2)) body.push(text(16, (y += 16), line));
    const width = Math.max(2, Math.round((fig.value / max) * 480));
    body.push(`<rect class="bar" x="16" y="${y + 6}" width="${width}" height="14" rx="2"/>`, text(24 + width, y + 18, fig.said, 'font-weight="600"'));
    y += 28;
  }
  return { svg: frame(0, 0, W, y + 16, title, `Bar chart of ${rows.length} ${unit}.`, body.join('')), alt: `Bar chart of ${unit}: ${rows.map((r) => `${r.fig.said}, ${r.f.content}`).join('; ')}` };
}

const MAX_EVENTS = 40;

export function timelineOf(findings: Finding[], title: string): Drawing | null {
  const dated = findings.filter((f) => f.date).slice(0, MAX_EVENTS).sort((a, b) => a.date!.localeCompare(b.date!));
  if (dated.length < 2) return null;
  let y = 44;
  const dots: string[] = [];
  const body: string[] = [text(16, 26, clipLabel(title, 70), 'class="title"')];
  for (const f of dated) {
    y += 18;
    dots.push(`<circle class="dot" cx="24" cy="${y - 4}" r="5"/>`);
    body.push(text(40, y, sayDate(f.date!), 'font-weight="600"'));
    const marks = f.cites.length ? ` [${f.cites.join(', ')}]` : '';
    for (const line of wrap(`${f.content}${marks}`, 88, 3)) body.push(text(40, (y += 17), line));
    y += 8;
  }
  const line = `<path class="line" d="M24 58V${y - 20}"/>`;
  return {
    svg: frame(0, 0, 640, y + 12, title, `Timeline of ${dated.length} findings.`, line + dots.join('') + body.join('')),
    alt: `Timeline: ${dated.map((f) => `${sayDate(f.date!)}, ${f.content}`).join('; ')}`,
  };
}

export interface Named { id: string; name: string; type: string }
export interface Link { a: string; b: string; how: string }

const MAX_NODES = 30;
const groupOf = (type: string) => ({ person: 'g1', organisation: 'g0', organization: 'g0', place: 'g2', location: 'g2', event: 'g3' })[type.toLowerCase()] ?? 'g4';

export function networkOf(names: Named[], links: Link[], title: string): Drawing | null {
  const degree = new Map<string, number>();
  for (const l of links) {
    if (l.a === l.b) continue;
    degree.set(l.a, (degree.get(l.a) ?? 0) + 1);
    degree.set(l.b, (degree.get(l.b) ?? 0) + 1);
  }
  const top = names.filter((n) => degree.has(n.id)).sort((a, b) => degree.get(b.id)! - degree.get(a.id)!).slice(0, MAX_NODES);
  if (top.length < 3) return null;
  const byId = new Map(top.map((n) => [n.id, n]));
  const tie = (id: string, how: string): Tie => ({ id, label: byId.get(id)!.name, group: groupOf(byId.get(id)!.type), how });
  const tiesOf = (id: string) =>
    links
      .flatMap((l) => (l.a === id && byId.has(l.b) ? [tie(l.b, l.how)] : l.b === id && byId.has(l.a) ? [tie(l.a, l.how)] : []))
      .sort((x, y) => degree.get(y.id)! - degree.get(x.id)!);

  // Outwards from the best connected; a part that joins to nothing drawn is left to the count below.
  let graph: Graph = begin(tie(top[0].id, ''));
  const queue = [top[0].id];
  for (let i = 0; i < queue.length; i += 1) {
    const out = grow(graph, queue[i], tiesOf(queue[i]), MAX_NODES);
    graph = out.graph;
    queue.push(...out.added);
  }

  const at = new Map(graph.nodes.map((n) => [n.id, n]));
  const box = bounds(graph.nodes);
  const lines = graph.edges.map((e) => `<line class="line" x1="${at.get(e.a)!.x.toFixed(1)}" y1="${at.get(e.a)!.y.toFixed(1)}" x2="${at.get(e.b)!.x.toFixed(1)}" y2="${at.get(e.b)!.y.toFixed(1)}"><title>${esc(e.how ?? '')}</title></line>`);
  const nodes = graph.nodes.map(
    (n) => `<circle class="${esc(n.group)}" cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="9"/>${text(Number(n.x.toFixed(1)), Number((n.y + 26).toFixed(1)), clipLabel(n.label), 'text-anchor="middle"')}`,
  );
  const left = names.length - graph.nodes.length;
  const desc = `Network of ${graph.nodes.length} names and how they are tied${left > 0 ? `; ${left} more are not drawn` : ''}.`;
  const said = graph.edges.slice(0, 40).map((e) => `${at.get(e.a)!.label} to ${at.get(e.b)!.label}${e.how ? ` (${e.how})` : ''}`);
  const [x, y] = [Math.floor(box.x1 - 16), Math.floor(box.y1 - 16)];
  return { svg: frame(x, y, Math.ceil(box.x2 - box.x1 + 32), Math.ceil(box.y2 - box.y1 + 32), title, desc, lines.join('') + nodes.join('')), alt: `${desc} ${said.join('; ')}` };
}
