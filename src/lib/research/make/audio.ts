/** Text written to be heard: chapters, with figures and short forms said as words. PURE. */

export interface Chapter { title: string; text: string }

const MONEY: Record<string, string> = { '£': 'pounds', $: 'dollars', '€': 'euros' };
const SIZE: Record<string, string> = { k: 'thousand', m: 'million', bn: 'billion', tn: 'trillion', thousand: 'thousand', million: 'million', billion: 'billion', trillion: 'trillion' };

export function speakable(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\s*\[\d[\d,;\s]*\]/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\|?[-:| ]{3,}\|?$/gm, '')
    .replace(/\s*\|\s*/g, ', ')
    .replace(/[*_`>]+/g, '')
    .replace(/([£$€])\s?(\d[\d,]*(?:\.\d+)?)(?:\s?(thousand|million|billion|trillion|bn|tn|k|m)\b)?/gi, (_, c: string, n: string, size?: string) =>
      [n, size ? SIZE[size.toLowerCase()] : '', MONEY[c]].filter(Boolean).join(' '))
    .replace(/(\d)\s?(bn|tn)\b/gi, (_, d: string, size: string) => `${d} ${SIZE[size.toLowerCase()]}`)
    .replace(/(\d)\s?%/g, '$1 per cent')
    .replace(/(\d)\s?[–—-]\s?(?=\d)/g, '$1 to ')
    .replace(/\be\.g\.,?/g, 'for example,')
    .replace(/\bi\.e\.,?/g, 'that is,')
    .replace(/\betc\./g, 'and so on.')
    .replace(/\bvs?\.(?=\s)/g, 'against')
    .replace(/\bc\.\s?(?=\d)/g, 'about ')
    .replace(/\s&\s/g, ' and ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ +([.,;:!?])/g, '$1')
    .replace(/,\s*,/g, ',')
    .replace(/^[ ,]+|[ ,]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const toChapters = (parts: Chapter[]): Chapter[] =>
  parts.map((p, i) => ({ title: speakable(p.title) || `Part ${i + 1}`, text: speakable(p.text) })).filter((p) => p.text);
