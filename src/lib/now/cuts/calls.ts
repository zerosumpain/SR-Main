/**
 * Calls to models. The number comes apart: every mark slides along its own
 * slant and falls in with others, nose to tail, to make cuts right across the
 * ink. From one corner to the other each cut opens on to the petrol, until
 * there is no ink left. The marks are moved by the painting itself
 * ($lib/now/marks).
 */
import { WORDS_GO } from '../marks';
import { middle, type Cut } from './cut';
import { holes } from './slashes';

export const calls: Cut = {
  top: 'next',
  length: 1.1,
  words: { out: [0, WORDS_GO] },
  look: (p, { from, view }) => ({ clip: p > 0.99 ? 'all' : holes(p, view), lift: { ...middle(from), k: 1 } }),
};
