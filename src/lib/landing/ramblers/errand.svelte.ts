// jkai's head lives in the bubble in the corner ($lib/jkai-head/client). On the
// front page he is out of it, on the rail or on the floor by the doors, and
// when he has something to say he runs back and puts his head through. There is
// one of him: while `out` is set, neither of those two is drawn.

/** Where his feet are in the window, and how many pixels there are to his unit. */
export interface Post {
  x: number;
  y: number;
  P: number;
}

export const errand = $state({ out: false });

/** Whoever has him on the page just now says where he is; null when he is not to be seen. */
export const posts: { rail: (() => Post | null) | null; doors: (() => Post | null) | null } = { rail: null, doors: null };

export function whereIsHe(): Post | null {
  const at = posts.rail?.() ?? posts.doors?.() ?? null;
  return at && at.y > 0 && at.y < innerHeight + 40 && at.x > 0 && at.x < innerWidth ? at : null;
}

export interface Leg {
  mode: 'jump' | 'run';
  from: Post;
  to: Post;
  secs: number;
}

/**
 * From wherever he is to behind the bubble, or the other way about: a leap down
 * to the bottom of the window, and a run along it. PURE.
 */
export function route(from: Post | null, bubble: { x: number; floor: number }, P: number): Leg[] {
  const end: Post = { x: bubble.x, y: bubble.floor, P };
  if (!from) return [{ mode: 'run', from: { ...end, x: -30 * P }, to: end, secs: Math.min(1.3, Math.max(0.5, bubble.x / 900)) }];
  const way = Math.sign(bubble.x - from.x) || 1;
  const down: Post = { x: from.x + way * Math.min(70, Math.abs(bubble.x - from.x)), y: bubble.floor, P };
  const far = Math.abs(bubble.x - down.x);
  return [
    { mode: 'jump', from, to: down, secs: Math.min(0.7, 0.3 + (bubble.floor - from.y) / 1600) },
    ...(far > 1 ? [{ mode: 'run' as const, from: down, to: end, secs: Math.min(1.3, Math.max(0.15, far / 900)) }] : []),
  ];
}
export const back = (legs: Leg[]): Leg[] => legs.map((l) => ({ ...l, from: l.to, to: l.from })).reverse();
