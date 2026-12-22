import { fail, type RequestEvent } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { designReport as report } from '$lib/design/report';
import { LAYOUTS, LAYOUT_NAMES } from '$lib/layout/layouts';
import { GRID_TOKENS } from '$lib/design/controls';
import { GRID_TOKEN_NAMES, TRY_COOKIE, isRoute } from '$lib/design/model';
import { diffStudio } from '$lib/design/diff';
import { faintParts, sayFaint } from '$lib/design/legible';
import { LAYOUT_LABELS } from '$lib/design/studio-permanent';
import { deleteVersion, findVersion, loadScores, loadStudioWithHistory, publishVersion, renameVersion, saveScores, saveStudio, saveVersion, stampOf, type Published } from '$lib/design/studio.server';
import { isOwnerRequest } from '$lib/server/owner';
import { issueFrameTicket } from '$lib/server/frame-ticket';
import { env } from '$env/dynamic/private';
import { ROOMS, SECTIONS } from '$lib/nav/site-nav';
import { WHY, buildPicker, pageGroup, pageNames, requestedPage, type OwnedPaths } from '$lib/design/studio-pages';
import { samplePaths } from '$lib/design/studio-pages.server';
import ownership from '../../../../../../docs/module-ownership.json';

/** Which app serves which paths in production: the preview cannot show another app's page. */
const MODULES = (ownership as { modules: OwnedPaths[] }).modules;

/** How wide each column is drawn in a layout's thumbnail. */
function trackWeight(t: string): number {
  if (t.includes('--layout-rail')) return 1.2;
  if (t.includes('--layout-aside')) return 1.5;
  const fr = t.match(/([\d.]+)fr/);
  return fr ? Number(fr[1]) * 3.2 : 3.2;
}

// The design studio: change how one page, or every page, looks, with the real
// pages in a live preview. What it publishes is applied by the root layout
// (studioCss) and <Layout>.
export const load: PageServerLoad = async (event) => {
  const { url, cookies } = event;
  const [{ current, history, versions }, scores, samples] = await Promise.all([loadStudioWithHistory(), loadScores(), samplePaths(event)]);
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
  const { entries, left } = buildPicker(routes, samples, MODULES);
  return {
    settings: current,
    history,
    /** Designs saved under a name, and the one being tried on the real site. */
    versions,
    trying: versions.find((v) => v.id === cookies.get(TRY_COOKIE))?.id ?? null,
    /** The version a "try" bar's link asked to open. */
    opened: versions.find((v) => v.id === url.searchParams.get('version'))?.id ?? null,
    /** How much of each page followed the studio when it was last measured. */
    scores,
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
      typed: p.offSystem,
    })),
  };
};

/** A studio frame ticket, for the owner only; null if this is not the owner or no key is set. */
async function frameTicketFor(event: Parameters<typeof isOwnerRequest>[0]): Promise<string | null> {
  if (!env.AUTH_SECRET || !(await isOwnerRequest(event).catch(() => false))) return null;
  return issueFrameTicket(env.AUTH_SECRET);
}

const ownerOnly = () => fail(403, { error: 'Owner only.' });
type Form = { get: (name: string) => string; json: (name: string) => unknown };
/** An owner-only action: anyone else is refused before the form is read. */
function owned<T>(fn: (form: Form, event: RequestEvent) => Promise<T>) {
  return async (event: RequestEvent) => {
    if (!(await isOwnerRequest(event).catch(() => false))) return ownerOnly();
    const data = await event.request.formData();
    const get = (name: string) => String(data.get(name) ?? '');
    try {
      return await fn({ get, json: (name) => JSON.parse(get(name) || '{}') }, event);
    } catch (e) {
      if (e instanceof SyntaxError) return fail(400, { error: 'The settings did not parse.' });
      console.error('[design studio] could not save:', e);
      return fail(500, { error: 'The database did not take it. Nothing was changed: try again.' });
    }
  };
}
const orFail = (r: Awaited<ReturnType<typeof saveVersion>>) => ('error' in r ? fail(400, { error: r.error }) : r);

/** `secure` by the address asked for: over plain http (a preview) a browser drops a Secure cookie, and the one that clears it too. */
const cookieFor = (url: URL) => ({ path: '/', httpOnly: true, sameSite: 'lax' as const, secure: url.protocol === 'https:' });
const stopTrying = ({ cookies, url }: RequestEvent) => cookies.delete(TRY_COOKIE, cookieFor(url));

/**
 * The answer to a publish. Once the site has taken it nobody is trying a
 * version any more, or the owner's own pages would go on wearing it.
 */
function answer(r: Published, event: RequestEvent) {
  if ('error' in r) return fail(400, { error: r.error });
  if ('moved' in r)
    return fail(409, {
      error: 'Another tab or device has published since you started, so nothing was published. The list now shows everything that would change.',
      onSite: { settings: r.saved, history: r.history },
    });
  stopTrying(event);
  return { saved: r.saved, history: r.history };
}

export const actions: Actions = {
  // A fresh frame ticket: the studio asks before the one it has runs out.
  frameTicket: async (event) => {
    const ticket = await frameTicketFor(event);
    return ticket ? { ticket } : ownerOnly();
  },
  // `base`: when the design the draft was made over was published.
  save: owned(async (form, event) => answer(await saveStudio(form.json('settings'), form.get('base')), event)),
  // What is on the site at this moment, for a studio that has been open a while.
  onSite: owned(async (_form, { cookies }) => {
    const { current, history, versions } = await loadStudioWithHistory(true);
    return { settings: current, history, versions, trying: versions.find((v) => v.id === cookies.get(TRY_COOKIE))?.id ?? null };
  }),
  saveVersion: owned(async (form) => orFail(await saveVersion({ id: form.get('id') || undefined, name: form.get('name'), settings: form.json('settings') }))),
  renameVersion: owned(async (form) => orFail(await renameVersion(form.get('id'), form.get('name')))),
  deleteVersion: owned(async (form) => orFail(await deleteVersion(form.get('id')))),
  // Try a version on the real site: a cookie the root layout reads for the
  // owner alone, so nobody else sees it even with the cookie.
  try: owned(async (form, { cookies, url }) => {
    const version = await findVersion(form.get('id'));
    if (!version) return fail(404, { error: 'That version is no longer there.' });
    cookies.set(TRY_COOKIE, version.id, { ...cookieFor(url), maxAge: 60 * 60 * 24 * 7 });
    return { trying: version.id };
  }),
  stopTrying: owned(async (_form, event) => {
    stopTrying(event);
    return { trying: null };
  }),
  // Before the bar on the site publishes a version: what that would do.
  weigh: owned(async (form) => {
    const { current, versions } = await loadStudioWithHistory(true);
    const version = versions.find((v) => v.id === form.get('id'));
    if (!version) return fail(404, { error: 'That version is no longer there.' });
    const names = { scope: (sc: { route: string }) => sc.route, page: (r: string) => r, layout: (l: string) => l };
    const faint = faintParts(version.settings);
    return {
      base: stampOf(current),
      changes: diffStudio(current, version.settings, names).length,
      faint: faint.map((f) => `${f.scope ? `${f.scope.route}: ` : ''}${sayFaint(f)}`),
      gone: faint.some((f) => f.gone),
    };
  }),
  publishVersion: owned(async (form, event) => answer(await publishVersion(form.get('id'), form.get('base')), event)),
  scores: owned(async (form) => {
    await saveScores(form.json('scores'));
    return { ok: true };
  }),
};
