import { loadProjectsView } from '$lib/components/projects/load-view';
import type { PageLoad } from './$types';

// The view arrives with the page, so the server renders it and the client
// hydrates it with nothing to wait for.
export const load: PageLoad = async ({ data }) => {
  return { ...data, viewComponent: await loadProjectsView(data.view) };
};
