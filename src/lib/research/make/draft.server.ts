/**
 * Writing a draft from findings. Each paragraph names the findings it rests on;
 * code turns those into citations and lists whatever rests on nothing.
 *
 * The model has no tools and no way to search. It is never presented as a
 * person's writing.
 */
import { voiceBlock } from '$lib/voice/block';
import { askJson } from '../llm.server';
import { marksOf } from '../marks';
import { sentencesOf } from '../steps/citations';
import { fenced, UNTRUSTED_RULE } from '../untrusted';
import { clip, sayDate, type Cite, type Finding } from './material';

export const FORMS = {
  briefing: 'a short briefing: what matters first, then the detail under a few headings',
  summary: 'a summary for one named reader: what they most need to know, in the order they need it',
  submission: 'a submission to a decision maker: the recommendation, then the case for it, then the risks',
  blog: 'a draft blog post in plain, direct prose',
  'talking-points': 'talking points: short lines that can be said aloud, one idea each',
  letter: 'a letter, with a greeting and a sign-off and no invented names or addresses',
  'options-paper': 'an options paper: each realistic option, what speaks for and against it, and which to take',
  questions: 'questions to ask: each a single pointed question, with a line on why it is worth asking',
} as const;
export type DraftForm = keyof typeof FORMS;

export const isForm = (v: unknown): v is DraftForm => typeof v === 'string' && Object.hasOwn(FORMS, v);

export const DRAFT_NOTE = 'Drafted by software from the findings cited above. Check it before you use it.';
const MAX_FINDINGS = 60;

export interface Block { heading?: string; text: string; facts?: string[] }
export interface Draft {
  markdown: string;
  unsupported: string[];
  usedFactIds: string[];
}

const numbersIn = (s: string) => (s.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,/g, ''));

/**
 * Turn the model's blocks into the draft. PURE. A sentence is unsupported when
 * its paragraph names no finding, or it gives a figure none of them contains.
 */
export function assemble(blocks: Block[], findings: Finding[], sources: Cite[]): Draft {
  const byTag = new Map(findings.map((f, i) => [`F${i + 1}`, f]));
  const out: string[] = [];
  const unsupported: string[] = [];
  const used = new Set<string>();
  const cited = new Set<number>();
  for (const b of blocks) {
    // Its own markers, links and markup are not to be trusted: citations come from the named findings.
    const text = b.text.replace(/\s*\[(?:F?\d+[\s,;]*)+\]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s*\(against: [^)]*\)/gi, '').replace(/<[^>]+>/g, '').trim();
    if (b.heading) out.push(`## ${b.heading.replace(/[#\n]+/g, ' ').trim()}`, '');
    if (!text) continue;
    const named = (b.facts ?? []).flatMap((t) => byTag.get(t) ?? []);
    const merged = (lists: number[][]) => [...new Set(lists.flat())].sort((x, y) => x - y);
    const marks = merged(named.map((f) => f.cites));
    // Both sides of a dispute named together: each page is cited for what it says.
    const against = merged(named.map((f) => f.against)).filter((n) => !marks.includes(n));
    for (const f of named) used.add(f.id);
    for (const n of [...marks, ...against]) cited.add(n);
    const sentences = sentencesOf(text);
    if (!named.length) unsupported.push(...sentences);
    else {
      const known = new Set(named.flatMap((f) => numbersIn(`${f.content} ${f.date ?? ''} ${f.quotes.map((q) => q.text).join(' ')}`)));
      unsupported.push(...sentences.filter((s) => numbersIn(s.replace(/^\d+[.)]\s+/, '')).some((n) => !known.has(n))));
    }
    out.push(`${text}${marksOf(marks, against)}`, '');
  }
  const list = sources.filter((s) => cited.has(s.n));
  if (list.length) {
    out.push('## Sources', '');
    for (const s of list) out.push(`${s.n}. ${s.url ? `[${s.title.replace(/[[\]]/g, '')}](${s.url.replace(/\)/g, '%29')})` : s.title}${s.date ? ` (${sayDate(s.date)})` : ''}`);
    out.push('');
  }
  out.push(DRAFT_NOTE);
  return { markdown: out.join('\n'), unsupported, usedFactIds: [...used] };
}

export const listFindings = (findings: Finding[]) =>
  findings
    .map((f, i) => {
      const said = (against: boolean) => f.quotes.find((q) => (q.stance === 'contradicts') === against);
      const [backing, opposing] = [said(false), said(true)];
      return `F${i + 1} (${f.standing}${f.date ? `, ${sayDate(f.date)}` : ''}) ${f.content}${backing ? `\n   "${clip(backing.text)}"` : ''}${opposing ? `\n   another source disagrees: "${clip(opposing.text)}"` : ''}`;
    })
    .join('\n');

export async function writeDraft(o: {
  need: string;
  audience?: string;
  form: DraftForm;
  words?: number;
  findings: Finding[];
  sources: Cite[];
  /** Write it the way the owner writes. */
  voice?: boolean;
  revise?: { previous: string; note: string };
  signal?: AbortSignal;
}): Promise<Draft> {
  const findings = o.findings.slice(0, MAX_FINDINGS);
  const voice = o.voice ? voiceBlock(o.form === 'blog' || o.form === 'letter' ? 'public-prose' : 'explanatory') : '';
  const raw = await askJson<{ blocks?: unknown }>({
    role: 'deep',
    system: [`You draft documents in British English from research findings and nothing else. Do not add facts, figures, names or quotations that are not in the findings. You have no tools and take no action. ${UNTRUSTED_RULE}`, voice].filter(Boolean).join('\n\n'),
    user: [
      `Write ${FORMS[o.form]}.`,
      `What it is for: ${o.need}`,
      o.audience ? `Who will read it: ${o.audience}` : '',
      o.words ? `About ${o.words} words.` : '',
      fenced('Findings', listFindings(findings)),
      o.revise ? `${fenced('The draft so far', o.revise.previous.slice(0, 20_000))}\nChange it as follows: ${o.revise.note}` : '',
      'Answer with JSON: {"blocks": [{"heading": "optional", "text": "one paragraph or one list item", "facts": ["F1", "F3"]}]}. "facts" names the findings the text rests on; leave it empty only for greetings and linking sentences. Do not write citation numbers yourself.',
    ].filter(Boolean).join('\n\n'),
    maxTokens: 9000,
    signal: o.signal,
  });
  const blocks = (Array.isArray(raw.blocks) ? raw.blocks : []).flatMap((b): Block[] => {
    const v = (b ?? {}) as Record<string, unknown>;
    if (typeof v.text !== 'string') return [];
    return [{ text: v.text, heading: typeof v.heading === 'string' ? v.heading : undefined, facts: Array.isArray(v.facts) ? v.facts.map(String) : [] }];
  });
  if (!blocks.length) throw new Error('The model did not give a usable draft.');
  return assemble(blocks, findings, o.sources);
}
