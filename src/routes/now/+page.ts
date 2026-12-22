import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

/**
 * The wall of posters is the front page now (2026-12-22), and old links land there.
 * Not a server load: a browser keeps the #poster of an address through a redirect,
 * but a link followed inside the site would lose it, and only a load that runs in
 * the browser can carry it over. SvelteKit refuses `url.hash` in a load, because
 * the server never has one, so it is read from the address itself.
 */
export const load: PageLoad = ({ url }) => {
  const { search, hash } = new URL(url.href);
  redirect(308, `/${search}${hash}`);
};
