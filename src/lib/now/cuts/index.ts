/**
 * Every cut on the page, by the id of the poster that is left. A poster that is
 * missing (the valley, when its box is not answering) breaks nothing; if a cut
 * needs to know which one comes next, list it as 'me>how' and it goes before
 * plain 'me'. This list is the one place to change.
 */
import type { Cut } from './cut';
import { agents } from './agents';
import { ask } from './ask';
import { calls } from './calls';
import { cloth } from './cloth';
import { cover } from './cover';
import { crowd } from './crowd';
import { days } from './days';
import { lines } from './lines';
import { me } from './me';
import { meHow } from './me-how';
import { models } from './models';
import { dash, iris, melt } from './plain';
import { news } from './news';
import { read } from './read';
import { released } from './released';
import { talk } from './talk';
import { valley } from './valley';
import { walk } from './walk';
import { window } from './window';

export const CUTS: Record<string, Cut> = {
  top: cover,
  crowd,
  days,
  read,
  news,
  talk,
  calls,
  models,
  cloth,
  ask,
  agents,
  lines,
  released,
  window,
  walk,
  me,
  'me>how': meHow,
  valley,
};
/** For a poster that is not in the list. */
export const PLAIN: Cut = iris([0.5, 0.5]);

/** What a poster is, as far as choosing a cut goes. */
export interface End {
  id: string;
  /** Its colour, or colours. */
  ground: string;
  /** Its source isn't answering, so there is nothing on it to cut with. */
  quiet?: boolean;
}
export function cutFor(here: End, next: End): Cut {
  const same = here.ground === next.ground;
  if (here.quiet) return same ? melt : dash;
  return CUTS[`${here.id}>${next.id}`] ?? CUTS[here.id] ?? (same ? melt : PLAIN);
}
