import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/db', () => ({ db: {} }));

import { routeExists } from './development-brief';
import { deployedRoutes } from './development-brief.server';

describe('the route list the brief check reads', () => {
  it('comes from the build, redirects and layout-reset pages included', async () => {
    const routes = (await deployedRoutes())!;
    for (const path of ['/', '/releases', '/api/site-queue', '/deepdive', '/jkai/run']) {
      expect(routeExists(path, routes), path).toBe(true);
    }
    expect(routeExists('/sausages', routes)).toBe(false);
  });
});
