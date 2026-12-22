import { loadView } from '$lib/components/landing/page-view.svelte';
import type { PageLoad } from './$types';

// The chosen view arrives with the page, hero and showcase both, so the server
// renders them and the client hydrates them with nothing to wait for; the
// other two views load only when the visitor reaches for the switch. Three
// views in one bundle would put the home route past its client budget for
// pictures nobody asked to see.
export const load: PageLoad = async ({ data }) => {
  // The owner's desk is a chunk of its own, asked for only when the server sent one.
  const [{ hero, showcase }, Desk] = await Promise.all([
    loadView(data.heroView.view),
    data.desk ? import('$lib/components/desk/Desk.svelte').then((m) => m.default, () => null) : null,
  ]);
  return { ...data, heroComponent: hero, showcaseComponent: showcase, deskComponent: Desk };
};
