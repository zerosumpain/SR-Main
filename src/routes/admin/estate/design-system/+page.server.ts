import type { PageServerLoad } from './$types';
import { designReport as report } from '$lib/design/report';
import { LAYOUTS, LAYOUT_NAMES } from '$lib/layout/layouts';
import { MIGRATION_BATCHES, routeInBatch } from '$lib/design/migration-batches';

// The design system's migration board: how far the site is off the system,
// where, and what to do next. The numbers come from the committed report that
// `node scripts/check-design-system.mjs --update` writes (the same run that
// lowers the ratchet), so the page shows the state of the deployed build.
export const load: PageServerLoad = () => {
  const pages = report.pages;
  const onLayout = pages.filter((p) => p.onLayout);
  const assigned = pages.filter((p) => p.layout);
  // A batch's progress: pages that meet its bar, and declarations left in
  // its categories (a file counts once, in the first batch that names it).
  const claimed = new Set<string>();
  const batches = MIGRATION_BATCHES.map((b) => {
    const mine = pages.filter((p) => routeInBatch(p.route, b));
    const done = mine.filter((p) => (!b.needsLayout || p.onLayout) && (!b.needsChoice || p.layout));
    let left = 0;
    let filesLeft = 0;
    const next: string[] = [];
    if (b.files && b.categories) {
      for (const f of report.files) {
        if (!b.files.some((pre) => f.file.startsWith(pre))) continue;
        const key = `${f.file}:${b.categories.join(',')}`;
        if (claimed.has(key)) continue;
        claimed.add(key);
        const n = b.categories.reduce((a, c) => a + (f[c] ?? 0), 0);
        if (!n) continue;
        left += n;
        filesLeft += 1;
        if (next.length < 5) next.push(`${f.file.replace(/^src\//, '')} (${n})`);
      }
    }
    const todo = mine.filter((p) => !done.includes(p)).map((p) => p.route);
    return {
      id: b.id,
      title: b.title,
      how: b.how,
      pages: mine.length,
      pagesDone: done.length,
      left,
      filesLeft,
      next: b.files ? next : todo.slice(0, 6),
      more: b.files ? Math.max(0, filesLeft - next.length) : Math.max(0, todo.length - 6),
      complete: mine.length ? done.length === mine.length : b.files ? left === 0 : false,
    };
  });

  return {
    batches,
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
