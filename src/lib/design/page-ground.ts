import { page } from '$app/state';
import type { Ground } from '$lib/now/palette';
import { openerGround } from './grounds';
import { keepsOriginal, type StudioSettings } from './model';

/**
 * The colour this page opens in: the design studio's choice for it, else its
 * section's ($lib/design/grounds). For an opener, and for anything else that
 * should be in the page's colour. Outside a request it is null, plain ink
 * (see $lib/nav/page-path).
 */
export function pageGround(asked?: Ground | null): Ground | null {
  try {
    const path = page.url?.pathname ?? '';
    const design = keepsOriginal(path) ? null : (page.data?.designStudio as StudioSettings | undefined);
    return openerGround(asked, path, design, (page.route as { id: string | null } | undefined)?.id ?? path);
  } catch {
    return openerGround(asked, '');
  }
}
