// strongroom.ts — the one door the builder can't open. It takes a run at it, and bounces.
// The key hangs well out of its reach, on my side. Point at the key and it will jump for it.
import type { Again, Ctx, Moment, Painting, Size } from '$lib/now/clock';
import { mix } from '$lib/now/brush';
import { clamp, easeOut, lerp } from '$lib/now/maths';
import type { Palette } from '$lib/now/palette';
import { being, facing } from './beings';
import { blink, dot, ease, fit, into, rod, slab, solid, Spring, Ticker, type Frame, type Point } from './kit';

const [W, H, FLOOR] = [700, 540, 500];
const DOOR = { x: 300, y: 70, w: 370, h: 430 } as const;
/** Where it stands, and where it hits. */
const [HOME, HIT] = [126, DOOR.x - 34];
const RUN = { stand: 1.25, run: 0.5, back: 0.72, every: 4.6 } as const;
interface RoomLay { f: Frame; tick: Ticker; key: Spring; lock: Spring; look: Point; s: number; hits: number; want: number }

/** Where it is, how high, how squashed and how far over, `s` seconds into a try. */
export function attempt(s: number): { x: number; up: number; squash: number; lean: number; walk: number | null } {
  if (s < RUN.stand) {
    // Down on its haunches before it goes.
    const crouch = clamp((s - RUN.stand + 0.35) / 0.3);
    return { x: HOME - crouch * 16, up: 0, squash: 1 - crouch * 0.16, lean: crouch * -0.06, walk: null };
  }
  if (s < RUN.stand + RUN.run) {
    const q = ((s - RUN.stand) / RUN.run) ** 1.7;
    return { x: lerp(HOME - 16, HIT, q), up: 0, squash: 1.04, lean: 0.16, walk: s * 26 };
  }
  const a = s - RUN.stand - RUN.run;
  if (a < 0.1) return { x: HIT, up: 0, squash: 0.72 + a * 1.6, lean: 0.05, walk: null };
  const q = clamp((a - 0.1) / RUN.back);
  if (q < 1) return { x: lerp(HIT, HOME - 30, easeOut(q)), up: Math.sin(q * Math.PI) * 74, squash: 1.08, lean: -0.5 * Math.sin(q * Math.PI), walk: s * 9 };
  const rest = a - 0.1 - RUN.back;
  return { x: lerp(HOME - 30, HOME, clamp((rest - 0.9) / 0.7)), up: 0, squash: 1 - 0.24 * Math.exp(-rest * 7) * Math.cos(rest * 20), lean: Math.sin(rest * 5) * 0.1 * Math.exp(-rest * 1.4), walk: rest > 0.9 && rest < 1.6 ? s * 12 : null };
}

export const strongroom: Painting<null, RoomLay> = {
  lay: (size, _d, was) => ({ f: fit(size, W, H, 0.5, 1), tick: was?.tick ?? new Ticker(), key: was?.key ?? new Spring(0.05, 30, 1.6), lock: was?.lock ?? new Spring(0, 260, 9), look: was?.look ?? { x: 0.6, y: 0 }, s: was?.s ?? 0, hits: was?.hits ?? 0, want: was?.want ?? 0 }),
  paint(c: Ctx, _size: Size, l: RoomLay, m: Moment): Again {
    const p = m.colours;
    const dt = l.tick.step(m);
    const at = m.still ? null : into(l.f, m.at);
    const KEY = { x: 130, y: 0 };
    const forKey = !!at && at.x < DOOR.x - 20 && at.y < 300;
    const before = l.s;
    l.want = ease(l.want, forKey ? 1 : 0, 9, dt);
    // It won't start another run while there is a key to jump for.
    if (!m.still && !(forKey && l.s < RUN.stand)) l.s = (l.s + dt) % RUN.every;
    if (forKey && l.s < RUN.stand) l.s = Math.max(0, l.s - dt);
    const bang = RUN.stand + RUN.run;
    if (before < bang && l.s >= bang) { l.lock.v += 2.6; l.key.v += 0.5; }
    const lock = m.still ? 0 : l.lock.to(0, dt);
    const swing = m.still ? 0.05 : l.key.to(at ? clamp((KEY.x - at.x) / 700, -0.3, 0.3) * l.want : Math.sin(m.t * 1.1) * 0.05, dt);

    c.save();
    c.translate(l.f.x, l.f.y);
    c.scale(l.f.k, l.f.k);
    slab(c, p.text, -3000, FLOOR, 7000, 26);
    vault(c, p, lock, m.still ? 99 : l.s - bang);

    const jumping = l.want > 0.5 && l.s < RUN.stand;
    const a = m.still ? attempt(0) : attempt(l.s);
    const j = (m.t % 0.86) / 0.86;
    const up = jumping ? Math.sin(clamp(j / 0.66) * Math.PI) * 88 : a.up;
    const face = { x: a.x, y: FLOOR - 130 - up };
    const dizzy = l.s > bang + 0.1 && l.s < bang + 1.9 && !m.still;
    const want = jumping ? { x: 0.1, y: -1 } : dizzy ? { x: Math.cos(m.t * 9), y: Math.sin(m.t * 9) } : at && l.s < RUN.stand ? facing(face, at, 240) : { x: 0.9, y: -0.1 };
    l.look = m.still ? { x: 0.8, y: -0.2 } : { x: ease(l.look.x, want.x, 14, dt), y: ease(l.look.y, want.y, 14, dt) };
    c.save();
    c.translate(a.x, FLOOR - up);
    being(c, { tall: 172, shape: 0, fill: p.burnt, eye: p.cream, edge: p.ground, look: l.look, open: m.still ? 1 : (l.s > bang && l.s < bang + 0.5 ? 0.12 : blink(m.t, 51)), squash: jumping ? (j > 0.66 ? 0.84 + (j - 0.66) * 0.47 : 1.1) : a.squash, lean: a.lean, walk: a.walk, arm: jumping ? 1.05 : l.want * 0.4 });
    c.restore();
    if (dizzy) stars(c, p.text, { x: a.x, y: FLOOR - 206 - up }, m.t, clamp((bang + 1.9 - l.s) / 0.4));
    key(c, p, KEY, swing);
    c.restore();
    return true;
  },
};

function vault(c: Ctx, p: Palette, lock: number, since: number): void {
  const { x, y, w, h } = DOOR;
  const shake = since > 0 && since < 0.3 ? Math.sin(since * 80) * 5 * (1 - since / 0.3) : 0;
  c.save();
  c.translate(shake, 0);
  slab(c, p.text, x, y, w, h);
  slab(c, p.petrol, x + 26, y + 26, w - 52, h - 52);
  for (const d of [66, h - 88]) slab(c, p.deep, x + 26, y + d, w - 52, 16);
  slab(c, mix(p.petrol, p.pale, 0.22), x + 26, y + 26, w - 52, 7);
  for (let i = 0; i < 6; i++) for (const d of [48, h - 48]) dot(c, p.deep, x + 56 + i * ((w - 112) / 5), y + d, 7);
  // Files behind a grille: what it is not to touch.
  const cx = x + w / 2;
  c.save();
  c.translate(cx, y + 150);
  c.rotate(lock * 0.12);
  c.strokeStyle = p.paper;
  c.lineWidth = 26;
  c.beginPath();
  c.moveTo(-40, 48);
  c.lineTo(-40, 0);
  c.arc(0, 0, 40, Math.PI, 0);
  c.lineTo(40, 48);
  c.stroke();
  slab(c, p.orange, -80, 44, 160, 118, 5);
  slab(c, mix(p.orange, p.burnt, 0.7), -80, 146, 160, 16, 4);
  dot(c, p.ink, 0, 92, 17);
  solid(c, p.ink, [-7, 98], [7, 98], [13, 134], [-13, 134]);
  c.restore();
  c.restore();
  if (since > 0 && since < 0.35) {
    const q = since / 0.35;
    c.lineCap = 'round';
    for (const a of [-2.7, -3.1, 2.8, 2.4]) rod(c, p.text, 7 * (1 - q), [x - 6 + Math.cos(a) * lerp(6, 40, q), 392 + Math.sin(a) * lerp(20, 74, q)], [x - 6 + Math.cos(a) * lerp(26, 62, q), 392 + Math.sin(a) * lerp(44, 104, q)]);
    c.lineCap = 'butt';
  }
}

function key(c: Ctx, p: Palette, at: Point, swing: number): void {
  slab(c, p.text, at.x - 46, at.y, 92, 12);
  c.save();
  c.translate(at.x, at.y + 6);
  c.rotate(swing);
  rod(c, p.text, 6, [0, 0], [0, 62]);
  c.strokeStyle = p.orange;
  c.lineWidth = 17;
  c.beginPath();
  c.arc(0, 86, 26, 0, Math.PI * 2);
  c.stroke();
  slab(c, p.orange, -8, 112, 16, 86);
  slab(c, p.orange, 6, 154, 26, 13);
  slab(c, p.orange, 6, 178, 20, 13);
  c.restore();
}

function stars(c: Ctx, colour: string, at: Point, t: number, how: number): void {
  for (let i = 0; i < 3; i++) {
    const a = t * 5 + (i / 3) * Math.PI * 2;
    const [x, y, r] = [at.x + Math.cos(a) * 52, at.y + Math.sin(a) * 15, 8 * how];
    solid(c, colour, [x, y - r], [x + r * 0.35, y - r * 0.35], [x + r, y], [x + r * 0.35, y + r * 0.35], [x, y + r], [x - r * 0.35, y + r * 0.35], [x - r, y], [x - r * 0.35, y - r * 0.35]);
  }
}
