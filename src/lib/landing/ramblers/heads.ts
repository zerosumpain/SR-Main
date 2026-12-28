// The rambler's expressions. His head is jkai's, the one that floats in the
// corner of every page ($lib/jkai-head/face): this says which of its mouths,
// eyes and brows he wears for each thing he feels. Pure.

/** Every expression he has. */
export type Face =
  | 'neutral'
  | 'blink'
  | 'happy'
  | 'calm'
  | 'think'
  | 'yawn'
  | 'tired'
  | 'stressed'
  | 'mad'
  | 'surprised'
  | 'confused'
  | 'cold'
  | 'hot'
  | 'asleep'
  | 'strain';

export interface Look {
  eyes: 'open' | 'shut' | 'glad';
  mouth: 'flat' | 'smile' | 'ask' | 'frown' | 'hmm' | 'grin';
  /** Each brow: how far down it has moved, and its tilt in degrees. */
  brows: [left: [number, number], right: [number, number]];
}

const FLAT: Look['brows'] = [[0, 0], [0, 0]];
const UP: Look['brows'] = [[-3, 0], [-3, 0]];
const WORRIED: Look['brows'] = [[-0.5, -14], [-0.5, 14]];
const ANGRY: Look['brows'] = [[2, 14], [2, -14]];
const QUIZZICAL: Look['brows'] = [[1, 5], [-4, 4]];

export const LOOKS: Record<Face, Look> = {
  neutral: { eyes: 'open', mouth: 'flat', brows: FLAT },
  blink: { eyes: 'shut', mouth: 'flat', brows: FLAT },
  happy: { eyes: 'glad', mouth: 'smile', brows: UP },
  calm: { eyes: 'shut', mouth: 'smile', brows: FLAT },
  think: { eyes: 'open', mouth: 'hmm', brows: QUIZZICAL },
  yawn: { eyes: 'shut', mouth: 'ask', brows: UP },
  tired: { eyes: 'shut', mouth: 'flat', brows: WORRIED },
  stressed: { eyes: 'open', mouth: 'frown', brows: WORRIED },
  mad: { eyes: 'open', mouth: 'frown', brows: ANGRY },
  surprised: { eyes: 'open', mouth: 'ask', brows: UP },
  confused: { eyes: 'open', mouth: 'hmm', brows: QUIZZICAL },
  cold: { eyes: 'open', mouth: 'grin', brows: WORRIED },
  hot: { eyes: 'open', mouth: 'ask', brows: WORRIED },
  asleep: { eyes: 'shut', mouth: 'flat', brows: FLAT },
  strain: { eyes: 'shut', mouth: 'grin', brows: ANGRY },
};
