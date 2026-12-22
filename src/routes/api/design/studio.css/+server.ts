import { publicSheet } from '$lib/design/public.server';
import { loadStudio } from '$lib/design/studio.server';
import type { RequestHandler } from './$types';

/**
 * The owner's design for one page, as CSS: `?path=/jkai/chat`. The split-out
 * apps link it so a colour or a corner set in the studio reaches them too.
 *
 * Public, like the pages it styles, and CSS only: never the settings or the
 * names of the pages that have their own. Any trouble answers an empty sheet,
 * so an app never waits on, or breaks with, this one.
 */
export const GET: RequestHandler = async ({ url }) => {
  let css = '';
  try {
    css = publicSheet(await loadStudio(), url.searchParams.get('path'));
  } catch {
    // Stock design.
  }
  return new Response(css, {
    headers: { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'public, max-age=60', 'X-Content-Type-Options': 'nosniff' },
  });
};
