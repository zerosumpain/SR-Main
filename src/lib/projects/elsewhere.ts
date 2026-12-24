// Projects with a card and a /projects address, whose app runs on a host of its
// own rather than behind this site's gateway. The address here sends the reader
// on (src/routes/projects/[slug]/[...path]), after the visibility check, so the
// card's toggle, share links and usage tally all work as they do for any other.
//
// This decides who the address opens for, not who the app lets in: each app
// below keeps its own sign-in.
const PROJECTS_ELSEWHERE: Readonly<Record<string, string>> = {
  // The red team became a part of Policy Lab in October 2026.
  'policy-red-team': 'https://policy-lab.strangeramblings.com/refinement',
};

/** Where a project's address leads, when its app has a host of its own. */
export function projectElsewhere(slug: string): string | null {
  return Object.hasOwn(PROJECTS_ELSEWHERE, slug) ? PROJECTS_ELSEWHERE[slug] : null;
}
