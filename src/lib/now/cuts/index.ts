/**
 * Every cut on the front page, by the id of the poster that is left. A poster that is
 * missing (the valley, when its box is not answering) breaks nothing; if a cut
 * needs to know which one comes next, list it as 'me>how' and it goes before
 * plain 'me'. This list is the one place to change.
 */
import type { Cuts } from './choose';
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
import { news } from './news';
import { read } from './read';
import { released } from './released';
import { talk } from './talk';
import { valley } from './valley';
import { walk } from './walk';
import { window } from './window';

export const CUTS: Cuts = {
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
