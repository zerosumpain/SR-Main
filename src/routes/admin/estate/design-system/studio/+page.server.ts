import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { designReport as report } from '$lib/design/report';
import { LAYOUTS, LAYOUT_NAMES } from '$lib/layout/layouts';
import { GRID_TOKENS, GRID_TOKEN_NAMES, isRoute } from '$lib/design/studio';
import { LAYOUT_LABELS } from '$lib/design/studio-permanent';
import { loadStudioWithHistory, saveStudio } from '$lib/design/studio.server';
import { isOwnerRequest } from '$lib/server/owner';
import { issueFrameTicket } from '$lib/server/frame-ticket';
import { env } from '$env/dynamic/private';
import { ROOMS, SECTIONS } from '$lib/nav/site-nav';
import { WHY, buildPicker, pageGroup, pageNames, requestedPage, type OwnedPaths } from '$lib/design/studio-pages';
import { samplePaths } from '$lib/design/studio-pages.server';
import ownership from '../../../../../../docs/module-ownership.json';

/** Which app serves which paths in production; a page another app serves never gets these settings. */
const MODULES = (ownership as { modules: OwnedPaths[] }).modules;

/** How wide each column is drawn in a layout's thumbnail. */
function trackWeight(t: string): number {
  if (t.includes('--layout-rail')) return 1.2;
  if (t.includes('--layout-aside')) return 1.5;
  const fr = t.match(/([\d.]+)fr/);
  return fr ? Number(fr[1]) * 3.2 : 3.2;
}

// The design studio: change the grid tokens, page layouts and accents
// sitewide, with a live preview and the pages each change reaches. What it
// saves is applied by the root layout (studioCss) and <Layout>.
export const load: PageServerLoad = async (event) => {
  const { url } = event;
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
  const routes = report.pages.map((p) => p.route);
  const names = pageNames(routes);
  const { entries, left } = buildPicker(routes, await samplePaths(event), MODULES);
  return {
    settings: current,
    history: history.map((h) => ({ savedAt: h.savedAt, settings: h.settings })),
    layouts,
    // The parts of the site a change can be given to, by their nav names.
    sections: [
      ...SECTIONS.filter((x) => x.rootHref.startsWith('/')).map((x) => ({ label: x.label, route: x.rootHref })),
      ...ROOMS.flatMap((r) => r.items.filter((i) => !i.external && i.href.startsWith('/')).map((i) => ({ label: i.label, route: i.href }))),
    ].filter((a, i, all) => a.route !== '/' && isRoute(a.route) && all.findIndex((b) => b.route === a.route) === i),
    // The page the navbar's design cog was pressed on (`?page=/the/path`),
    // previewed first: its route and address, or why it cannot be.
    requested: requestedPage(url.searchParams.get('page'), routes, MODULES, names),
    // Lets the preview show admin pages (hooks.server.ts opens one to a
    // same-origin frame for the owner with it). Minted for the owner only.
    frameTicket: await frameTicketFor(event),
    // The preview's list: every page it can show (a dynamic one with a real
    // item), and the ones it cannot, with why.
    picker: entries,
    notListed: left.map((l) => ({ ...l, why: WHY[l.why] })),
    pages: report.pages.map((p) => ({
      route: p.route,
      name: names[p.route],
      group: pageGroup(p.route),
      onLayout: p.onLayout,
      layout: p.layout?.layout ?? null,
      sections: p.layout?.sections ?? null,
      grids: p.grids ?? {},
    })),
    reportAt: report.generatedAt,
  };
};

/** A studio frame ticket, for the owner only; null if this is not the owner or no key is set. */
async function frameTicketFor(event: Parameters<typeof isOwnerRequest>[0]): Promise<string | null> {
  if (!env.AUTH_SECRET || !(await isOwnerRequest(event).catch(() => false))) return null;
  return issueFrameTicket(env.AUTH_SECRET);
}

export const actions: Actions = {
  // A fresh frame ticket: the studio asks before the one it has runs out.
  frameTicket: async (event) => {
    const ticket = await frameTicketFor(event);
    return ticket ? { ticket } : fail(403, { error: 'Owner only.' });
  },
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
