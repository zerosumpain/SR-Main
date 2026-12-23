import { describe, expect, it } from 'vitest';
import { staticBar, withStaticBar } from './static-bar';

describe('the bar on a page with no Svelte', () => {
  it('goes home, to Projects, and to the project itself', () => {
    const hrefs = [...staticBar('sr. pulse', '/projects/pulse/').matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(['/', '/projects', '/projects/pulse/']);
  });

  it('is the first thing in the body, once', () => {
    const page = '<html><head></head><body class="x"><main>Hi</main></body></html>';
    const served = withStaticBar(page, 'A & B', '/projects/a/');
    expect(served).toMatch(/<body class="x"><style>[\s\S]*<\/style><div class="srbar served"/);
    expect(served).toContain('<span>A &amp; B</span>');
    expect(served.endsWith('<main>Hi</main></body></html>')).toBe(true);
    expect(withStaticBar(served, 'A & B', '/projects/a/')).toBe(served);
  });

  it('leaves a fragment alone', () => {
    expect(withStaticBar('<p>no body</p>', 'A', '/a')).toBe('<p>no body</p>');
  });
});
