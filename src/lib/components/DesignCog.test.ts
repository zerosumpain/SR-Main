import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';

const state = vi.hoisted(() => ({ page: { url: new URL('http://x/blog'), data: {} as Record<string, unknown> } }));
vi.mock('$app/state', () => state);

import DesignCog from './DesignCog.svelte';

describe('the design cog', () => {
  beforeEach(() => {
    state.page.url = new URL('http://x/blog');
    state.page.data = {};
  });

  it('opens the studio on the page it was pressed on, for the owner', () => {
    state.page.data = { isOwner: true };
    const html = render(DesignCog).body;
    expect(html).toContain('href="/admin/estate/design-system/studio?page=%2Fblog"');
  });

  it('is never drawn unless the session says owner', () => {
    for (const data of [{}, { isOwner: false }, { isOwner: 'yes' }, { isOwner: true, healthReadOnly: true }]) {
      state.page.data = data;
      expect(render(DesignCog).body).not.toContain('design-cog');
    }
    state.page.data = { isOwner: true };
    expect(render(DesignCog, { props: { allowed: false } }).body).not.toContain('design-cog');
  });

  it('marks the studio itself as the current page', () => {
    state.page.data = { isOwner: true };
    state.page.url = new URL('http://x/admin/estate/design-system/studio');
    const html = render(DesignCog).body;
    expect(html).toContain('href="/admin/estate/design-system/studio"');
    expect(html).toContain('aria-current="page"');
  });
});
