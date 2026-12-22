// Which of the four ways /projects is drawn: as posters, as a sentence, as a
// place or as notes.
//
// It is one setting for everyone, set by the owner at /admin/content/hero (John,
// 2026-12-22). It used to be each visitor's own, from a "read it as" switch on
// the page; the posters are the site's look now, and the other three are kept.
//
// Pure: no DOM, no database, no clock. The server's load, the setting and the
// panel share it, and view-choice.test.ts pins the rules.

export const PROJECTS_VIEWS = ['posters', 'sentence', 'place', 'notes'] as const;
export type ProjectsView = (typeof PROJECTS_VIEWS)[number];

/** What /projects is until the owner sets something else. */
export const DEFAULT_PROJECTS_VIEW: ProjectsView = 'posters';

/** The cookie the old switch left with a visitor. Nothing reads it; the page deletes it on sight. */
export const OLD_VIEW_COOKIE = 'sr_projects_view';

/** A saved, posted or ?view= value as a view, or null for anything else. */
export function parseProjectsView(raw: unknown): ProjectsView | null {
  return PROJECTS_VIEWS.find((v) => v === raw) ?? null;
}

/**
 * The view to draw: the saved one, or for the owner alone the one a ?view= link
 * asks for, so he can look at another without changing what everyone sees.
 */
export function chooseProjectsView(input: { saved: ProjectsView; query?: string | null; owner: boolean }): ProjectsView {
  return (input.owner ? parseProjectsView(input.query) : null) ?? input.saved;
}
