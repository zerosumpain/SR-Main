import { beforeEach, describe, expect, it, vi } from 'vitest';

const isShowcase = vi.fn();
const loadOverview = vi.fn();
vi.mock('$lib/server/showcase', () => ({ isShowcase }));
vi.mock('./overview.server', () => ({ loadOverview }));

const { load } = await import('./+page.server');
const run = () => load({} as Parameters<typeof load>[0]);

describe('/admin', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reads nothing of the owner’s for a showcase visitor', async () => {
    isShowcase.mockResolvedValue(true);
    expect(await run()).toEqual({ overview: null });
    expect(loadOverview).not.toHaveBeenCalled();
  });

  it('gives the owner the overview', async () => {
    isShowcase.mockResolvedValue(false);
    loadOverview.mockResolvedValue({ needs: { rows: [], checked: [] } });
    expect(await run()).toEqual({ overview: { needs: { rows: [], checked: [] } } });
  });
});
