/**
 * Every tool call the agents made, one dot each, on as many arms as there were
 * sessions. Only the totals are known, so the calls are dealt out evenly
 * between the arms. The dots are drawn once, on a sheet of their own, and the
 * sheet is turned: twenty-five thousand dots cost one picture a frame.
 */
import { disc } from './brush';
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import { ratioFor } from './clock';
import type { Pt } from './cuts/cut';
import type { Palette } from './palette';
import { clamp, easeOut, lerp, noise, tally } from './maths';

export interface AgentWork {
  sessions: number;
  toolCalls: number;
}
export const ARMS = 240;
export const DOTS = 30_000;
/** Once round, in seconds. Slow enough to be noticed late. */
const TURN = 170;
/** How far round it is. By the clock on the wall and not the page's own, so that a cut can find the orange arm. */
export const spiralTurn = (now: number): number => -Math.PI / 2 + (now / 1000 / TURN) * Math.PI * 2;
/** How far round an arm goes from the middle to the rim. */
const TWIST = 2.3;
const UNFURL = 2.2;
const RUNNERS = 46;

export interface SpiralLay {
  n: number;
  arms: number;
  r: number;
  /** The width of an average dot. */
  dot: number;
  sheet: OffscreenCanvas | null;
  /** Draws the next few rows on the sheet. True if there are more. */
  fill: ((rows: number) => boolean) | null;
}
/** Rows of dots at a time: some two thousand dots, so a millisecond or two. */
const ROWS = 8;

/** Dot `k`: how far out it is (0..1) and the angle it sits at. */
export function dotOn(k: number, n: number, arms: number, twist = TWIST): { out: number; a: number; arm: number } {
  const arm = k % arms;
  const out = clamp((Math.floor(k / arms) + 0.5) / Math.max(1, n / arms));
  return { out, a: (arm / arms) * Math.PI * 2 + out * twist, arm };
}
const HUB = 0.115;
const radius = (out: number): number => HUB + 0.85 * out ** 0.86;
/** The edge of the drawing's circle. */
export const rimOf = (size: Size): number => Math.min(size.w, size.h) / 2 - 2;
/** How far round an arm has gone by the time it is `far` out, as a share of the rim. Past the rim it goes on, straighter. */
export function twistAt(far: number): number {
  const out = (Math.max(0, far - HUB) / 0.85) ** (1 / 0.86);
  return TWIST * (out < 1 ? out : 1 + (out - 1) * 0.3);
}

/** Paints the dots around 0,0. `every` leaves most of them out while the arms are still moving. */
function dots(x: Ctx, lay: Pick<SpiralLay, 'n' | 'arms' | 'r' | 'dot'>, c: Palette, open: number, every = 1, which: readonly boolean[] = [false, true], from = 0, to = Infinity): number {
  const { n, arms, r, dot } = lay;
  const fat = Math.min(1.7, Math.sqrt(every));
  const turned = TWIST * open;
  let drawn = 0;
  for (const hot of which) {
    x.fillStyle = hot ? c.mark : c.text;
    for (let row = from; row < to && row * arms < n; row += every) {
      for (let arm = hot ? 0 : 1; arm < (hot ? 1 : arms); arm++) {
        const k = row * arms + arm;
        if (k >= n) break;
        const at = dotOn(k, n, arms, turned);
        const far = r * lerp(0.1, radius(at.out), open);
        const s = (dot * (0.42 + at.out * 0.8) + (hot ? Math.min(2.4, dot * 1.2) : 0)) * fat;
        const [px, py] = [Math.cos(at.a) * far, Math.sin(at.a) * far];
        // A dot this small is the same as a square, and a square is far cheaper.
        if (s < 2.6) x.fillRect(px - s / 2, py - s / 2, s, s);
        else disc(x, px, py, s / 2);
        drawn++;
      }
    }
  }
  return drawn;
}

export const spiral: Painting<AgentWork, SpiralLay> = {
  lay(size: Size, d, was, m) {
    const n = tally(d.toolCalls, DOTS).marks;
    const arms = Math.max(1, tally(d.sessions, ARMS).marks);
    const r = rimOf(size);
    const lay: SpiralLay = { n, arms, r, dot: clamp((r * 1.55) / Math.sqrt(Math.max(1, n)) * 0.42, 0.8, 11), sheet: null, fill: null };
    if (!n || r <= 0 || typeof OffscreenCanvas === 'undefined') return lay;
    const ratio = ratioFor(size, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1);
    const sheet = was?.sheet ?? new OffscreenCanvas(1, 1);
    sheet.width = sheet.height = Math.max(2, Math.ceil(r * 2 * ratio));
    const y = sheet.getContext('2d') as unknown as Ctx | null;
    if (!y) return lay;
    y.setTransform(ratio, 0, 0, ratio, sheet.width / 2, sheet.height / 2);
    let done = 0;
    const fill = (rows: number) => {
      if (done * arms < n) dots(y, lay, m.colours, 1, 1, [false], done, (done += rows));
      return done * arms < n;
    };
    return { ...lay, sheet, fill };
  },
  more: (lay) => !!lay.fill?.(ROWS),
  /** With its orange arm, if there is one, as it lies before any turning. */
  mark({ w, h }, { n, r }) {
    const arm = Array.from({ length: 41 }, (_, i): Pt => {
      const far = r * radius(i / 40);
      return [w / 2 + Math.cos((i / 40) * TWIST) * far, h / 2 + Math.sin((i / 40) * TWIST) * far];
    });
    return { x: 0, y: 0, w, h, ...(n > 0 && { lines: [arm] }) };
  },
  paint(x: Ctx, size: Size, lay: SpiralLay, m: Moment): Again {
    const { n, arms, r, sheet } = lay;
    const c = m.colours;
    if (r <= 0) return false;
    const open = m.still ? 1 : easeOut((m.age - 0.1) / UNFURL);
    x.save();
    x.translate(size.w / 2, size.h / 2);
    rim(x, r, c, open);
    // It unwinds as it opens, then carries on slowly the same way.
    x.rotate(m.still ? -Math.PI / 2 : spiralTurn(m.now) - (1 - open) * 1.4);
    // Once it comes loose the orange arm is not here: it is uncoiled over both posters (./cuts/agents). It is there already by then, on top of this one.
    const loose = m.out > 0.03;
    const which = loose ? [false] : [false, true];
    if (n && (open < 1 || !sheet)) dots(x, lay, c, open, Math.max(1, Math.ceil(n / 5200)), which);
    if (open >= 1) lay.fill?.(Infinity);
    if (n && open >= 1 && sheet) x.drawImage(sheet, -sheet.width / 2 / (sheet.width / (r * 2)), -r, r * 2, r * 2);
    if (n && open >= 1 && sheet && !loose) dots(x, lay, c, 1, 1, [true]);
    // Calls on their way out along the arms, for the look of the thing.
    if (n && open >= 1 && !m.still) {
      const settle = clamp((m.age - UNFURL) / 1.5);
      for (let i = 0; i < Math.min(Math.round(RUNNERS * clamp(r / 420, 0.4, 1)), arms * 3); i++) {
        const lap = m.t * (0.045 + noise(i, 2) * 0.05) + noise(i, 3);
        const out = lap % 1;
        const arm = Math.floor(noise(i + Math.floor(lap) * 57, 4) * arms);
        const a = (arm / arms) * Math.PI * 2 + out * TWIST;
        const far = r * radius(out);
        x.fillStyle = i % 3 ? c.mark : c.mark2;
        x.globalAlpha = settle * Math.min(1, out * 6, (1 - out) * 8);
        disc(x, Math.cos(a) * far, Math.sin(a) * far, (1.6 + out * 2.6) * (r > 260 ? 1.25 : 0.9));
      }
      x.globalAlpha = 1;
    }
    x.restore();
    x.fillStyle = c.mark;
    disc(x, size.w / 2, size.h / 2, Math.max(5, r * 0.018));
    // Coming apart it is turned as a whole (./cuts/agents), and what goes on inside it is lost.
    return open < 1 ? true : m.out > 0.1 ? 'rare' : 'calm';
  },
};

/** The edge, ticked off in 28 days. */
function rim(x: Ctx, r: number, c: Palette, open: number): void {
  x.strokeStyle = c.line;
  x.lineWidth = 1.5;
  x.beginPath();
  x.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * open);
  x.stroke();
  x.strokeStyle = c.soft;
  x.beginPath();
  for (let i = 0; i < 28 * open; i++) {
    const a = (i / 28) * Math.PI * 2 - Math.PI / 2;
    const long = i % 7 ? 9 : 20;
    x.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    x.lineTo(Math.cos(a) * (r - long), Math.sin(a) * (r - long));
  }
  x.stroke();
}
