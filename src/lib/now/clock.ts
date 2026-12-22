/**
 * One clock for every drawing on /now: a single requestAnimationFrame that
 * runs only while something on screen still has to move. It stops for "Hold
 * still", reduced motion, a hidden tab, and a drawing that is off screen or
 * slid under the next poster; it skips frames when drawing is slow; and it
 * hands an off-screen canvas's memory back.
 *
 * A drawing is a `Painting`: plain functions of a size, its data and a
 * `Moment`, so it can be tested without a browser.
 */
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
}
/** true: every frame. 'calm': about 30 a second. false: nothing more until something changes. */
export type Again = boolean | 'calm';
export interface Painting<D, L = null> {
  /** Starts as soon as any of it shows, for one drawing made of several canvases: a slice that waited would not meet its neighbour. */
  atOnce?: boolean;
  /** Works out where things go. Runs on a new size, new data or a new theme, not every frame. */
  lay?: (size: Size, data: D, was: L | null, m: Pick<Moment, 'small' | 'colours'>) => L;
  paint: (ctx: Ctx, size: Size, lay: L, m: Moment, data: D) => Again;
}

export const LONG = 1000;
const CALM_MS = 31;
const SLOW_MS = 14;
/** Most pixels one canvas may hold, so a tall one does not take a phone down. */
const MOST_PIXELS = 7_000_000;

export const ratioFor = (size: Size, dpr: number): number =>
  Math.min(2, Math.max(1, dpr || 1), Math.max(0.5, Math.sqrt(MOST_PIXELS / Math.max(1, size.w * size.h))));

/** Far enough on screen to begin: a quarter of it, or a third of the window for a tall one. */
export const hasArrived = (box: { top: number; bottom: number }, windowHeight: number): boolean => {
  const seen = Math.min(box.bottom, windowHeight) - Math.max(box.top, 0);
  return seen > 0 && seen >= Math.min((box.bottom - box.top) * 0.25, windowHeight * 0.3);
};

/** Every poll brings new objects, most with the same figures in them. Data here is small and plain. */
export const sameData = (a: unknown, b: unknown): boolean => Object.is(a, b) || JSON.stringify(a) === JSON.stringify(b);

interface Item {
  el: HTMLElement;
  canvas: HTMLCanvasElement;
  ctx: Ctx | null;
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
export interface Handle<D> {
  update: (data: D) => void;
  stop: () => void;
}

const THRESHOLDS = Array.from({ length: 21 }, (_, i) => i / 20);

export class Clock {
  #items = new Map<Element, Item>();
  #held = false;
  #raf = 0;
  #time = 0;
  #last: number | null = null;
  /** How long a frame of drawing takes, smoothed, in milliseconds. */
  #cost = 0;
  #skip = false;
  #small: MediaQueryList;
  #seen: IntersectionObserver;
  /** Only for what has not started yet, and with no margin: something small can be all inside the other one's and still be below the window. */
  #born: IntersectionObserver;
  #sized: ResizeObserver;

  constructor() {
    this.#small = matchMedia('(max-width: 820px)');
    this.#seen = new IntersectionObserver((entries) => entries.forEach((e) => this.#onSeen(e)), { rootMargin: '80px 0px', threshold: THRESHOLDS });
    this.#born = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const item = this.#items.get(e.target);
          if (item && e.isIntersecting && (item.painting.atOnce || hasArrived(e.boundingClientRect, innerHeight))) this.#start(item);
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
      el, canvas, data,
      ctx: canvas.getContext('2d'),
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
        this.#sized.unobserve(el);
        this.#seen.unobserve(el);
        this.#born.unobserve(el);
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerdown', move);
        el.removeEventListener('pointerleave', leave);
      },
    };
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
    if (this.#raf || document.hidden) return;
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
      // An off-screen canvas shrinks to nothing: twenty full-size ones is more than a phone will give a page.
      item.canvas.width = item.canvas.height = 0;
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
    if (!this.#held) this.#time += this.#last === null ? 0 : clamp((now - this.#last) / 1000, 0, 0.1);
    this.#last = now;
    this.#skip = this.#cost > SLOW_MS && !this.#skip;
    let more = this.#skip;
    if (!this.#skip) {
      const began = performance.now();
      for (const item of this.#items.values()) if (this.#turn(item, now)) more = true;
      this.#cost = this.#cost * 0.95 + (performance.now() - began) * 0.05;
    }
    if (more) this.#raf = requestAnimationFrame(this.#tick);
  };

  /** Paints one drawing if it is its turn. True if it will need another. */
  #turn(item: Item, now: number): boolean {
    if (!item.on || !item.size.w || !item.size.h) return false;
    if (item.poster?.hasAttribute('data-covered')) return false;
    const moving = !this.#held && item.again !== false;
    if (!item.dirty && !moving) return false;
    if (!item.dirty && item.again === 'calm' && now - item.paintedAt < CALM_MS) return true;
    this.#paint(item, now, this.#held);
    return !this.#held && item.again !== false;
  }

  #paint(item: Item, now: number, still: boolean): void {
    const { ctx, canvas, size, painting } = item;
    if (!ctx) return;
    const ratio = ratioFor(size, devicePixelRatio);
    const w = Math.round(size.w * ratio);
    const h = Math.round(size.h * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    item.colours ??= readPalette(item.el);
    const small = this.#small.matches;
    try {
      if (item.needsLay) {
        item.laid = painting.lay?.(size, item.data, item.laid, { small, colours: item.colours }) ?? null;
        item.needsLay = false;
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, size.w, size.h);
      const age = still ? LONG : item.bornAt === null ? 0 : this.#time - item.bornAt;
      const changed = still ? LONG : this.#time - item.changedAt;
      item.again = painting.paint(ctx, size, item.laid, { t: this.#time, age, changed, still, small, colours: item.colours, at: item.at, now }, item.data);
      // Waiting to arrive: the observer will wake it, so it need not run until then.
      if (item.bornAt === null) item.again = false;
    } catch (err) {
      // One broken drawing leaves its poster's words standing and the others moving.
      item.again = false;
      console.error('now: a drawing failed', err);
    }
    item.dirty = false;
    item.paintedAt = now;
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
