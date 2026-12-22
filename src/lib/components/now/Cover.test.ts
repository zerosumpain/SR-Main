import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import Cover from './Cover.svelte';

const cover = (props: { tagline?: string; here?: number | null } = {}) => render(Cover, { props: { tagline: 'A line.', here: 3, next: null, ...props } }).body.replace(/<!--.*?-->/g, '');
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

describe('the cover', () => {
  it('says whose site this is, in the only h1', () => {
    const html = cover();
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    const h1 = html.match(/<h1\b[^>]*>(.*?)<\/h1>/s)![1].replace(/<[^>]+>/g, '');
    expect(h1).toBe('JK’s strange ramblings');
    expect(html).not.toMatch(/<h1[^>]*(sr-only|aria-hidden)/);
  });

  it('says what he does and who makes the site, with the way to how, whatever the tagline is', () => {
    for (const tagline of ['', 'Something else entirely.']) {
      const html = cover({ tagline });
      expect(words(html)).toContain('a data professional. This is my personal site, and AI agents write, test and ship its code.');
      expect(html).toContain('href="/projects/engine-room"');
      expect(html).toContain('href="#crowd"');
    }
  });

  it('sets the tagline it is given, and leaves no gap for one that is empty', () => {
    expect(cover({ tagline: 'Something else entirely.' })).toMatch(/<p class="say line[^"]*">Something else entirely\.<\/p>/);
    expect(cover({ tagline: '' })).not.toMatch(/class="say line/);
  });

  it('renders the tagline as text, never as markup', () => {
    const html = cover({ tagline: '<img src=x onerror=alert(1)> & <b>bold</b>' });
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)> &amp; &lt;b>bold&lt;/b>');
  });

  it('keeps curly quotes as typed', () => {
    expect(cover({ tagline: 'JK’s “line”' })).toContain('JK’s “line”');
  });

  it('makes room for the longest line he can save', () => {
    expect(cover({ tagline: 'x'.repeat(200) })).toMatch(/class="cover[^"]*\blong\b/);
    expect(cover({ tagline: 'Short.' })).not.toMatch(/class="cover[^"]*\blong\b/);
  });

  it('is a dash and a reason when the counter is not answering, never a nought or a guess', () => {
    const text = words(cover({ here: null, tagline: '' }));
    expect(text).toContain('—');
    expect(text).toContain("the counter isn't answering");
    expect(text).not.toMatch(/\d|just you|One dot|null|NaN/);
  });

  it('counts the reader, even before the counter has noticed them', () => {
    for (const here of [0, 1]) expect(words(cover({ here }))).toMatch(/\b1 just you, by the look of it/);
    expect(words(cover({ here: 7 }))).toMatch(/\b7 people reading, you included/);
  });
});
