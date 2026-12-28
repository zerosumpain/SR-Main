// Puts the rambler on a canvas: his body's planes from rig.ts, and on top of
// them jkai's head, the very drawing that floats in the corner of every page
// ($lib/jkai-head/face), wearing whatever he feels.

import { BACK, FRONT, SIDE, type Part } from '$lib/jkai-head/face';
import { LOOKS, type Look } from './heads';
import { HEAD_SCALE, type Figure, type Shape } from './rig';

const DEG = Math.PI / 180;
const paths = new Map<string, Path2D>();
const path = (d: string): Path2D => {
  let p = paths.get(d);
  if (!p) paths.set(d, (p = new Path2D(d)));
  return p;
};

const worn = (part: Part, look: Look): boolean => {
  const what = part.cls?.split(' ')[0];
  if (!what) return true;
  if (what.startsWith('m-')) return what === `m-${look.mouth}`;
  return what === 'open' || what === 'shut' || what === 'glad' ? what === look.eyes : true;
};

function head(ctx: CanvasRenderingContext2D, s: Extract<Shape, { k: 'head' }>, px: number) {
  const parts = s.view === 'side' ? SIDE : s.view === 'back' ? BACK : FRONT;
  const look = LOOKS[s.face];
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.scale(HEAD_SCALE * (1 - 0.12 * s.turn), HEAD_SCALE);
  ctx.translate(s.view === 'side' ? -52 : -48, -84);
  // At his size on the page a line of the drawing is under a pixel wide: keep the glasses and the mouth.
  const thin = 1.15 / (px * HEAD_SCALE);
  for (const part of parts) {
    if (!worn(part, look)) continue;
    const cls = part.cls ?? '';
    ctx.save();
    if (cls.includes('look')) ctx.translate(s.look * 3 + (s.view === 'side' ? 0 : s.turn * 3), s.face === 'think' ? -2.4 : 0);
    else if (cls === 'quiff') ctx.translate(s.tip[0] * 1.6, s.tip[1] * 1.2);
    else if (cls.startsWith('brow')) {
      const right = cls.endsWith('br');
      const [down, tilt] = look.brows[right ? 1 : 0];
      const x = s.view === 'side' ? 66 : right ? 60 : 36;
      ctx.translate(x, 36 + down);
      ctx.rotate(tilt * DEG);
      ctx.translate(-x, -36);
    }
    if (part.w) {
      ctx.strokeStyle = part.c;
      ctx.lineWidth = part.w < 1.5 ? part.w : Math.max(part.w, thin);
      ctx.stroke(path(part.d));
    } else {
      ctx.fillStyle = part.c;
      ctx.fill(path(part.d));
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Him with his feet at (ox, oy), `P` canvas pixels to the unit. */
export function paintFigure(ctx: CanvasRenderingContext2D, f: Figure, ox: number, oy: number, P: number) {
  const m = ctx.getTransform();
  const px = P * Math.hypot(m.a, m.b);
  ctx.save();
  ctx.translate(ox + 0.5 * P, oy + 0.5 * P);
  ctx.scale(f.dir * P, P);
  ctx.translate(f.dx, f.dy);
  ctx.rotate(f.rot * DEG);
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const s of f.shapes) {
    if (s.k === 'head') {
      head(ctx, s, px);
      continue;
    }
    ctx.beginPath();
    s.at.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (s.k === 'line') {
      ctx.strokeStyle = s.c;
      ctx.lineWidth = s.w;
      ctx.stroke();
    } else {
      ctx.closePath();
      ctx.fillStyle = s.c;
      ctx.fill();
    }
  }
  ctx.restore();
}
