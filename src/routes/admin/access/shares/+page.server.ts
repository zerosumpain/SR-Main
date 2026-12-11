import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { isOwnerRequest } from '$lib/server/owner';
import { loadLedger } from '$lib/shares/ledger.server';
import { PROJECT_CARDS } from '../../../projects/cards';

const LIVE = 'https://strangeramblings.com';

// Owner-only, twice over. /admin/access/* is outside the admin showcase
// catalogue, so the hook already refuses everyone else; this page also
// returns working share URLs, so its load refuses anyone but the owner itself
// rather than trusting that one list. Never add it to the showcase.
export const load: PageServerLoad = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(404, 'Not found');
  event.setHeaders({ 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' });
  const origin = event.url.origin;
  // As the Share panel does: a project's own domain only knows links the live
  // site minted, so elsewhere its links point at this host's path.
  const projects = PROJECT_CARDS.map((c) => ({
    key: c.key,
    title: c.title,
    href: c.href,
    shareBase: c.shareBase && origin === LIVE ? c.shareBase : undefined,
  }));
  return { ledger: await loadLedger(origin, projects) };
};
