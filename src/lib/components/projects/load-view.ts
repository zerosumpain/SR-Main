// The component behind each way of drawing /projects.
//
// The posters are the site's look, so they come with the page and their styles
// are linked in its head. Each other view is its own lazy chunk that nobody
// downloads unless it is the one set: +page.ts awaits it, so it renders and
// hydrates with nothing missing. Every component in those chunks is compiled
// with `<svelte:options css="injected" />`, so a visit inlines the styles of the
// view it shows and no other.

import type { Component } from 'svelte';
import type { ProjectsView } from '$lib/projects/view-choice';
import type { ProjectsViewProps } from '$lib/projects/views';
import PostersProjects from './posters/PostersProjects.svelte';

export type ProjectsViewComponent = Component<ProjectsViewProps>;

const LOADERS: Record<ProjectsView, () => Promise<{ default: ProjectsViewComponent }>> = {
  posters: () => Promise.resolve({ default: PostersProjects }),
  sentence: () => import('./sentence/SentenceProjects.svelte'),
  place: () => import('./place/PlaceProjects.svelte'),
  notes: () => import('./notes/NotesProjects.svelte'),
};

export async function loadProjectsView(view: ProjectsView): Promise<ProjectsViewComponent> {
  return (await LOADERS[view]()).default;
}
