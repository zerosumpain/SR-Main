/**
 * The open web, through the search balancer (Brave, then Tavily). The one
 * source that can cost money: `search()` asks the run's allowance first and
 * throws `AllowanceSpent`, which is let through for the step to handle.
 */
import { search } from '$lib/deepdive/web-search';
import type { SourceAdapter } from './adapter';
import { clamp, plain, tidy } from './text';

export const web: SourceAdapter = {
  id: 'web',
  label: 'Web search',
  paid: true,
  // The balancer paces its own providers.
  minGapMs: 0,
  async search(q, o) {
    const days = o.since ? Math.max(1, Math.ceil((Date.now() - o.since.getTime()) / 86_400_000)) : undefined;
    const res = await search(q, { purpose: 'research.step', maxResults: clamp(o.limit), signal: o.signal, ...(days ? { days } : {}) });
    // No summary: Brave's terms do not allow its passages to be kept.
    return tidy(res.results.map((r) => ({ url: r.url, title: plain(r.title, 300) ?? r.url })), { limit: o.limit });
  },
};
