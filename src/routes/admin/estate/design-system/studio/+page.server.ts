import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { designReport as report } from '$lib/design/report';
import { LAYOUTS, LAYOUT_NAMES } from '$lib/layout/layouts';
import { GRID_TOKENS, GRID_TOKEN_NAMES, isRoute } from '$lib/design/studio';
import { LAYOUT_LABELS } from '$lib/design/studio-permanent';
import { loadStudioWithHistory, saveStudio } from '$lib/design/studio.server';
import { isOwnerRequest } from '$lib/server/owner';
import { ROOMS, SECTIONS, SITE_ITEMS, activeSection, roomFor } from '$lib/nav/site-nav';

/** How wide each column is drawn in a layout's thumbnail. */
function trackWeight(t: string): number {
  if (t.includes('--layout-rail')) return 1.2;
  if (t.includes('--layout-aside')) return 1.5;
  const fr = t.match(/([\d.]+)fr/);
  return fr ? Number(fr[1]) * 3.2 : 3.2;
}

/** A page's name as the nav says it, else its last words. */
function nameFor(route: string): string {
  const all = [...SITE_ITEMS, ...SECTIONS.flatMap((s) => s.items)];
  const exact = all.find((i) => i.href === route);
  if (exact) return exact.label;
  const section = SECTIONS.find((s) => s.rootHref === route);
  if (section) return section.label;
  if (route === '/') return 'Home page';
  const words = route
    .split('/')
    .filter(Boolean)
    .filter((w) => !w.startsWith('['))
    .slice(-2)
    .map((w) => w.replace(/[-_]/g, ' '));
  const last = words.at(-1) ?? route;
  const owner = activeSection(route)?.label;
  const base = last.charAt(0).toUpperCase() + last.slice(1);
  const name = route.includes('[') ? `${base}: one item` : base;
  return owner && owner.toLowerCase() !== last.toLowerCase() ? `${owner} · ${name}` : name;
}

/** A same-site page path the preview may open, or null (never the studio itself, never another origin). */
function previewPath(raw: string | null): string | null {
  if (!raw || !isRoute(raw) || raw.startsWith('//')) return null;
  if (raw.startsWith('/admin/estate/design-system/studio')) return null;
  return raw;
}

// The design studio: change the grid tokens, page layouts and accents
// sitewide, with a live preview and the pages each change reaches. What it
// saves is applied by the root layout (studioCss) and <Layout>.
export const load: PageServerLoad = async ({ url }) => {
  const { current, history } = await loadStudioWithHistory();
  const layouts = LAYOUT_NAMES.map((name) => {
    const def = LAYOUTS[name];
    const text = `${def.columns.join(' ')} ${Object.keys(def.tokens ?? {}).join(' ')}`;
    const reads = GRID_TOKEN_NAMES.filter(
      (t) =>
        t === '--layout-gap' ||
        GRID_TOKENS.find((g) => g.name === t)?.allLayouts ||
        text.includes(t) ||
        (t === '--layout-panel-min' && name === 'dashboard') ||
        (t === '--layout-side-head' && def.sections === 'side'),
    );
    return {
      name,
      label: LAYOUT_LABELS[name] ?? name,
      intent: def.intent,
      columns: def.columns,
      weights: def.columns.map(trackWeight),
      rows: def.rows,
      flow: def.flow,
      tokens: def.tokens ?? {},
      sections: def.sections,
      stackBelow: def.stackBelow,
      reads,
    };
  });
  return {
    settings: current,
    history: history.map((h) => ({ savedAt: h.savedAt, settings: h.settings })),
    layouts,
    // The parts of the site a change can be given to, by their nav names.
    sections: [
      ...SECTIONS.filter((x) => x.rootHref.startsWith('/')).map((x) => ({ label: x.label, route: x.rootHref })),
      ...ROOMS.flatMap((r) => r.items.filter((i) => !i.external && i.href.startsWith('/')).map((i) => ({ label: i.label, route: i.href }))),
    ].filter((a, i, all) => a.route !== '/' && isRoute(a.route) && all.findIndex((b) => b.route === a.route) === i),
    // The page the navbar's design cog was pressed on, previewed first.
    initialPage: previewPath(url.searchParams.get('page')),
    pages: report.pages.map((p) => ({
      route: p.route,
      name: nameFor(p.route),
      group: p.route.startsWith('/admin') ? 'Admin' : (roomFor(p.route)?.label ?? 'Other'),
      onLayout: p.onLayout,
      layout: p.layout?.layout ?? null,
      sections: p.layout?.sections ?? null,
      grids: p.grids ?? {},
    })),
    reportAt: report.generatedAt,
  };
};

export const actions: Actions = {
  save: async ({ request, locals, getClientAddress }) => {
    if (!(await isOwnerRequest({ locals, getClientAddress }).catch(() => false))) return fail(403, { error: 'Owner only.' });
    const form = await request.formData();
    let next: unknown;
    try {
      next = JSON.parse(String(form.get('settings') ?? '{}'));
    } catch {
      return fail(400, { error: 'The settings did not parse.' });
    }
    const saved = await saveStudio(next);
    return { saved };
  },
};
