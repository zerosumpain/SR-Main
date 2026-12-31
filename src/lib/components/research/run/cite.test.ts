import { describe, expect, it } from 'vitest';
import { renderCited } from './cite';

const pages = new Map([
  [1, 'First page'],
  [2, 'A "quoted" <title>'],
  [3, 'Third'],
]);
const numbers = (html: string) => [...html.matchAll(/data-cite="(\d+)"/g)].map((m) => Number(m[1]));

describe('renderCited', () => {
  it('makes a button of each number, however they are written', () => {
    expect(numbers(renderCited('One [1]. Two [2, 3]. Three [1][3].', pages))).toEqual([1, 2, 3, 1, 3]);
  });

  it('leaves the writer’s own brackets as written', () => {
    const html = renderCited('Known [1]. Unknown [9]. Half [8, 3].', pages);
    expect(numbers(html)).toEqual([1, 3]);
    expect(html).toContain('Unknown [9].');
    expect(html).toContain('Half [8, <button');
    const maths = 'A probability is in [0, 1]. The first is items[0], then items[1] and grid[2][3].';
    expect(renderCited(maths, pages)).toBe(`<p>${maths}</p>\n`);
    expect(renderCited('One in [2, 3].', new Map())).toContain('One in [2, 3].');
  });

  it('leaves links and code as they are', () => {
    const html = renderCited('[1](https://example.org) and `a[1]` and [read [2]](https://example.org/b)', pages);
    expect(numbers(html)).toEqual([]);
    expect(html).toContain('a[1]');
  });

  it('sanitises what a page could slip into the text', () => {
    const html = renderCited('<img src=x onerror=alert(1)><script>alert(1)</script> <button data-cite="1" onclick="x()">no</button> [x](javascript:alert(1)) ok [2]', pages);
    expect(html).not.toMatch(/<img|<script|onerror|onclick|javascript:/i);
    expect(numbers(html)).toEqual([2]);
    expect(html).toContain('aria-label="Source 2: A &quot;quoted&quot; &lt;title&gt;"');
  });

  it('can stay on one line', () => {
    expect(renderCited('Cell [1]', pages, true)).not.toContain('<p>');
  });
});
