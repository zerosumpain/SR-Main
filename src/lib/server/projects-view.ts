// How /projects is drawn, kept in app_settings under one key: read by that page's
// load and set from /admin/content/hero. No row means the default, as with the
// tagline (./landing-tagline).
import { deleteSetting, getSetting, setSetting } from '$lib/server/models/settings';
import { DEFAULT_PROJECTS_VIEW, parseProjectsView, type ProjectsView } from '$lib/projects/view-choice';

export const PROJECTS_VIEW_KEY = 'projects.view';

/** The view set for everyone. Never throws: a setting that cannot be read is the default. */
export async function getProjectsView(): Promise<ProjectsView> {
  const stored = await getSetting<{ view?: unknown }>(PROJECTS_VIEW_KEY).catch(() => null);
  return parseProjectsView(stored?.view) ?? DEFAULT_PROJECTS_VIEW;
}

export async function saveProjectsView(view: ProjectsView): Promise<void> {
  if (view === DEFAULT_PROJECTS_VIEW) await deleteSetting(PROJECTS_VIEW_KEY);
  else await setSetting(PROJECTS_VIEW_KEY, { view });
}
