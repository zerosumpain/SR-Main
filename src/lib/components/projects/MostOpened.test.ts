import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import MostOpened from './MostOpened.svelte';

describe('the most opened row', () => {
  it('loads a separate app fresh, and only that one', () => {
    const { body } = render(MostOpened, { props: { owner: false, items: [{ label: 'Hex', href: '/projects/hex/', external: true }, { label: 'The Engine Room', href: '/projects/engine-room' }] } });
    expect(body.match(/data-sveltekit-reload/g)?.length).toBe(1);
    expect(body).toMatch(/href="\/projects\/hex\/"[^>]*data-sveltekit-reload/);
    expect(body).toContain('Most opened');
  });
  it('is not there at all when nothing has been counted', () => {
    expect(render(MostOpened, { props: { owner: true, items: [] } }).body).not.toContain('<nav');
  });
});
