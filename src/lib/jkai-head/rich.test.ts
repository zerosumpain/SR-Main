import { describe, expect, it } from 'vitest';
import { rich, TAGS, type Rich } from './rich';

const flat = (r: Rich[]): string => r.map((n) => (typeof n === 'string' ? n : flat(n[1]))).join('');
const tags = (r: Rich[]): string[] => r.flatMap((n) => (typeof n === 'string' ? [] : [n[0], ...tags(n[1])]));

describe('what he wrote, for the bubble', () => {
  it('keeps tables, lists, links and emphasis', () => {
    expect(rich('| Bin | Day |\n|---|---|\n| **Blue** | Wed |')).toEqual([['table', [['tr', [['th', ['Bin']], ['th', ['Day']]]], ['tr', [['td', [['b', ['Blue']]]], ['td', ['Wed']]]]]]]);
    const all = rich('# Hi\n\nSee [the plan](/drive) & `a<b`\n\n1. one\n2. two\n\n```js\nx < 1\n```\n\n> said');
    expect(new Set(tags(all))).toEqual(new Set(['h', 'p', 'a', 'code', 'ol', 'li', 'pre', 'quote']));
    expect(flat(all)).toContain('a<b');
    for (const t of tags(all)) expect(TAGS).toContain(t);
  });

  it('shows markup as characters and drops an address that is not one', () => {
    const r = rich('<img src=x onerror=alert(1)>\n\n[a](javascript:alert(1)) [b](//evil.test) [c](https://ok.test)');
    expect(flat(r)).toContain('<img src=x');
    expect(JSON.stringify(r)).not.toMatch(/"javascript:|"\/\/evil/);
    expect(JSON.stringify(r)).toContain('"https://ok.test"');
  });
});
