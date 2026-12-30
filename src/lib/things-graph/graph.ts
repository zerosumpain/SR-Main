/**
 * The Connections graph: one thing in the middle, and what each one you press is
 * tied to, added around it. What is already drawn never moves, so the picture in
 * your head stays true as it grows. Pure; ConnectionGraph.svelte draws it.
 */
export interface Tie {
  id: string;
  label: string;
  /** Decides its colour. */
  group: string;
  /** What ties it, when that is known in words. */
  how: string | null;
}

export interface GraphNode extends Omit<Tie, 'how'> {
  x: number;
  y: number;
  /** The one it was added from; null for the middle. */
  from: string | null;
  opened: boolean;
  /** Ties not drawn yet, once it has been opened. */
  more: number;
}

export interface GraphEdge {
  a: string;
  b: string;
  how: string | null;
}

export interface Graph {
  nodes: readonly GraphNode[];
  edges: readonly GraphEdge[];
}

export interface Box { x1: number; y1: number; x2: number; y2: number }

/** How many are added at a press: enough to be worth it, few enough to read. */
export const STEP = 8;
const CLIP = 22;

export const clipLabel = (s: string, max = CLIP) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** The room a node and the name under it take up. */
export function boxOf(n: Pick<GraphNode, 'x' | 'y' | 'label'>): Box {
  const half = Math.max(30, (clipLabel(n.label).length * 7.6) / 2 + 8);
  return { x1: n.x - half, y1: n.y - 17, x2: n.x + half, y2: n.y + 36 };
}

const overlaps = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

type Point = { x: number; y: number };

/** How far a name may reach to either side of the middle on a phone: with this, all of them are in sight at a size that can be read. */
export const PHONE_REACH = 192;

/** Does the line from p to q pass through this box? */
export function crosses(p: Point, q: Point, b: Box): boolean {
  let [t0, t1] = [0, 1];
  const d = { x: q.x - p.x, y: q.y - p.y };
  for (const [o, dir, lo, hi] of [[p.x, d.x, b.x1, b.x2], [p.y, d.y, b.y1, b.y2]]) {
    if (dir === 0) {
      if (o < lo || o > hi) return false;
      continue;
    }
    const [u, v] = [(lo - o) / dir, (hi - o) / dir];
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
    if (t0 > t1) return false;
  }
  return true;
}

export function begin(n: Pick<Tie, 'id' | 'label' | 'group'>): Graph {
  return { nodes: [{ id: n.id, label: n.label, group: n.group, x: 0, y: 0, from: null, opened: false, more: 0 }], edges: [] };
}

/**
 * Somewhere free near `parent`: outwards from the one it came from, the middle
 * having the whole circle. Nearest first; a spot is no good when its name would
 * sit on another or its line would run through one, and if there is no such spot
 * the line gives way before the name does.
 */
function placeNear(g: { nodes: GraphNode[]; edges: GraphEdge[] }, parent: GraphNode, label: string, want: number, spread: number, reach: number): Point {
  const at = new Map(g.nodes.map((n) => [n.id, n]));
  const boxes = g.nodes.map((n) => ({ id: n.id, box: boxOf(n) }));
  const lines = g.edges.flatMap((e) => (at.has(e.a) && at.has(e.b) ? [[at.get(e.a)!, at.get(e.b)!] as const] : []));
  for (const strict of [true, false]) {
    for (let r = 130; r <= (strict ? 700 : 4000); r += 38) {
      for (let k = 0; k * 0.14 <= spread; k++) {
        for (const side of k ? [1, -1] : [1]) {
          const angle = want + side * k * 0.14;
          // Names are wide and short, so the ring is too.
          const p = { x: parent.x + Math.cos(angle) * r * 1.3, y: parent.y + Math.sin(angle) * r };
          const box = boxOf({ ...p, label });
          if (box.x1 < -reach || box.x2 > reach) continue;
          if (boxes.some((b) => overlaps(box, b.box))) continue;
          if (strict && (boxes.some((b) => b.id !== parent.id && crosses(parent, p, b.box)) || lines.some(([a, b]) => crosses(a, b, box)))) continue;
          return p;
        }
      }
    }
  }
  return { x: parent.x + 4000, y: parent.y };
}

/** `id` opened: up to `step` of its ties not on the graph yet are added around it, and lines drawn to those that are. */
export function grow(g: Graph, id: string, ties: readonly Tie[], step = STEP, reach = Infinity): { graph: Graph; added: string[] } {
  const parent = g.nodes.find((n) => n.id === id);
  if (!parent) return { graph: g, added: [] };
  const nodes = [...g.nodes];
  const edges = [...g.edges];
  const has = new Set(nodes.map((n) => n.id));
  const line = (t: Tie) => {
    if (t.id !== id && !edges.some((e) => (e.a === id && e.b === t.id) || (e.a === t.id && e.b === id))) edges.push({ a: id, b: t.id, how: t.how });
  };
  const fresh: Tie[] = [];
  const seen = new Set<string>([id]);
  for (const t of ties) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    if (has.has(t.id)) line(t);
    else fresh.push(t);
  }
  const adding = fresh.slice(0, step);
  const from = parent.from ? nodes.find((n) => n.id === parent.from) : null;
  const out = from ? Math.atan2(parent.y - from.y, (parent.x - from.x) / 1.3) : -Math.PI / 2;
  adding.forEach((t, i) => {
    const want = from ? out + (adding.length === 1 ? 0 : (i / (adding.length - 1) - 0.5) * 2.2) : out + (i / adding.length) * 2 * Math.PI;
    const p = placeNear({ nodes, edges }, parent, t.label, want, from ? 1.6 : Math.PI, reach);
    nodes.push({ id: t.id, label: t.label, group: t.group, ...p, from: id, opened: false, more: 0 });
    line(t);
  });
  const done = nodes.map((n) => (n.id === id ? { ...n, opened: true, more: fresh.length - adding.length } : n));
  return { graph: { nodes: done, edges }, added: adding.map((t) => t.id) };
}

export function bounds(nodes: readonly GraphNode[]): Box {
  const all = nodes.map(boxOf);
  return { x1: Math.min(...all.map((b) => b.x1)), y1: Math.min(...all.map((b) => b.y1)), x2: Math.max(...all.map((b) => b.x2)), y2: Math.max(...all.map((b) => b.y2)) };
}

/** How the drawing is looked at: `k` times its size, moved by x and y pixels. */
export interface View { x: number; y: number; k: number }
export const ZOOM = { min: 0.3, max: 2 } as const;
/** Smaller than this and the names cannot be read, so it is never chosen for you. */
export const READABLE = { wide: 0.62, phone: 0.86 } as const;
const PAD = 24;

export function fit(b: Box, w: number, h: number, floor: number = ZOOM.min): View {
  const k = Math.max(floor, Math.min(1.1, (w - 2 * PAD) / (b.x2 - b.x1), (h - 2 * PAD) / (b.y2 - b.y1)));
  return { k, x: w / 2 - (k * (b.x1 + b.x2)) / 2, y: h / 2 - (k * (b.y1 + b.y2)) / 2 };
}

/**
 * The least change to the view that shows all of `need`: none when it is in
 * sight already, then a nudge, then further out, never so far that names blur.
 */
export function reveal(v: View, need: Box, w: number, h: number, floor: number = READABLE.wide): View {
  const k = Math.min(v.k, Math.max(Math.min(floor, v.k), Math.min((w - 2 * PAD) / (need.x2 - need.x1), (h - 2 * PAD) / (need.y2 - need.y1))));
  // Zoom about the middle of what is on screen, then slide only as far as it takes.
  let x = w / 2 - ((w / 2 - v.x) * k) / v.k;
  let y = h / 2 - ((h / 2 - v.y) * k) / v.k;
  const slide = (lo: number, hi: number, size: number) => (hi - lo > size - 2 * PAD ? size / 2 - (lo + hi) / 2 : lo < PAD ? PAD - lo : hi > size - PAD ? size - PAD - hi : 0);
  x += slide(need.x1 * k + x, need.x2 * k + x, w);
  y += slide(need.y1 * k + y, need.y2 * k + y, h);
  return { x, y, k };
}

/** Closer or further about one point of the screen, which stays where it is. */
export function zoomAt(v: View, by: number, px: number, py: number): View {
  const k = Math.min(ZOOM.max, Math.max(ZOOM.min, v.k * by));
  return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
}
