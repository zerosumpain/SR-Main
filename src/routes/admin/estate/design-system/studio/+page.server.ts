import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { designReport as report } from '$lib/design/report';
import { LAYOUTS, LAYOUT_NAMES } from '$lib/layout/layouts';
import { GRID_TOKENS, GRID_TOKEN_NAMES } from '$lib/design/studio';
import { loadStudioWithHistory, saveStudio } from '$lib/design/studio.server';
import { isOwnerRequest } from '$lib/server/owner';

// The design studio: change the grid tokens, page layouts and accents
// sitewide, with a live preview and the pages each change reaches. What it
// saves is applied by the root layout (studioCss) and <Layout>.
export const load: PageServerLoad = async () => {
  const { current, history } = await loadStudioWithHistory();
  const layouts = LAYOUT_NAMES.map((name) => {
    const def = LAYOUTS[name];
    const text = `${def.columns.join(' ')} ${Object.keys(def.tokens ?? {}).join(' ')}`;
    const reads = GRID_TOKEN_NAMES.filter(
      (t) =>
        t === '--layout-gap' ||
        text.includes(t) ||
        (t === '--layout-panel-min' && name === 'dashboard') ||
        (t === '--layout-side-head' && def.sections === 'side'),
    );
    return { name, intent: def.intent, columns: def.columns, tokens: def.tokens ?? {}, sections: def.sections, stackBelow: def.stackBelow, reads };
  });
  return {
    settings: current,
    history: history.map((h) => ({ savedAt: h.savedAt, settings: h.settings })),
    tokens: GRID_TOKENS.map((t) => ({ ...t, kinds: [...t.kinds] })),
    layouts,
    pages: report.pages.map((p) => ({
      route: p.route,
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
