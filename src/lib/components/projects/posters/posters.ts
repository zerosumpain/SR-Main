// The projects wall, as plain rules: what a family is called and what its block
// looks like, which colour each project stands on, and how the blocks on the
// cover are stacked. No DOM, so posters.test.ts can pin them.
import type { Ground } from '$lib/now/palette';
import type { ProjectEntry, ProjectFamily } from '$lib/projects/views';

export interface Family {
  id: ProjectFamily;
  /** The poster's address: /projects#pj-study. */
  at: string;
  title: string;
  one: string;
  many: string;
  says: string;
  ground: Ground;
}
/** In the order they hang. A block is a shape and a colour, and the colour is its poster's. */
export const FAMILIES: readonly Family[] = [
  { id: 'study', at: 'pj-study', title: 'Field studies', one: 'field study', many: 'field studies', says: 'Long-form arguments you can operate rather than read.', ground: 'orange' },
  { id: 'game', at: 'pj-game', title: 'Games', one: 'game', many: 'games', says: 'Some you play. Some play themselves while you watch.', ground: 'pale' },
  { id: 'tool', at: 'pj-tool', title: 'Tools', one: 'tool', many: 'tools', says: 'A few tools that had a job to do.', ground: 'cream' },
  { id: 'agent', at: 'pj-agent', title: 'Built by an agent alone', one: 'by an agent alone', many: 'by an agent alone', says: 'One prompt in, a working page out. The iteration count is how many passes it took.', ground: 'olive' },
];

/**
 * The colour a project stands on here, which is the colour its own page opens
 * in where it has one. Never its family's, or it would vanish into the poster.
 */
const GROUND: Readonly<Record<string, Ground>> = {
  'engine-room': 'ink',
  'data-spine': 'pale',
  spine: 'cream',
  'policy-engine': 'petrol',
  'scs-earnings': 'olive',
  spend: 'olive',
  archetype: 'sky',
  'field-study-8': 'cream',
  'field-study-9': 'ink',
  hex: 'olive',
  marbler: 'orange',
  wildmind: 'petrol',
  'warm-little-pond': 'cream',
  'supply-chain-monitor': 'sky',
  'national-curriculum': 'olive',
  airspace: 'ink',
  'jkai-3d': 'petrol',
  'local-plan-navigator': 'pale',
  'data-standard-designer': 'orange',
  'dfe-data-strategy': 'petrol',
  casebook: 'ink',
  linework: 'orange',
  'policy-red-team': 'orange',
  'simple-calculator': 'cream',
};
/** For a project nobody has chosen one for: an agent's, or one only the owner sees. */
const SPARE: Readonly<Record<ProjectFamily, readonly Ground[]>> = {
  study: ['petrol', 'cream', 'sky'],
  game: ['ink', 'olive', 'orange'],
  tool: ['petrol', 'olive', 'sky'],
  agent: ['cream', 'petrol', 'orange', 'pale'],
};
export function groundOf(e: Pick<ProjectEntry, 'key' | 'family' | 'n'>): Ground {
  const own = Object.hasOwn(GROUND, e.key) ? GROUND[e.key] : null;
  const poster = FAMILIES.find((f) => f.id === e.family)?.ground;
  return own && own !== poster ? own : SPARE[e.family][e.n % SPARE[e.family].length];
}

/** `The Engine Room — Daydream, Build and the App`: the name, and the rest of it. */
export function nameOf(title: string): { name: string; rest: string | null } {
  const [name, ...rest] = title.split(/\s+—\s+/);
  return { name, rest: rest.join(' — ') || null };
}

/** How many stand in a row, so that the last row isn't one on its own. */
export function across(n: number): number {
  if (n <= 5) return Math.max(1, n);
  if (n % 4 === 0 || n % 4 === 3) return 4;
  // 13, 25, 37: one over in fours and in threes alike.
  return n % 3 !== 1 ? 3 : n % 4 !== 1 ? 4 : 5;
}

export interface Standing {
  col: number;
  /** 0 is on the floor. */
  level: number;
}
/** A box or an arch has a flat top. Nothing will stand on a ball or a wedge. */
const flat = (f: ProjectFamily): boolean => f === 'study' || f === 'agent';
/** The fewest columns these blocks can be stacked in: each ball and each wedge is the top of its own. */
export const columnsFor = (families: readonly ProjectFamily[], wish: number): number => Math.max(wish, families.filter((f) => !flat(f)).length, 1);
/**
 * One block for each project, stacked like a child's: the town is built up on
 * the right, and what is left over lies about on the floor to the left of it.
 * Balls keep to the floor while there is room there.
 */
export function stack(families: readonly ProjectFamily[], cols: number): Standing[] {
  const out: Standing[] = families.map(() => ({ col: 0, level: 0 }));
  const high = Array.from({ length: cols }, () => 0);
  const boxes = families.flatMap((f, i) => (flat(f) ? [i] : []));
  const wide = Math.min(cols, Math.ceil((boxes.length * 2) / 3));
  // One row of boxes along the right, then every other one gets a second, and so on.
  const slots: number[] = [];
  for (let i = 0; i < wide; i++) slots.push(cols - wide + i);
  for (let turn = 0; slots.length < boxes.length; turn++) for (let c = cols - 1 - (turn % 2); c >= cols - wide && slots.length < boxes.length; c -= 2) slots.push(c);
  boxes.forEach((b, i) => (out[b] = { col: slots[i], level: high[slots[i]]++ }));

  const tops = Array.from({ length: wide }, (_, i) => cols - 1 - i);
  const free = Array.from({ length: cols - wide }, (_, i) => i);
  const caps = families.flatMap((f, i) => (flat(f) ? [] : [{ i, ball: f === 'game' }])).sort((a, b) => Number(b.ball) - Number(a.ball));
  const onFloor = Math.min(free.length, Math.max(caps.filter((c) => c.ball).length, caps.length - tops.length));
  const spread = Array.from({ length: onFloor }, (_, k) => free[Math.floor(((k + 0.5) * free.length) / onFloor)]);
  const places = [...spread, ...tops];
  caps.forEach((c, k) => (out[c.i] = { col: places[k], level: high[places[k]]++ }));
  return out;
}
