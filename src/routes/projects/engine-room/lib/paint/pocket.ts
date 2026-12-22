// pocket.ts — the phone, half out of a pocket. On its screen is a door for every address on
// the site it may knock on, a colour for each part of it. Doors come open near the reader's
// pointer, and somebody is behind them; now and then one is opened from the inside.
import type { Again, Ctx, Moment, Painting, Size } from '$lib/now/clock';
import { mix } from '$lib/now/brush';
import { bump, clamp, easeOut, lerp, noise } from '$lib/now/maths';
import { blink, dot, ease, fit, into, outOf, say, slab, solid, Spring, Ticker, type Frame, type Point } from './kit';

export interface PocketData { /** Which part each door belongs to, in order. */ doors: string[]; names: Record<string, string> }
interface PocketLay { f: Frame; tick: Ticker; tilt: Spring; up: Spring; open: number[]; paint: string[]; cols: number; w: number; h: number; buzz: number; near: boolean }

const [W, H] = [860, 1000];
const PAINT = ['orange', 'cream', 'leaf', 'pale', 'burnt'] as const;
const SCREEN = { x: 212, y: 128, w: 436, h: 640 } as const;
const PHONE = { x: 178, y: 40, w: 504, h: 1100, r: 62 } as const;
/** The hem, as a height at `x`. */
const hem = (x: number, sag: number): number => 772 + Math.sin(clamp((x - 40) / 780) * Math.PI) * (44 + sag);

export const pocket: Painting<PocketData, PocketLay> = {
  lay(size, d, was) {
    const n = Math.max(1, d.doors.length);
    // A door is about one and a half times as high as it is wide.
    const cols = Math.max(1, Math.round(Math.sqrt((n * SCREEN.w * 1.45) / SCREEN.h)));
    const w = SCREEN.w / cols;
    const parts = [...new Set(d.doors)];
    return {
      f: fit(size, W, H, 0.5, 1), tick: was?.tick ?? new Ticker(), tilt: was?.tilt ?? new Spring(0, 90, 9), up: was?.up ?? new Spring(0, 60, 10),
      open: d.doors.map((_, i) => was?.open[i] ?? 0), paint: d.doors.map((a) => PAINT[parts.indexOf(a) % PAINT.length]),
      cols, w, h: Math.min(w * 2, SCREEN.h / Math.ceil(n / cols)), buzz: was?.buzz ?? -9, near: was?.near ?? false,
    };
  },
  paint(c: Ctx, size: Size, l: PocketLay, m: Moment, d: PocketData): Again {
    const p = m.colours;
    const dt = l.tick.step(m);
    const at = m.still ? null : into(l.f, m.at);
    const onPhone = !!at && at.x > PHONE.x - 30 && at.x < PHONE.x + PHONE.w + 30;
    // It buzzes when somebody comes to it, and every so often by itself.
    if (!m.still && ((onPhone && !l.near && m.t > l.buzz + 2.5) || m.t > l.buzz + 9)) l.buzz = m.t;
    l.near = onPhone;
    const since = m.t - l.buzz;
    const shake = m.still || since > 0.55 ? 0 : Math.sin(since * 90) * 5 * (1 - since / 0.55);
    const tilt = m.still ? 0 : l.tilt.to(at ? clamp((at.x - 430) / 900, -0.05, 0.05) : Math.sin(m.t * 0.7) * 0.012, dt);
    const born = m.still ? 1 : easeOut((m.age - 0.1) / 0.8);
    const rise = m.still ? 0 : l.up.to(onPhone ? -26 : Math.sin(m.t * 0.9) * 5, dt);
    const pose = { x: 430 + shake, y: 900 + rise + (1 - born) * 760 };

    c.save();
    c.translate(l.f.x, l.f.y);
    c.scale(l.f.k, l.f.k);
    // The dark inside of the pocket shows behind the phone.
    solid(c, p.deep, [40, 790], [70, 742], [790, 742], [820, 790], [820, 1100], [40, 1100]);
    c.save();
    c.translate(pose.x, pose.y);
    c.rotate(tilt);
    c.translate(-430, -900);
    slab(c, mix(p.ink, p.cream, 0.18), PHONE.x + PHONE.w - 6, 236, 13, 92, 5);
    slab(c, p.ink, PHONE.x, PHONE.y, PHONE.w, PHONE.h, PHONE.r);
    slab(c, mix(p.ink, p.cream, 0.1), SCREEN.x - 14, SCREEN.y - 14, SCREEN.w + 28, 1000, 26);
    dot(c, p.deep, 430, 84, 15);
    dot(c, p.pale, 425, 79, 5);
    const local = at && unturn(at, pose, tilt);
    const which = local ? doorAt(l, d, local) : -1;
    doors(c, l, m, d, local, which, dt);
    c.restore();

    cloth(c, l, m, pose, tilt, shake);
    c.restore();

    if (which >= 0 && local && local.y < hem(local.x, 0) - 10) {
      const [cx, cy] = [SCREEN.x + ((which % l.cols) + 0.5) * l.w, SCREEN.y + Math.floor(which / l.cols) * l.h];
      const [s, k] = [Math.sin(tilt), Math.cos(tilt)];
      const here = outOf(l.f, { x: pose.x + (cx - 430) * k - (cy - 900) * s, y: pose.y + (cx - 430) * s + (cy - 900) * k });
      const part = d.doors[which];
      say(c, `${d.names[part] ?? part}: ${d.doors.filter((x) => x === part).length} of the doors`, here, size, { block: p.paper, words: p.ink });
    }
    return m.age < 3 || at || since < 0.7 ? true : 'calm';
  },
};

const unturn = (at: Point, pose: Point, a: number): Point => {
  const [x, y] = [at.x - pose.x, at.y - pose.y];
  return { x: x * Math.cos(-a) - y * Math.sin(-a) + 430, y: x * Math.sin(-a) + y * Math.cos(-a) + 900 };
};
function doorAt(l: PocketLay, d: PocketData, at: Point): number {
  const [i, j] = [Math.floor((at.x - SCREEN.x) / l.w), Math.floor((at.y - SCREEN.y) / l.h)];
  const n = j * l.cols + i;
  return i < 0 || i >= l.cols || j < 0 || n >= d.doors.length ? -1 : n;
}

function doors(c: Ctx, l: PocketLay, m: Moment, d: PocketData, at: Point | null, which: number, dt: number): void {
  const p = m.colours;
  const [w, h] = [l.w * 0.8, l.h * 0.88];
  for (let i = 0; i < d.doors.length; i++) {
    const [x, y] = [SCREEN.x + (i % l.cols) * l.w + l.w * 0.1, SCREEN.y + Math.floor(i / l.cols) * l.h + l.h * 0.06];
    const born = m.still ? 1 : easeOut((m.age - 0.7 - i * 0.006) / 0.3);
    if (born <= 0) break;
    // Somebody inside has a look out, a few at a time.
    const turn = m.t / 2.4 + noise(i, 7) * 40;
    const peek = m.still ? 0 : noise(i + Math.floor(turn) * 57, 8) > 0.955 ? Math.sin((turn % 1) * Math.PI) * 0.62 : 0;
    const near = at ? bump(Math.hypot(at.x - x - w / 2, at.y - y - h / 2), l.w * 1.7) : 0;
    l.open[i] = m.still ? 0 : ease(l.open[i], Math.max(peek, near * 0.86, i === which ? 0.9 : 0), 12, dt);
    const o = l.open[i];
    const face = p[l.paint[i] as 'orange'];
    c.globalAlpha = born;
    if (o < 0.015) {
      slab(c, face, x, y, w, h);
      dot(c, p.ink, x + w * 0.8, y + h * 0.52, Math.max(1.2, w * 0.07));
      continue;
    }
    slab(c, p.rust, x, y, w, h);
    // Two eyes in the dark, looking at whoever opened it.
    if (o > 0.25) {
      const lid = blink(m.t, i + 100);
      const [ex, ey] = at ? [clamp((at.x - x - w / 2) / 90, -1, 1), clamp((at.y - y - h / 2) / 90, -1, 1)] : [0, 0];
      c.fillStyle = p.cream;
      for (const side of [-1, 1]) {
        c.beginPath();
        c.ellipse(x + w * (0.6 + side * 0.14) + ex * w * 0.07, y + h * 0.42 + ey * h * 0.05, w * 0.085, Math.max(0.6, w * 0.085 * lid * clamp((o - 0.25) * 4)), 0, 0, Math.PI * 2);
        c.fill();
      }
    }
    // Hung on the left: the far edge comes towards you, so it is taller.
    const far = x + w * (1 - o);
    const grow = h * 0.11 * Math.sin(Math.min(1, o) * Math.PI * 0.5);
    solid(c, mix(face, p.ink, 0.12 * o), [x, y], [far, y - grow], [far, y + h + grow], [x, y + h]);
    dot(c, p.ink, lerp(x, far, 0.8), y + h * 0.52, Math.max(1.2, w * 0.07 * (1 - o * 0.4)));
  }
  c.globalAlpha = 1;
}

/** The front of the pocket: denim, its seams, and two rivets. It gives a little when the phone moves. */
function cloth(c: Ctx, l: PocketLay, m: Moment, pose: Point, tilt: number, shake: number): void {
  const p = m.colours;
  const give = (900 - pose.y) * 0.16 + tilt * 60;
  const edge = Array.from({ length: 25 }, (_, i): [number, number] => {
    const x = 40 + (780 * i) / 24;
    return [x, hem(x, 0) - give * bump(x - 430, 240) - Math.abs(tilt) * 40 * bump(x - (tilt > 0 ? 660 : 200), 130) + (m.still ? 0 : Math.sin(m.t * 1.2 + i * 0.5) * 1.2) + shake * 0.15];
  });
  solid(c, p.petrol, ...edge, [850, 1200], [10, 1200]);
  // The weave, just enough of it to be cloth.
  c.save();
  c.beginPath();
  edge.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.lineTo(850, 1200);
  c.lineTo(10, 1200);
  c.closePath();
  c.clip();
  c.strokeStyle = p.deep;
  c.lineWidth = 2.4;
  c.beginPath();
  for (let i = -8; i < 46; i++) {
    c.moveTo(i * 22, 700);
    c.lineTo(i * 22 - 170, 1100);
  }
  c.stroke();
  c.restore();
  c.strokeStyle = p.orange;
  c.lineWidth = 6;
  c.lineCap = 'round';
  c.setLineDash([22, 15]);
  for (const down of [26, 52]) {
    c.beginPath();
    edge.slice(1, -1).forEach(([x, y], i) => (i ? c.lineTo(x, y + down) : c.moveTo(x, y + down)));
    c.stroke();
  }
  c.setLineDash([]);
  c.lineCap = 'butt';
  for (const i of [2, 22]) {
    dot(c, p.burnt, edge[i][0], edge[i][1] + 39, 16);
    dot(c, p.orange, edge[i][0] - 2, edge[i][1] + 37, 10);
    dot(c, p.burnt, edge[i][0] - 2, edge[i][1] + 37, 3.4);
  }
}
