// Where the thirty-one spaces of a Daft Derby track are on the TV: three
// straights with two bends, start at the bottom left, finish at the top right.
// In the board's own units (1500 × 900).
import { FINISH } from '$lib/games/daft-derby-race';

export const W = 1500;
export const H = 900;
const LEFT = 205;
const RIGHT = 1290;
const ROWS = [775, 500, 225];
const BEND = 275 / 2;

const straight = RIGHT - LEFT;
const arc = Math.PI * BEND;
const LENGTH = straight * 3 + arc * 2;

function along(d: number): { x: number; y: number } {
  if (d <= straight) return { x: LEFT + d, y: ROWS[0] };
  d -= straight;
  if (d <= arc) {
    const a = d / BEND;
    return { x: RIGHT + Math.sin(a) * BEND * 0.72, y: ROWS[0] - BEND + Math.cos(a) * BEND };
  }
  d -= arc;
  if (d <= straight) return { x: RIGHT - d, y: ROWS[1] };
  d -= straight;
  if (d <= arc) {
    const a = d / BEND;
    return { x: LEFT - Math.sin(a) * BEND * 0.72, y: ROWS[1] - BEND + Math.cos(a) * BEND };
  }
  d -= arc;
  return { x: LEFT + Math.min(d, straight), y: ROWS[2] };
}

export const SPOTS = Array.from({ length: FINISH + 1 }, (_, i) => along((LENGTH * i) / FINISH));
export const ROAD = Array.from({ length: 181 }, (_, i) => along((LENGTH * i) / 180))
  .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
  .join('');

/** How `n` racers share a space: where each stands, and how big they all are. */
export function huddle(i: number, n: number): { dx: number; dy: number; scale: number } {
  if (n <= 1) return { dx: 0, dy: 0, scale: 1 };
  if (n === 2) return { dx: i ? 42 : -42, dy: i ? 8 : -8, scale: 0.84 };
  const cols = Math.ceil(n / 2);
  const row = i < cols ? 0 : 1;
  const inRow = row ? n - cols : cols;
  const col = row ? i - cols : i;
  const gap = n > 4 ? 66 : 74;
  return { dx: (col - (inRow - 1) / 2) * gap + (row ? 8 : 0), dy: row ? 30 : -46, scale: n > 4 ? 0.62 : 0.68 };
}

/** One colour each round the table, bright on the dark board. */
export const COLOURS = ['#f2c14e', '#6fb7e9', '#f08a7a', '#8fce7f', '#c79be8', '#f3a25b', '#6fd0c0', '#f2a8c8'];
