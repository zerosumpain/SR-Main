import type { LayoutServerLoad } from './$types';
import { getDeployVersion } from '$lib/server/deploy-version';
import { viewerOf } from '$lib/server/viewer';
import { reachablePages } from '$lib/access/catalogue';
import { JKAI_THEME_COOKIE, themeFromCookie } from '$lib/jkai/jkai-theme.svelte';

/** This runs on every /jkai navigation, so it reads nothing: what is left of
 *  everything (`Quotas`) is asked for by the bar itself. */
export const load: LayoutServerLoad = async (event) => {
  // Auth is handled centrally by hooks.server.ts. A member reaches /jkai only
  // for the surfaces their permissions open (intel, notes, recall — the access
  // catalogue), and this load runs under them. Their "home" in the hub is the
  // first of those they hold.
  // Night unless the reader chose paper. The cookie is Core's (`path=/jkai`,
  // same origin), so the choice made on /jkai follows him to every Main room
  // under it, rendered on the server so nothing flips after hydration.
  // jkai's own choice first; failing that, the site's (`sr_theme`), so a reader
  // who chose paper elsewhere does not land on night here.
  const jkaiTheme = themeFromCookie(event.cookies.get(JKAI_THEME_COOKIE) ?? event.cookies.get('sr_theme'));
  const viewer = await viewerOf(event).catch(() => null);
  if (viewer?.kind === 'member') {
    // `/jkai` itself counts: with chat open to them, the hub's own page is theirs.
    const reach = reachablePages(viewer.grants);
    const jkai = reach.filter((p) => p === '/jkai' || p.startsWith('/jkai/'));
    const memberHome = jkai.includes('/jkai/intel')
      ? '/jkai/intel'
      : jkai.includes('/jkai')
        ? '/jkai'
        : (jkai[0] ?? '/');
    return { deploy: getDeployVersion(), jkaiTheme, member: true as const, memberHome, memberReach: reach };
  }

  return {
    deploy: getDeployVersion(),
    jkaiTheme,
    member: false as const,
    memberHome: undefined as string | undefined,
    memberReach: [] as string[],
  };
};
