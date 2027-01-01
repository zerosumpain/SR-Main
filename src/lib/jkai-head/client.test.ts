import { describe, expect, it, vi } from 'vitest';

const owner = vi.hoisted(() => ({ is: true }));
vi.mock('$lib/server/owner', () => ({ isOwnerRequest: async () => owner.is }));
import { GET } from '../../routes/sr-jkai.js/+server';
import { headScript } from './client';

const get = async (locals: object = {}) => (await GET({ locals } as never)) as Response;

describe('jkai’s head as a script', () => {
  it('stands on its own once serialised', () => {
    const js = headScript();
    expect(() => new Function(js)).not.toThrow();
    // Anything imported would be a bundler's name at run time, and undefined in the page.
    expect(js).not.toMatch(/__vi_import|__vite|\bFACE_SVG\b/);
    // A page's policy may refuse inline styles.
    expect(js).not.toMatch(/style=\\?"/);
  });

  it('asks for the 3D head only from the app that has it, and only once the page is done', () => {
    const js = headScript();
    expect(js.match(/new Worker\(/g)).toHaveLength(1);
    expect(js).toContain('/projects/jkai-3d/corner');
    expect(js).toMatch(/requestIdleCallback/);
    // No 3D engine in the script itself: it is on every page.
    expect(js.length).toBeLessThan(60_000);
  });

  it('is given to the owner, and to nobody else, nor while viewing as somebody', async () => {
    expect(await (await get()).text()).toContain('sr-jkai-head');
    expect(await (await get({ viewingAs: { email: 'x' } })).text()).not.toContain('sr-jkai-head');
    owner.is = false;
    const other = await get();
    expect(await other.text()).not.toContain('sr-jkai-head');
    expect(other.headers.get('cache-control')).toContain('no-store');
  });
});
