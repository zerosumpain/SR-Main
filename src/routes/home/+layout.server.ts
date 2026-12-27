import type { LayoutServerLoad } from './$types';
import { isOwnerRequest } from '$lib/server/owner';
import { checksOn, screenOf } from '$lib/home/presence/checked';

// What jkai made of the page being opened, for the strip under its title
// (`HomeCheck.svelte`). The OWNER's: a check quotes what he has told jkai, and
// names everyone. Anyone else gets nothing here, and the pages as they come:
// what is held back is already gone from them.

export const load: LayoutServerLoad = async (event) => {
  event.depends('home:checks');
  const screen = screenOf(event.url.pathname);
  if (!screen || !(await isOwnerRequest(event).catch(() => false))) return { homeCheck: null };
  const { loadChecks } = await import('$lib/home/presence/checked.server');
  const checks = await loadChecks();
  if (!checks.at) return { homeCheck: null };
  const here = checksOn(checks, screen);
  return {
    homeCheck: {
      at: checks.at, screen, total: here.length, down: checks.down?.includes(screen) ?? false,
      // The ones that are fine are a number.
      items: here.filter((c) => c.verdict !== 'ok' || c.by === 'john').map(({ id, text, verdict, why, because, by, held }) => ({ id, text, verdict, why, because, by, held })),
    },
  };
};
