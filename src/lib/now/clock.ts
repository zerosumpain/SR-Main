/**
 * One clock for every drawing on /now: a single requestAnimationFrame that
 * runs only while something on screen still has to move. It stops for "Hold
 * still", reduced motion, a hidden tab, and a drawing that is off screen or on
 * a poster that is covered or not open yet; it paints idle drawings less often
 * when drawing is slow; and it hands an off-screen canvas's memory back.
 *
 * While a cut moves, a big drawing is painted on a second, coarser canvas of
 * its own, and on the sharp one again as soon as it stands still. There are two
 * so that neither ever changes size in the middle of a movement, which can
 * hold up the browser for a quarter of a second. What will be wanted next is
 * got ready while nothing moves, one drawing a frame.
 *
 * A drawing is a `Painting`: plain functions of a size, its data and a
 * `Moment`, so it can be tested without a browser.
 */
import type { Box, Mark } from './cuts/cut';
import type { Palette } from './palette';
import { readPalette } from './palette';
import { clamp } from './maths';

export type Ctx = CanvasRenderingContext2D;
export interface Size {
  w: number;
  h: number;
}
export interface Moment {
  /** Seconds the page has been moving. It stops with "Hold still", so nothing jumps when it starts again. */
  t: number;
  /** Seconds since this drawing came on screen; LONG once held, so an arrival is always finished. */
  age: number;
  /** Seconds since its data last changed; LONG if it never has. */
  changed: number;
  /** Nothing may move: draw it finished. */
  still: boolean;
  /** The phone layout (820px and below). */
  small: boolean;
  colours: Palette;
  /** Where the pointer or the finger is, if the drawing asked to know. */
  at: { x: number; y: number } | null;
  /** performance.now(), for a drawing tied to something that really happened. */
  now: number;
  /** How far the cut into this poster has got, 0 to 1. 1 at rest, and always when still. Say `cuts` to be painted as it changes. */
  into: number;
  /** How far the cut out of it has got, 0 to 1. 0 at rest, and always when still. */
  out: number;
  /** Set while a cut has lifted this drawing out of its box: the whole view, in the drawing's own lengths. Paint anywhere in it. */
  sheet: Box | null;
}
/** true: every frame. 'calm': about 30 a second. 'rare': about 8, for what is all but hidden by a cut. false: nothing more until something changes. */
export type Again = boolean | 'calm' | 'rare';
export interface Painting<D, L = null> {
  /** Starts as soon as any of it shows, for one drawing made of several canvases: a slice that waited would not meet its neighbour. */
  atOnce?: boolean;
  /** How many like it are in the window at once, if one picture is made of several. They have the pixels of one between them while a cut moves. */
  among?: number;
  /** Works out where things go. Runs on a new size, new data or a new theme, not every frame. */
  lay?: (size: Size, data: D, was: L | null, m: Pick<Moment, 'small' | 'colours'>) => L;
  /** What `lay` put off because it takes too long for one frame: does the next few milliseconds of it, whenever there is time. True if there is more. `paint` must manage without. */
  more?: (lay: L) => boolean;
  paint: (ctx: Ctx, size: Size, lay: L, m: Moment, data: D) => Again;
  /**
   * It reads `into`, `out` or `sheet`, so it is painted again whenever a cut moves; or only for those moves that this
   * says make a difference to it. Each drawing painted is one more picture for the graphics card, even if it is the same one.
   */
  cuts?: boolean | ((was: Shown, now: Shown, data: D) => boolean);
  /**
   * Where in the drawing the thing is that a cut grows out of or turns into: its box, and its outlines or a list of
   * them if the cut wants to follow its shape. The whole drawing if not said. `dark` is the night theme, because the
   * mark that is the colour of the next ground is often a different one by day.
   */
  mark?: (size: Size, lay: L, data: D, m: { small: boolean; dark: boolean }) => Mark;
}

export const LONG = 1000;
/** How far a poster has to be open before anything on it starts to arrive. */
export const OPEN_ENOUGH = 1 / 3;
const CALM_MS = 31;
/** Nothing that moves by itself needs much more than 60 pictures a second, whatever the screen can do. What a cut moves gets them all. */
const FULL_MS = 9;
const RARE_MS = 120;
/** Painting that takes this long is done less often, except for what a cut is moving. */
const SLOW_MS = 10;
/** Frames this long, in seconds, are not the drawings' own work but the browser's: a computer with no graphics card, most likely. */
const LABOURED = 0.024;
/** Most pixels one canvas may hold, so a tall one does not take a phone down. */
const MOST_PIXELS = 7_000_000;
/** And while a cut moves: every one of them is wiped, painted and laid over the page again in each frame. */
const SWIFT_PIXELS = 1_700_000;
/** How much of the window, in CSS pixels, may be painted in one frame of a cut by what only moves by itself. */
const ENOUGH = 900_000;
/** How long nothing may have moved, in milliseconds, before the drawings are painted sharp. */
const SETTLED_MS = 120;

export const ratioFor = (size: Size, dpr: number): number =>
  Math.min(2, Math.max(1, dpr || 1), Math.max(0.5, Math.sqrt(MOST_PIXELS / Math.max(1, size.w * size.h))));
/** How coarsely it is painted while a cut moves. Null if it is small enough to stay as it is. */
export const swiftRatioFor = (size: Size, dpr: number, among = 1): number | null => {
  const [sharp, swift] = [ratioFor(size, dpr), Math.max(0.75, Math.sqrt(SWIFT_PIXELS / among / Math.max(1, size.w * size.h)))];
  return swift < sharp * 0.8 ? swift : null;
};

/** Far enough on screen to begin: a quarter of it, or a third of the window for a tall one. */
export const hasArrived = (box: { top: number; bottom: number }, windowHeight: number): boolean => {
  const seen = Math.min(box.bottom, windowHeight) - Math.max(box.top, 0);
  return seen > 0 && seen >= Math.min((box.bottom - box.top) * 0.25, windowHeight * 0.3);
};

/** Every poll brings new objects, most with the same figures in them. Data here is small and plain. */
export const sameData = (a: unknown, b: unknown): boolean => Object.is(a, b) || JSON.stringify(a) === JSON.stringify(b);

/** What is on the sheet that lies over the whole view during a cut. */
export interface Sheet extends Size {
  canvas: HTMLCanvasElement;
  /** A drawing taken out of its box: where its middle goes, and how many times its size it is. */
  lift?: { el: Element; x: number; y: number; k: number; turn?: number };
  /** Drawn after it. */
  over?: (ctx: Ctx) => void;
  /** Nobody can see it: it is what a cut will look like, painted once beforehand on the coarse canvas that the cut will use. */
  trial?: boolean;
}
/** The page's own movement, done before anything is painted. `dt` is seconds since the last frame. True if it has further to go. */
export type Lead = (dt: number) => boolean;

/** One canvas to be seen at a time: the sharp one, or the coarse one that is used while a cut moves. */
class Page {
  readonly sharp: HTMLCanvasElement;
  #swift: HTMLCanvasElement | null = null;
  #ctx = new Map<HTMLCanvasElement, Ctx | null>();
  /** Which of them is showing. */
  #on: HTMLCanvasElement | null;
  #among: number;

  constructor(canvas: HTMLCanvasElement, among = 1) {
    this.sharp = this.#on = canvas;
    this.#among = among;
  }
  get coarse(): boolean {
    return !!this.#swift && this.#on === this.#swift;
  }
  /** Both as big as they will need to be, so that no movement has to wait for one. True if there was anything to do. */
  ready(size: Size, sharp: boolean, swift = true): boolean {
    const ratio = swift ? swiftRatioFor(size, devicePixelRatio, this.#among) : null;
    const did = sharp && fit(this.sharp, size, ratioFor(size, devicePixelRatio));
    if (did) this.#ink(this.sharp);
    if (ratio === null || did) return did;
    if (!this.#swift) {
      this.#swift = this.sharp.cloneNode() as HTMLCanvasElement;
      this.#swift.style.visibility = 'hidden';
      this.sharp.after(this.#swift);
    }
    const grew = fit(this.#swift, size, ratio);
    if (grew) this.#ink(this.#swift);
    return grew;
  }
  #ink(canvas: HTMLCanvasElement): Ctx | null {
    if (!this.#ctx.has(canvas)) this.#ctx.set(canvas, canvas.getContext('2d'));
    return this.#ctx.get(canvas) ?? null;
  }
  /** Wiped, ready to be drawn on in CSS pixels, and the one that shows. */
  clean(size: Size, moving: boolean): { ctx: Ctx; ratio: number } | null {
    const swift = moving ? swiftRatioFor(size, devicePixelRatio, this.#among) : null;
    if (swift !== null) this.ready(size, false);
    const canvas = swift !== null ? this.#swift! : this.sharp;
    const ratio = swift ?? ratioFor(size, devicePixelRatio);
    fit(canvas, size, ratio);
    const ctx = this.#ink(canvas);
    if (!ctx) return null;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.globalAlpha = 1;
    // All of it, to the last part of a pixel: then the browser need not keep what was there.
    ctx.clearRect(0, 0, size.w + 1, size.h + 1);
    this.#show(canvas);
    return { ctx, ratio };
  }
  /** Nothing of it is to be seen. It stays the size it is. */
  hide(): void {
    this.#show(null);
  }
  /** Hands the memory back: twenty full-size ones is more than a phone will give a page. How many pixels it was. */
  free(onlySharp = false): number {
    let had = 0;
    for (const c of onlySharp ? [this.sharp] : [this.sharp, this.#swift]) {
      if (!c?.width) continue;
      had += c.width * c.height;
      c.width = c.height = 0;
    }
    return had;
  }
  gone(): void {
    this.#swift?.remove();
  }
  #show(canvas: HTMLCanvasElement | null): void {
    if (this.#on === canvas) return;
    if (this.#on) this.#on.style.visibility = 'hidden';
    // Not `visible`: a cut hides what is round it, and it has to go too.
    if (canvas) canvas.style.visibility = '';
    this.#on = canvas;
  }
}
/** True if it had to change. */
function fit(canvas: HTMLCanvasElement, size: Size, ratio: number): boolean {
  const [w, h] = [Math.round(size.w * ratio), Math.round(size.h * ratio)];
  if (canvas.width === w && canvas.height === h) return false;
  canvas.width = w;
  canvas.height = h;
  return true;
}

interface Item {
  el: HTMLElement;
  page: Page;
  painting: Painting<unknown, unknown>;
  data: unknown;
  laid: unknown;
  needsLay: boolean;
  size: Size;
  colours: Palette | null;
  on: boolean;
  dirty: boolean;
  again: Again;
  bornAt: number | null;
  changedAt: number;
  paintedAt: number;
  at: Moment['at'];
  poster: Element | null;
}
interface Spread extends Sheet {
  item: Item | null;
  dirty: boolean;
}
export interface Handle<D> {
  update: (data: D) => void;
  stop: () => void;
}

/** A mark measured from somewhere else. */
export const shifted = (m: Mark, x: number, y: number): Mark => ({
  x: m.x + x, y: m.y + y, w: m.w, h: m.h,
  ...(m.spots && { spots: m.spots.map((b) => ({ ...b, x: b.x + x, y: b.y + y })) }),
  ...(m.lines && { lines: m.lines.map((l) => l.map(([X, Y]) => [X + x, Y + y] as const)) }),
  ...(m.on && { on: m.on.map((l) => l.map((b) => ({ ...b, x: b.x + x, y: b.y + y }))) }),
});

const THRESHOLDS = Array.from({ length: 21 }, (_, i) => i / 20);

/** How open a poster is, 0 to 1 each way, and whether to have it painted. */
export interface Shown {
  into: number;
  out: number;
  near: boolean;
}

const half = (p: Shown): boolean => (p.into > 0 && p.into < 1) || (p.out > 0 && p.out < 1);

export class Clock {
  #items = new Map<Element, Item>();
  /** How far open each poster is, from the stack. One that is not here is simply on the page. */
  #open = new Map<Element, Shown>();
  #held = false;
  #raf = 0;
  #time = 0;
  #last: number | null = null;
  /** How long a frame of drawing takes, smoothed, in milliseconds. */
  #cost = 0;
  /** When a cut last moved. Big drawings are coarse until a little after. */
  #movedAt = -LONG;
  #moving = false;
  #ticking = false;
  /** Pixels painted in this frame by drawings that could have waited. */
  #spent = 0;
  /** How long frames have been lately, smoothed, in seconds. */
  #pace = 0;
  /** This cut has turned out to be too much for the computer. Until it is over, what goes on in the two posters gives way to it. */
  #heavy = false;
  #sheet: Spread | null = null;
  /** The canvases of the sheet. Kept from one cut to the next. */
  #over: Page | null = null;
  #view: Size | null = null;
  /** Set by the stage: moves the cuts on, so what is clipped and what is painted are always of the same moment. */
  lead: Lead | null = null;
  /** Set by the stage: something else to do in a frame with nothing in it. True if there is more of it. */
  spare: (() => boolean) | null = null;
  /** Set by the stage: told when a cut is too much for the computer, and when it is over, for what moves without this clock. */
  laboured: ((heavy: boolean) => void) | null = null;
  /** Set by the stage: told when a drawing that is out on the sheet has been taken off the page. */
  lost: (() => void) | null = null;
  #small: MediaQueryList;
  #seen: IntersectionObserver;
  /** Only for what has not started yet, and with no margin: something small can be all inside the other one's and still be below the window. */
  #born: IntersectionObserver;
  #sized: ResizeObserver;

  constructor() {
    this.#small = matchMedia('(max-width: 820px)');
    this.#seen = new IntersectionObserver((entries) => entries.forEach((e) => this.#onSeen(e)), { rootMargin: '80px 0px' });
    this.#born = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const item = this.#items.get(e.target);
          if (item && e.isIntersecting && !this.#shut(item) && (item.painting.atOnce || hasArrived(e.boundingClientRect, innerHeight))) this.#start(item);
        }
      },
      { threshold: THRESHOLDS },
    );
    this.#sized = new ResizeObserver((entries) => {
      for (const e of entries) {
        const item = this.#items.get(e.target);
        if (item) this.#measure(item);
      }
      this.wake();
    });
    document.addEventListener('visibilitychange', this.wake);
    addEventListener('beforeprint', this.#print);
    addEventListener('afterprint', this.wake);
  }

  add<D, L>(el: HTMLElement, canvas: HTMLCanvasElement, painting: Painting<D, L>, data: D, touch = false): Handle<D> {
    const item: Item = {
      el, data,
      page: new Page(canvas, painting.among),
      painting: painting as unknown as Painting<unknown, unknown>,
      laid: null, needsLay: true, size: { w: 0, h: 0 }, colours: null,
      on: false, dirty: true, again: true, bornAt: null, changedAt: -LONG, paintedAt: 0, at: null,
      poster: el.closest('.poster'),
    };
    this.#items.set(el, item);
    this.#sized.observe(el);
    this.#seen.observe(el);
    this.#born.observe(el);
    const move = (e: PointerEvent) => {
      const box = el.getBoundingClientRect();
      item.at = { x: e.clientX - box.left, y: e.clientY - box.top };
      this.#touch(item);
    };
    const leave = () => {
      item.at = null;
      this.#touch(item);
    };
    if (touch) {
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerdown', move);
      el.addEventListener('pointerleave', leave);
    }
    return {
      update: (next) => {
        const same = sameData(next, item.data);
        item.data = next;
        if (same) return;
        item.needsLay = true;
        // Not on screen yet: nobody saw the old figure, so nothing has changed for them.
        item.changedAt = this.#held || item.bornAt === null ? -LONG : this.#time;
        this.#touch(item);
      },
      stop: () => {
        this.#items.delete(el);
        item.page.gone();
        if (this.#sheet?.item === item) this.lost?.();
        this.#sized.unobserve(el);
        this.#seen.unobserve(el);
        this.#born.unobserve(el);
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerdown', move);
        el.removeEventListener('pointerleave', leave);
      },
    };
  }

  /** How open a poster is. Its drawings are kept painted while `near`, move while some of it shows, and begin when it is open enough. */
  progress(poster: Element, p: Shown | null): void {
    const was = this.#open.get(poster);
    if (p) this.#open.set(poster, p);
    else this.#open.delete(poster);
    const begin = !!was && was.into < OPEN_ENOUGH && (!p || p.into >= OPEN_ENOUGH);
    const woken = !p || p.near !== was?.near || (p.into > 0 && p.out < 1) !== !!(was && was.into > 0 && was.out < 1);
    for (const item of this.#items.values()) {
      if (item.poster !== poster) continue;
      if (begin && item.bornAt === null && this.#arrived(item)) this.#start(item);
      const { cuts } = item.painting;
      if (woken || (typeof cuts === 'function' ? cuts(was!, p!, item.data) : cuts)) item.dirty = true;
    }
    if (woken || (p && p.into > 0 && p.out < 1)) this.wake();
  }

  /** Where the marked thing is in a drawing in `el`, measured from the top left of `el`. */
  markIn(el: Element, dark: boolean): Mark | null {
    const item = this.#within(el);
    if (!item?.painting.mark) return null;
    this.#measure(item);
    if (!item.size.w || !item.size.h) return null;
    this.#lay(item);
    const [a, b] = [item.el.getBoundingClientRect(), el.getBoundingClientRect()];
    const own = item.painting.mark(item.size, item.laid, item.data, { small: this.#small.matches, dark });
    return shifted(own, a.left - b.left, a.top - b.top);
  }

  /** The canvas for the sheet and how big the view is, so that it is there before it is wanted. */
  expect(canvas: HTMLCanvasElement, view: Size): void {
    if (this.#over?.sharp !== canvas) this.#over = new Page(canvas);
    this.#view = { w: view.w, h: view.h };
  }

  /** Puts a sheet over the view, with a drawing on it that has left its own box, or anything else. Null takes it away. */
  spread(to: Sheet | null): void {
    const was = this.#sheet;
    const item = (to?.lift && this.#within(to.lift.el)) ?? null;
    if (was?.item && was.item !== item) was.item.dirty = true;
    if (to) this.expect(to.canvas, to);
    if (was && !to) this.#over?.hide();
    this.#sheet = to && { ...to, item, dirty: true };
    if (item) item.dirty = true;
    this.wake();
  }

  /** Stop, with every drawing left finished; or carry on from there. */
  hold(held: boolean): void {
    if (held === this.#held) return;
    this.#held = held;
    for (const item of this.#items.values()) {
      if (held && item.bornAt !== null) item.bornAt = this.#time - LONG;
      if (held) item.changedAt = -LONG;
      item.dirty = true;
      item.again = true;
    }
    this.wake();
  }

  /** The theme changed: every drawing reads its colours again. */
  recolour(): void {
    for (const item of this.#items.values()) {
      item.colours = null;
      item.needsLay = true;
      item.dirty = true;
    }
    this.wake();
  }

  wake = (): void => {
    // Woken by its own work, in the middle of a frame: it sees to that itself.
    if (this.#raf || this.#ticking || document.hidden) return;
    this.#last = null;
    this.#raf = requestAnimationFrame(this.#tick);
  };

  destroy(): void {
    if (this.#raf) cancelAnimationFrame(this.#raf);
    this.#raf = 0;
    this.#items.clear();
    this.#seen.disconnect();
    this.#born.disconnect();
    this.#sized.disconnect();
    document.removeEventListener('visibilitychange', this.wake);
    removeEventListener('beforeprint', this.#print);
    removeEventListener('afterprint', this.wake);
  }

  #within(el: Element): Item | undefined {
    for (const item of this.#items.values()) if (el.contains(item.el)) return item;
  }
  #shut(item: Item): boolean {
    const p = item.poster && this.#open.get(item.poster);
    return !!p && p.into < OPEN_ENOUGH;
  }
  #arrived(item: Item): boolean {
    const box = item.el.getBoundingClientRect();
    return box.bottom > 0 && box.top < innerHeight && (!!item.painting.atOnce || hasArrived(box, innerHeight));
  }
  #touch(item: Item): void {
    item.dirty = true;
    this.wake();
  }

  #measure(item: Item): void {
    const size = { w: item.el.clientWidth, h: item.el.clientHeight };
    if (size.w === item.size.w && size.h === item.size.h) return;
    item.size = size;
    item.needsLay = true;
    item.dirty = true;
  }

  #onSeen(e: IntersectionObserverEntry): void {
    const item = this.#items.get(e.target);
    if (!item) return;
    if (!e.isIntersecting) {
      item.on = false;
      this.wake();
      return;
    }
    if (!item.on) item.dirty = true;
    item.on = true;
    this.wake();
  }

  #start(item: Item): void {
    this.#born.unobserve(item.el);
    item.bornAt = this.#held ? this.#time - LONG : this.#time;
    this.#touch(item);
  }

  #tick = (now: number): void => {
    this.#raf = 0;
    if (document.hidden) return;
    // The first frame after a sleep stands for one ordinary frame, or the page would always start a frame late.
    const dt = this.#last === null ? 1 / 60 : clamp((now - this.#last) / 1000, 0, 0.1);
    if (!this.#held && this.#last !== null) this.#time += dt;
    if (this.#last !== null) this.#pace += (dt - this.#pace) * 0.15;
    const cutting = [...this.#open.values()].some(half);
    const heavy = cutting && (this.#heavy || this.#pace > LABOURED);
    if (heavy !== this.#heavy) this.laboured?.((this.#heavy = heavy));
    this.#last = now;
    this.#ticking = true;
    // Always, and in every frame. What a cut moves and what it paints are of the same moment; only the rest can wait.
    let more = this.lead?.(dt) ?? false;
    if (more) this.#movedAt = now;
    const moving = !this.#held && now - this.#movedAt < SETTLED_MS && [...this.#open.values()].some(half);
    if (this.#moving && !moving) this.#sharpen();
    this.#moving = moving;
    // To come back and paint them sharp.
    if (moving) more = true;
    const began = performance.now();
    this.#spent = 0;
    // The one that has waited longest first: not all of them may get their turn.
    for (const item of moving ? [...this.#items.values()].sort((a, b) => a.paintedAt - b.paintedAt) : this.#items.values()) if (this.#turn(item, now)) more = true;
    const s = this.#sheet;
    if (s?.dirty && !s.item) this.#cover(s, this.#over!.clean(s, moving || !!s.trial));
    this.#cost = this.#cost * 0.95 + (performance.now() - began) * 0.05;
    if (!moving && this.#chore(now)) more = true;
    this.#ticking = false;
    if (more) this.#raf = requestAnimationFrame(this.#tick);
  };

  /** It has stopped: whatever is showing its coarse canvas is painted once more. */
  #sharpen(): void {
    for (const item of this.#items.values()) if (item.page.coarse) item.dirty = true;
    if (this.#sheet) {
      this.#sheet.dirty = true;
      if (this.#sheet.item) this.#sheet.item.dirty = true;
    }
  }

  /** Paints one drawing if it is its turn. True if it will need another. */
  #turn(item: Item, now: number): boolean {
    if (!item.size.w || !item.size.h) return false;
    const open = item.poster && this.#open.get(item.poster);
    if (!item.on && !open?.near) return false;
    // Covered, or not open yet: painted once, to be ready, when there is time (#chore), and then it rests.
    const seen = (item.on || this.#sheet?.item === item) && (!open || (open.into > 0 && open.out < 1));
    if (open && !seen) return false;
    const moving = !this.#held && seen && item.again !== false;
    if (!item.dirty && !moving) return false;
    // Two posters are moving during a cut. What is on the one being left can do with half the frames, unless it is part of it.
    const calm = item.again === 'calm' || (!!open && open.out > 0) || this.#cost > SLOW_MS;
    const wait = this.#heavy && open && half(open) ? (open.out > 0 ? 160 : 80) : item.again === 'rare' ? RARE_MS : calm ? CALM_MS : FULL_MS;
    if (!item.dirty && now - item.paintedAt < wait) return true;
    // One big one a frame, or every slice of the sea falls due in the same one. What the cut itself moves is never late.
    if (this.#moving && item.paintedAt && !item.needsLay && !(item.dirty && item.painting.cuts) && this.#sheet?.item !== item) {
      const pixels = item.size.w * item.size.h;
      if (this.#spent && this.#spent + pixels > ENOUGH) return true;
      this.#spent += pixels;
    }
    this.#paint(item, now, this.#held);
    return !this.#held && seen && item.again !== false;
  }

  /** One thing got ready, or put away. True if there may be more. Canvases in one frame and what is painted on them in the next: either can be the dearest thing in it. */
  #chore(now: number): boolean {
    let freed = 0;
    for (const item of this.#items.values()) {
      const open = item.poster && this.#open.get(item.poster);
      if (!item.on && !open?.near) {
        // Small ones go several at a time, or the thirty lamps of one poster keep the next cut waiting for thirty frames.
        if ((freed += item.page.free()) > SWIFT_PIXELS) return true;
      } else if (item.size.w && item.size.h) {
        if (item.page.ready(item.size, true, !!open)) {
          // A canvas that is sized is wiped, and one at rest is not painted again by itself: the window has gone to a screen of another scale.
          item.dirty = true;
          return true;
        }
        if (item.dirty) {
          this.#paint(item, now, this.#held);
          return true;
        }
        if (!item.needsLay && item.painting.more?.(item.laid)) return true;
      }
    }
    // A cut may be stopped in at any moment, but few are: the sheet's sharp canvas is made then, and not before.
    if (!this.#sheet && this.#over && (this.#over.free(true) > 0 || (!!this.#view && this.#open.size > 0 && this.#over.ready(this.#view, false)))) return true;
    return this.spare?.() ?? false;
  }

  #lay(item: Item): void {
    item.colours ??= readPalette(item.el);
    if (!item.needsLay) return;
    item.laid = item.painting.lay?.(item.size, item.data, item.laid, { small: this.#small.matches, colours: item.colours }) ?? null;
    item.needsLay = false;
  }

  #paint(item: Item, now: number, still: boolean): void {
    const { size, painting } = item;
    const up = !still && this.#sheet?.item === item ? this.#sheet : null;
    const open = still || !item.poster ? null : this.#open.get(item.poster);
    try {
      this.#lay(item);
      const page = up ? this.#over!.clean(up, this.#moving || !!up.trial) : item.page.clean(size, this.#moving && !!open && half(open));
      if (!page) return;
      const { ctx, ratio } = page;
      let sheet: Box | null = null;
      if (up?.lift) {
        const { k, turn } = up.lift;
        const [x, y] = [up.lift.x - (size.w / 2) * k, up.lift.y - (size.h / 2) * k];
        ctx.setTransform(ratio * k, 0, 0, ratio * k, x * ratio, y * ratio);
        if (turn) {
          ctx.translate(size.w / 2, size.h / 2);
          ctx.rotate(turn);
          ctx.translate(-size.w / 2, -size.h / 2);
        }
        sheet = { x: -x / k, y: -y / k, w: up.w / k, h: up.h / k };
      }
      const age = still ? LONG : item.bornAt === null ? 0 : this.#time - item.bornAt;
      const changed = still ? LONG : this.#time - item.changedAt;
      const m: Moment = { t: this.#time, age, changed, still, small: this.#small.matches, colours: item.colours!, at: item.at, now, into: open?.into ?? 1, out: open?.out ?? 0, sheet };
      item.again = painting.paint(ctx, size, item.laid, m, item.data);
      // Waiting to arrive: the observer will wake it, so it need not run until then.
      if (item.bornAt === null) item.again = false;
      if (up) this.#cover(up, page);
    } catch (err) {
      // One broken drawing leaves its poster's words standing and the others moving.
      item.again = false;
      console.error('now: a drawing failed', err);
    }
    item.dirty = false;
    item.paintedAt = now;
  }

  /** What a cut draws for itself, on top of whatever has been lifted. */
  #cover(s: Spread, page: { ctx: Ctx; ratio: number } | null): void {
    s.dirty = false;
    if (!s.over || !page) return;
    page.ctx.setTransform(page.ratio, 0, 0, page.ratio, 0, 0);
    s.over(page.ctx);
  }

  /** On paper every drawing is there, finished, wherever the page was scrolled to. */
  #print = (): void => {
    for (const item of this.#items.values()) {
      this.#measure(item);
      if (item.size.w && item.size.h) this.#paint(item, performance.now(), true);
      item.dirty = true;
    }
  };
}
