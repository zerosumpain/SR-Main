import type { PageServerLoad } from './$types';
import { designReport as report } from '$lib/design/report';
import { LAYOUTS, LAYOUT_NAMES } from '$lib/layout/layouts';

// The design system's migration board: how far the site is off the system,
// where, and what to do next. The numbers come from the committed report that
// `node scripts/check-design-system.mjs --update` writes (the same run that
// lowers the ratchet), so the page shows the state of the deployed build.
export const load: PageServerLoad = () => {
  const pages = report.pages;
  const onLayout = pages.filter((p) => p.onLayout);
  const assigned = pages.filter((p) => p.layout);
  return {
    generatedAt: report.generatedAt,
    total: report.total,
    byCategory: report.byCategory,
    byArea: Object.entries(report.byArea)
      .map(([area, t]) => ({ area, ...t }))
      .sort((a, b) => b.total - a.total),
    files: report.files,
    pages,
    counts: { pages: pages.length, onLayout: onLayout.length, assigned: assigned.length },
    layouts: LAYOUT_NAMES.map((name) => ({
      name,
      intent: LAYOUTS[name].intent,
      pages: assigned.filter((p) => p.layout?.layout === name).map((p) => p.route),
    })),
  };
};
