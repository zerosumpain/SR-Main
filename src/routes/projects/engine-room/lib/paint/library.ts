// library.ts — everything the build remembers, on shelves, and the librarian. The ladder
// rolls along to wherever the reader is pointing; books near the pointer tip forward; and
// when nobody is there the librarian goes on fetching them for the next build.
import type { Again, Ctx, Moment, Painting, Size } from '$lib/now/clock';
import { mix } from '$lib/now/brush';
import { bump, clamp, easeOut, noise } from '$lib/now/maths';
import type { Palette } from '$lib/now/palette';
import { being, facing } from './beings';
import { blink, ease, rod, slab, Spring, Ticker, type Point } from './kit';

export interface Shelving { row: number; sz: number }
/** How big the books are for a shelf this wide. */
export const shelving = (w: number): Shelving => (w <= 640 ? { row: 50, sz: 0.46 } : { row: 98, sz: 1 });
interface Book { x: number; w: number; h: number; row: number; paint: number; bands: number; lean: number }
const PAINT = ['ink', 'rust', 'paper', 'deep', 'ink', 'cream', 'petrol', 'burnt'] as const;
const EDGE = 24;

/** Sets out `n` books along shelves `w` wide. The same ones always look the same. */
export function stock(n: number, w: number): { books: Book[]; rows: number } {
  const { row, sz } = shelving(w);
  const books: Book[] = [];
  let [x, r] = [EDGE * sz, 0];
  for (let i = 0; i < n; i++) {
    const wide = (8 + Math.round(noise(i, 4) * 11)) * sz;
    // Here and there one has nothing beside it to hold it up.
    const lean = noise(i, 11) > 0.962 ? 0.2 : 0;
    const room = wide + 2 + lean * row * 0.72;
    if (x + room > w - EDGE * sz) [x, r] = [EDGE * sz, r + 1];
    books.push({ x, w: wide, h: (50 + noise(i, 6) * 32) * sz, row: r, paint: Math.floor(noise(i, 8) * PAINT.length), bands: Math.floor(noise(i, 9) * 4), lean });
    x += room;
  }
  return { books, rows: r + 1 };
}

export interface LibraryData { /** Spines, not lessons. */ n: number }
interface LibraryLay { books: Book[]; rows: number; sz: number; row: number; tick: Ticker; ladder: Spring; up: Spring; out: number[]; look: Point; spun: number }

export const library: Painting<LibraryData, LibraryLay> = {
  lay(size, d, was) {
    const { books, rows } = stock(d.n, size.w);
    const { row, sz } = shelving(size.w);
    return { books, rows, row, sz, tick: was?.tick ?? new Ticker(), ladder: was?.ladder ?? new Spring(size.w * 0.7, 14, 7), up: was?.up ?? new Spring(0.5, 20, 9), out: books.map((_, i) => was?.out[i] ?? 0), look: was?.look ?? { x: 0, y: 0 }, spun: was?.spun ?? 0 };
  },
  paint(c: Ctx, size: Size, l: LibraryLay, m: Moment): Again {
    const p = m.colours;
    const dt = l.tick.step(m);
    const at = m.still ? null : m.at;
    const { sz, row } = l;
    for (let r = 0; r < l.rows; r++) slab(c, p.ink, 0, (r + 1) * row - 10 * sz, size.w, 10 * sz);

    // Where the ladder is going: to the pointer, or to the next book somebody needs.
    const turn = Math.floor(m.t / 4.6);
    const pick = l.books[Math.floor(noise(turn, 71) * l.books.length)];
    const wantX = clamp(at ? at.x : (pick?.x ?? size.w / 2), 60 * sz, size.w - 60 * sz);
    const wantY = clamp((at ? at.y : ((pick?.row ?? 0) + 0.5) * row) / size.h, 0, 1);
    const x = m.still ? size.w * 0.7 : l.ladder.to(wantX, dt);
    const y = m.still ? 0.5 : l.up.to(wantY, dt);

    l.books.forEach((b, i) => {
      const born = m.still ? 1 : easeOut((m.age - (i % 70) * 0.012) / 0.35);
      if (born <= 0) return;
      const foot = (b.row + 1) * row - 10 * sz;
      const near = at ? bump(Math.hypot(at.x - b.x - b.w / 2, (at.y - foot + b.h / 2) * 0.75), 62 * sz) : 0;
      const fetched = !at && !m.still && b === pick ? bump((m.t / 4.6 - turn - 0.72) * 4.6, 1) : 0;
      l.out[i] = m.still ? 0 : ease(l.out[i], Math.max(near, fetched), 13, dt);
      const o = l.out[i];
      c.save();
      c.translate(b.x + (b.lean ? b.w : 0), foot - (1 - born) * 34 * sz - o * 17 * sz);
      c.globalAlpha = born;
      c.rotate(b.lean * (1 - o) + (at ? clamp((b.x - at.x) / 300, -0.12, 0.12) * o : 0));
      if (b.lean) c.translate(-b.w * 0.2, 0);
      spine(c, p, b, sz, o);
      c.restore();
    });
    if (l.books.length) librarian(c, l, m, { x, y: y * size.h }, size, at, dt);
    return m.age < 2 || at || Math.abs(l.ladder.v) > 1 ? true : 'calm';
  },
};

function spine(c: Ctx, p: Palette, b: Book, sz: number, o: number): void {
  const name = PAINT[b.paint];
  const [face, mark] = [p[name], name === 'paper' || name === 'cream' ? p.burnt : name === 'burnt' ? p.cream : p.orange];
  slab(c, o > 0.02 ? mix(face, p.cream, o * 0.16) : face, 0, -b.h, b.w, b.h);
  if (b.w < 6) return;
  if (b.bands === 0) slab(c, mark, 0, -b.h * 0.88, b.w, 4 * sz);
  if (b.bands === 1) { slab(c, mark, 0, -b.h * 0.9, b.w, 2.5 * sz); slab(c, mark, 0, -b.h * 0.16, b.w, 2.5 * sz); }
  if (b.bands === 2) slab(c, mark, b.w * 0.24, -b.h * 0.82, b.w * 0.52, b.h * 0.3);
}

function librarian(c: Ctx, l: LibraryLay, m: Moment, to: Point, size: Size, at: Point | null, dt: number): void {
  const p = m.colours;
  const { sz } = l;
  const [w, foot] = [34 * sz, size.h];
  const lean = clamp(l.ladder.v / 1800, -0.1, 0.1);
  l.spun += (l.ladder.v * dt) / (11 * sz);
  c.save();
  c.translate(to.x, foot);
  c.rotate(-lean);
  const top = -size.h - 6;
  for (const [colour, more] of [[p.ground, 6], [p.paper, 0]] as const) {
    for (const s of [-1, 1]) rod(c, colour, 7 * sz + more, [s * w, -12 * sz], [s * w * 0.86, top]);
    for (let y = -34 * sz; y > top; y -= 26 * sz) rod(c, colour, 5 * sz + more, [-w * 0.95, y], [w * 0.95, y]);
  }
  for (const s of [-1, 1]) {
    c.fillStyle = p.ink;
    c.beginPath();
    c.arc(s * w, -11 * sz, 11 * sz, 0, Math.PI * 2);
    c.fill();
    rod(c, p.paper, 3 * sz, [s * w - Math.cos(l.spun) * 7 * sz, -11 * sz - Math.sin(l.spun) * 7 * sz], [s * w + Math.cos(l.spun) * 7 * sz, -11 * sz + Math.sin(l.spun) * 7 * sz]);
  }
  // Stood on a rung, near enough to reach.
  const stand = clamp(size.h - to.y - 46 * sz, 34 * sz, Math.max(34 * sz, size.h - 122 * sz));
  const face = { x: to.x, y: size.h - stand - 100 * sz };
  const want = at ? facing(face, at, 90) : m.still ? { x: 0.7, y: -0.3 } : { x: Math.sin(m.t * 0.9), y: Math.sin(m.t * 0.6) * 0.6 };
  l.look = m.still ? want : { x: ease(l.look.x, want.x, 11, dt), y: ease(l.look.y, want.y, 11, dt) };
  const climbing = Math.abs(l.up.v) > 0.06 && !m.still;
  c.translate(0, -stand);
  c.scale(0.68 * sz, 0.68 * sz);
  being(c, { tall: 148, shape: 0, fill: p.petrol, eye: p.cream, edge: p.ground, look: l.look, open: m.still ? 1 : blink(m.t, 41), lean: lean * 1.6, squash: 1 + (m.still ? 0 : Math.sin(m.t * 2) * 0.014), walk: climbing ? m.t * 12 : null, arm: 0.72 + (m.still ? 0 : Math.sin(m.t * 1.7) * 0.12), holds: 'idea', paper: p.paper, ink: p.ink });
  c.restore();
}
