/**
 * Runs the cuts on a wall of posters. The page is laid out in CSS (Posters and
 * Track): a poster stands still in its track while the next one, already in
 * place on top of it, opens. This measures where that happens, when something
 * changes size. A scroll only says how far things should have got; the clock's
 * frame then takes the drawing some of the way there (./cuts/glide) and writes a
 * clip, some transforms and a number. Neither asks the browser for a layout,
 * except once as a cut begins, to find what it grows from.
 *
 * Only the reader's own scrolling is followed softly. A link, the rail, Tab,
 * find in page, Back or a change of shape lands with everything in its place.
 *
 * With the cuts off (no JavaScript, "Hold still", reduced motion, a very short
 * window, paper) the posters are a plain page, and switching either way keeps
 * the reader on the poster they were reading.
 *
 * A poster that is wholly out of sight is also moved out of the window: see
 * ./cuts/found.
 */
import { cutFor, type Cuts } from './cuts/choose';
import { wordsAt } from './cuts/cut';
import { landed, shiftsFor } from './cuts/found';
import { Glide, limits, wantedAt } from './cuts/glide';
import { Onward, type Due } from './cuts/onward';
import { endOf, layer, Running, type Part, type Props } from './cuts/running';
import { boxesFor, foots, landing, layStops, placeAt, plainPlace, plainY, showInside, STEADY, topPlace, whereAt, yOf, type Pace, type Place, type Stop } from './cuts/tracks';
import { clamp } from './maths';

/** A window lower than this is mostly poster scrolling through, with no room for a cut. */
const FITS = '(min-height: 480px)';
const CALM = '(prefers-reduced-motion: reduce)';
/** This long without a scroll event, in milliseconds, and the page may have stopped. */
const PAUSE = 150;
const SAVED = 'posters:stood';

/** What a poster's drawings need to know. Both are 0 to 1. */
export interface Progress {
  /** How far the cut into this poster has got: 1 once it is all there. */
  into: number;
  /** How far the cut out of it has got: 1 once it is covered. */
  out: number;
  /** In sight, or the next to be: have it painted. */
  near: boolean;
  /** Its words can be seen, if only just. */
  words: boolean;
}
export interface StackHooks extends Pick<Props, 'markIn' | 'sheet'> {
  progress: (poster: HTMLElement, p: Progress | null) => void;
  /** This poster comes next: have its words as they will be when a cut lets them in. */
  expect: (poster: HTMLElement) => void;
  /** How big the view is, when it has been measured. */
  view: (size: { w: number; h: number }) => void;
  /** Something has further to go: call `step` in the next frame, before anything is painted. */
  wake: () => void;
  /** The poster the reader is on, and how far along the row of them the drawing has got: 3.5 is half way through the cut out of the fourth. */
  current: (i: number, at: number) => void;
  /** The page is about to go on by itself (./cuts/onward), or null: it is not, or is on its way. */
  due: (due: Due | null) => void;
}
export class Stack {
  #root: HTMLElement;
  #hooks: StackHooks;
  #parts: Part[];
  #stops: Stop[] = [];
  /** Where the posters start on the plain page. */
  #tops: number[] = [];
  #on = false;
  #cuts: Cuts;
  #allowed = true;
  #view = { w: 0, h: 0 };
  #bar = 48;
  #running: Running | null = null;
  /** Which poster it is out of. */
  #leaving = -1;
  /** The cut that comes next, looked at while the page rests. */
  #ready: { i: number; running: Running | null } | null = null;
  /** The poster that has the next one lying behind it (#slip). */
  #over: number | null = null;
  /** The cuts that have been painted, in sight or out of it. */
  #met = new Set<number>();
  #glide: Glide;
  #pace: Pace;
  /** Until then nothing glides: something else than the reader's own hand is moving the page. */
  #jumping = 0;
  /** Which posters are in sight, as they were last moved out of the way for. */
  #sight = '';
  #last: Progress[] = [];
  /** The scroll position last drawn. The page may change shape under it before the next scroll. */
  #wasY = scrollY;
  #touched = 0;
  #movedAt = 0;
  /** The movement under way: where it began, and whether the reader or this page began it. Null once the page has stood still. */
  #journey: { from: number; ours: boolean } | null = null;
  /** The last one, if it was not the reader's: the browser's own smooth scroll can pause for breath on a busy computer. */
  #before = { from: 0, until: 0 };
  /** The place the page was opened at, until the reader does something. */
  #aim: Place | null = null;
  /** This page's entry in the browser's history. */
  #entry = entry();
  /** Dragging the scrollbar sends no events, but the pointer was last seen on its way there. */
  #onScrollbar = false;
  #raf = 0;
  /** Only on a page that asks for it. */
  #onward: Onward | null;
  #going = 0;
  #wentAt = 0;
  /** A finger is on the glass, moving or not. */
  #finger = false;
  #landing: ReturnType<typeof setTimeout> | undefined;
  #calming: ReturnType<typeof setTimeout> | undefined;
  #off = new AbortController();
  #sized: ResizeObserver;
  #media = [matchMedia(FITS), matchMedia(CALM)];

  constructor(root: HTMLElement, hooks: StackHooks, cuts: Cuts = {}, pace: Pace = STEADY, onward = false) {
    this.#root = root;
    // In a frame the page around it does the moving.
    this.#onward = onward && parent === window ? new Onward() : null;
    this.#pace = matchMedia('(pointer: coarse)').matches ? STEADY : pace;
    this.#glide = new Glide(this.#pace);
    this.#cuts = cuts;
    this.#hooks = hooks;
    this.#parts = [...root.querySelectorAll<HTMLElement>(':scope > .track')].map((track) => {
      const id = track.querySelector('.at')!.id;
      const poster = track.querySelector<HTMLElement>('.poster')!;
      return { id, track, hold: track.querySelector<HTMLElement>('.hold')!, cutout: track.querySelector<HTMLElement>('.cutout') ?? poster, poster };
    });
    this.#sized = new ResizeObserver(this.#resized);
    const signal = this.#off.signal;
    const passive = { signal, passive: true };
    const touch = () => {
      this.#touched = performance.now();
      this.#aim = null;
      if (this.#journey) this.#journey.ours = true;
    };
    addEventListener('scroll', this.#scrolled, passive);
    for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown', 'popstate', 'hashchange']) addEventListener(type, touch, passive);
    // The reader's hand is on it again.
    for (const type of ['wheel', 'touchmove', 'keydown']) addEventListener(type, () => (this.#jumping = 0), passive);
    for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown'])
      addEventListener(type, (e) => {
        // Its own button stops it when the press is over: gone any sooner, the press would land on what is behind it.
        if (!(e.target as Element | null)?.closest?.('[data-stay]')) this.stay();
      }, passive);
    for (const type of ['touchstart', 'touchend', 'touchcancel']) addEventListener(type, (e) => (this.#finger = (e as TouchEvent).touches.length > 0), passive);
    const point = (e: PointerEvent) => {
      this.#onScrollbar = e.clientX > document.documentElement.clientWidth - 24;
      if (this.#onScrollbar) this.#aim = null;
    };
    addEventListener('pointermove', point, passive);
    addEventListener('resize', this.#resized, { signal });
    for (const m of this.#media) m.addEventListener('change', () => this.#settle(), { signal });
    addEventListener('pagehide', this.#save, { signal });
    root.addEventListener('focusin', this.#focused, { signal });
    addEventListener('popstate', () => this.#straight(), { signal });
    // Following a link to a poster makes a new entry; the router writes it just after this.
    addEventListener('hashchange', () => setTimeout(() => (this.#entry = entry())), { signal });
    addEventListener('click', this.#clicked, { signal, capture: true });
  }

  get posters(): { id: string; label: string }[] {
    return this.#parts.map(({ id, poster }) => ({ id, label: (poster.querySelector('h1, h2')?.textContent ?? id).trim() }));
  }

  start(): void {
    const saved = this.#saved();
    // The router is about to put a returning reader back, however slowly, and that is not the browser finding something.
    this.#touched = performance.now() + 2000;
    this.#straight(2000);
    this.#settle();
    // Back at a place, or opened at a poster's address. The router and the browser will both try to go to where
    // that was before the page took its last shape, so it is held to until the reader does something.
    const i = this.#parts.findIndex((p) => p.id === location.hash.slice(1));
    this.#aim = saved ?? (i >= 0 && !returning() ? topPlace(i) : null);
    setTimeout(() => (this.#aim = null), 3000);
    this.#hitAim();
    this.#sized.observe(document.body);
    for (const { poster } of this.#parts) this.#sized.observe(poster);
  }

  destroy(): void {
    // Left for another page of the site, which has already taken its place in the history.
    const place = this.#on ? placeAt(this.#wasY, this.#stops) : null;
    if (place) LEFT.set(this.#entry, place);
    this.#off.abort();
    this.#sized.disconnect();
    cancelAnimationFrame(this.#raf);
    this.stay();
    clearTimeout(this.#landing);
    this.#smoothly();
  }

  /** Cuts, or the plain page. The reader stays where they are. */
  allow(on: boolean): void {
    this.#allowed = on;
    this.#settle();
  }

  /** The page goes nowhere by itself until the reader has scrolled down again. */
  stay(): void {
    if (!this.#onward?.on) return;
    this.#onward.stop();
    this.#go();
  }
  /** The reader scrolled this far. */
  #carryOn(by: number): void {
    this.#onward!.scrolled(by > 0);
    this.#go();
  }
  /**
   * A clock of its own. The drawings' one sleeps, and gets the next cut ready
   * only in a frame with nothing to do. A hidden tab has no frames, so nobody
   * comes back to find the page has gone on without them.
   */
  #go = (now?: number): void => {
    cancelAnimationFrame(this.#going);
    this.#going = 0;
    const onward = this.#onward!;
    if (now !== undefined) {
      const dt = this.#wentAt ? clamp((now - this.#wentAt) / 1000, 0, 0.25) : 0;
      const last = this.#stops.at(-1);
      const end = last ? Math.min(foots(last) + this.#view.h, document.documentElement.scrollHeight - innerHeight) : 0;
      const y = onward.step(this.#finger ? 0 : dt, scrollY, this.#on ? this.#stops : [], this.#view.h, end, Number.isInteger(this.#glide.at));
      if (y !== null && Math.abs(y - scrollY) > 0.25) this.#carry(y);
    }
    this.#wentAt = now ?? 0;
    this.#hooks.due(onward.due);
    if (onward.on) this.#going = requestAnimationFrame(this.#go);
  };
  /** Moves the page as the reader's own scroll would, so that it is drawn as softly. */
  #carry(y: number): void {
    this.#jumping = 0;
    this.#touched = performance.now();
    if (this.#journey) this.#journey.ours = true;
    scrollTo({ top: y, behavior: 'instant' });
    this.#wasY = scrollY;
    this.#hooks.wake();
  }

  jumpTo(id: string): void {
    const i = this.#parts.findIndex((p) => p.id === id);
    if (i < 0) return;
    const y = this.#on ? this.#stops[i].at : this.#tops[i];
    this.#goTo(Math.ceil(y));
  }

  /** A plain link to a poster lands there too. The browser still does the going. */
  #clicked = (e: MouseEvent): void => {
    if ((e.target as Element).closest?.('a')?.hash) this.#straight();
  };
  /** The site scrolls smoothly. For a moment it goes straight there: Back, or a link down the page, would run every cut in a second. */
  #straight(ms = 500): void {
    this.#jumping = performance.now() + ms;
    document.documentElement.style.scrollBehavior = 'auto';
    clearTimeout(this.#calming);
    this.#calming = setTimeout(this.#smoothly, ms);
  }
  #smoothly = (): void => {
    clearTimeout(this.#calming);
    document.documentElement.style.scrollBehavior = '';
  };

  /** Puts the page in the right mode and measures it, keeping the reader's place. */
  #settle(): void {
    const place = this.#read();
    const on = this.#allowed && this.#media[0].matches && !this.#media[1].matches && this.#parts.length > 1;
    if (on !== this.#on) {
      this.#drop();
      this.#on = on;
      this.#root.toggleAttribute('data-cuts', on);
      if (!on) this.#clear();
    }
    this.#measure();
    if (place) this.#goTo(on ? yOf(place, this.#stops) : plainY(place, this.#tops));
    this.#land();
  }

  /** The theme has changed, or part of a cut has gone from under it: it is set up again where it stands. */
  redo(): void {
    this.#forget();
    this.#drop();
    this.#draw();
  }

  /** Where the reader is, by the measurements the page was last drawn with. */
  #read(): Place | null {
    if (!this.#stops.length && !this.#tops.length) this.#measure();
    // At the very top of the page is where it stays, whatever opens above the cover.
    if (this.#wasY < 2) return null;
    return this.#on ? placeAt(this.#wasY, this.#stops) : plainPlace(this.#wasY, this.#tops, this.#view.h);
  }

  #resized = (): void => {
    // Scrolled in the same frame, and the browser has not said so yet: that is where the reader is, by the old measurements.
    // Unless the page has just become too short for that, and it is the browser that moved it.
    if (this.#on && !this.#aim && scrollY + innerHeight < document.documentElement.scrollHeight - 1) this.#wasY = scrollY;
    const shape = () => JSON.stringify([this.#stops, this.#tops, this.#view]);
    const was = shape();
    const place = this.#aim ?? this.#read();
    const first = () => (this.#on ? this.#stops[0]?.at : this.#tops[0]) ?? 0;
    const above = this.#wasY >= 2 && this.#wasY < first() - 1;
    this.#measure();
    if (was === shape()) return;
    this.#drop();
    if (place) this.#goTo(this.#on ? yOf(place, this.#stops) : plainY(place, this.#tops));
    // What the reader was in the middle of, above the cover, has folded up. The cover is the next thing they should see.
    else if (above && scrollY > first()) this.#goTo(first());
    this.#land();
    // Measuring has changed the height of the page, which this must not be told of in the same breath: the browser calls that a loop.
    this.#sized.unobserve(document.body);
    requestAnimationFrame(() => !this.#off.signal.aborted && this.#sized.observe(document.body));
  };

  #measure(): void {
    this.#forget();
    this.#bar = parseFloat(getComputedStyle(this.#root).getPropertyValue('--site-nav-height')) || 48;
    const box = this.#root.getBoundingClientRect();
    // The largest the window gets, so a phone's address bar coming and going changes nothing.
    const h = this.#root.querySelector<HTMLElement>(':scope > .sheet')?.offsetHeight || innerHeight - this.#bar;
    this.#view = { w: box.width, h };
    this.#hooks.view(this.#view);
    if (!this.#on) {
      this.#stops = [];
      this.#tops = this.#parts.map((p) => p.track.getBoundingClientRect().top + scrollY - this.#bar);
      return;
    }
    const heights = this.#parts.map((p) => p.poster.getBoundingClientRect().height);
    // By the cut that is listed, even while the source is quiet and another is used: a poll must not change the length of the page.
    const ends = this.#parts.map(endOf);
    const lengths = this.#parts.map((_, i) => (this.#parts[i + 1] ? (cutFor({ ...ends[i], quiet: false }, ends[i + 1], this.#cuts).length ?? 1) : 0));
    this.#stops = layStops(box.top + scrollY - this.#bar, h, heights, lengths, this.#pace);
    boxesFor(this.#stops, h).forEach((b, i) => {
      const { style } = this.#parts[i].track;
      for (const [k, v] of Object.entries({ ...b, over: this.#stops[i].over })) style.setProperty(`--t-${k}`, `${v}px`);
    });
    this.#sight = '';
    this.#tops = [];
  }

  #scrolled = (): void => {
    const y = scrollY;
    const now = performance.now();
    // One movement is every scroll event until the page has stopped; whose it is, is decided as it starts.
    const mine = now - this.#touched < 1000 || this.#onScrollbar;
    const { from, ours } = (this.#journey ??= { from: !mine && now < this.#before.until ? this.#before.from : this.#wasY, ours: mine });
    this.#movedAt = now;
    // Nought if it was this page that moved it: that has been taken in already.
    const by = y - this.#wasY;
    this.#wasY = y;
    if (this.#onward && Math.abs(by) > 1) {
      if (ours && now > this.#jumping && this.#on && !this.#aim) this.#carryOn(by);
      else this.stay();
    }
    if (ours && now > this.#jumping && this.#on) this.#hooks.wake();
    else this.#land();
    if (this.#aim) this.#hitAim();
    this.#whenStill(() => {
      this.#journey = null;
      if (!ours) this.#before = { from, until: performance.now() + 1000 };
      // In a frame the page around it does the moving: the design studio keeps two previews in step.
      if (!this.#on || this.#aim || ours || parent !== window || Math.abs(y - from) < this.#view.h * 0.3) return;
      // The page moved a long way and nobody touched it: the browser has found something and gone to it.
      if (this.#stops.some((s) => Math.abs(s.at - y) < 3)) return;
      const to = landed(from, y, this.#stops, this.#view.h, this.#bar, innerHeight);
      if (to === null) return;
      this.#before.until = 0;
      this.#goTo(to);
    });
  };
  /** Once the page has stopped. A slow frame in the middle of a smooth scroll is not a stop, so it has to stand still for two. */
  #whenStill(then: () => void): void {
    clearTimeout(this.#landing);
    this.#landing = setTimeout(() => {
      const moved = this.#movedAt;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          // Any scroll since then has asked again for itself.
          if (!this.#off.signal.aborted && this.#movedAt === moved && scrollY === this.#wasY) then();
        }),
      );
    }, PAUSE);
  }
  #hitAim(): void {
    if (!this.#aim) return;
    const y = this.#on ? yOf(this.#aim, this.#stops) : plainY(this.#aim, this.#tops);
    // No further than the page goes: it may still be growing.
    if (Math.abs(scrollY - Math.min(y, document.documentElement.scrollHeight - innerHeight)) > 2) this.#goTo(y);
  }

  /** Moves the page there and then, and draws it: the browser's own scroll event comes a frame later. */
  #goTo(y: number): void {
    if (Math.abs(scrollY - y) > 0.5) {
      this.#touched = performance.now();
      if (this.#journey) this.#journey.ours = true;
      scrollTo({ top: Math.round(y), behavior: 'instant' });
    }
    this.#land();
  }
  /** Everything where the scroll says, with nothing left to glide. */
  #land(): void {
    this.#wasY = scrollY;
    this.#glide.jump(wantedAt(this.#wasY, this.#stops));
    this.#draw();
  }
  /** One frame of the glide. True until it is there. */
  step(dt: number): boolean {
    if (!this.#on || this.#off.signal.aborted) return false;
    const [y, was] = [this.#wasY, this.#glide.at];
    const more = this.#glide.step(wantedAt(y, this.#stops), limits(y, this.#stops), dt);
    if (more || this.#glide.at !== was) this.#draw();
    return more;
  }

  /** Some of the work of the next cut, for a frame in which nothing else happens. True if there is more. */
  prepare(): boolean {
    const i = this.#glide.at;
    if (!this.#on || this.#running || !this.#last.length || !Number.isInteger(i) || !this.#parts[i + 1]) return false;
    if (this.#ready?.i !== i) {
      this.#ready = { i, running: null };
      this.#hooks.expect(this.#parts[i + 1].poster);
      return true;
    }
    const first = !this.#met.has(i);
    const running = (this.#ready.running ??= this.#look(i));
    if (running.prepare(first)) {
      this.#slip(i);
      return true;
    }
    this.#met.add(i);
    this.#slip(null);
    return false;
  }
  /**
   * For a few frames the next poster lies behind the one at rest, where nobody can see it. The browser then draws
   * all of it, and not in the frame in which the cut begins. Not for longer: see ./cuts/found.
   */
  #slip(over: number | null): void {
    if (over === this.#over) return;
    if (this.#over !== null) this.#parts[this.#over].hold.style.zIndex = '';
    if (over !== null) {
      this.#parts[over].hold.style.zIndex = '1';
      this.#parts[over + 1].cutout.style.transform = '';
    }
    this.#sight = '';
    this.#over = over;
    if (over === null && this.#on && this.#stops.length) this.#aside(Math.floor(this.#glide.at), Math.ceil(this.#glide.at));
  }
  #forget(): void {
    this.#slip(null);
    this.#ready = null;
  }

  #draw(): void {
    const y = this.#wasY;
    if (!this.#on) {
      const on = plainPlace(y, this.#tops, this.#view.h)?.i ?? 0;
      this.#hooks.current(on, on);
      return;
    }
    const i = Math.min(Math.floor(this.#glide.at), this.#stops.length - 1);
    const p = this.#pace.soft ? landing(this.#glide.at - i) : this.#glide.at - i;
    const s = this.#stops[i];
    if (!p || this.#leaving !== i || this.#running?.broken) this.#drop();
    if (p || this.#over !== i) this.#slip(null);
    if (this.#over === null) this.#aside(i, p ? i + 1 : i);
    if (p && !this.#running) [this.#running, this.#leaving] = [this.#begin(i), i];
    const words = wordsAt(p, this.#running?.cut.words);
    // The next one is got ready as soon as this one is there: a poster holds still for long enough to do it a little at a time.
    const back = y < s.at + this.#view.h * 0.3;
    this.#parts.forEach(({ poster }, j) => {
      const next: Progress = {
        into: j <= i ? 1 : j === i + 1 ? p : 0,
        out: j < i ? 1 : j === i ? p : 0,
        near: j === i || j === i + 1 || (j === i - 1 && back),
        words: j === i ? words.out > 0 : j === i + 1 && words.in > 0,
      };
      const was = this.#last[j];
      if (was && was.into === next.into && was.out === next.out && was.near === next.near && was.words === next.words) return;
      if (was?.near && !next.near) layer(poster, null);
      this.#last[j] = next;
      poster.toggleAttribute('data-shut', next.into <= 0);
      poster.toggleAttribute('data-covered', next.out >= 1);
      this.#hooks.progress(poster, next);
    });
    this.#running?.show(p);
    this.#hooks.current(p < 0.5 ? i : i + 1, i + p);
  }

  /** Moves every poster that is out of sight out of the way. */
  #aside(a: number, b: number): void {
    if (this.#sight === `${a} ${b}`) return;
    this.#sight = `${a} ${b}`;
    shiftsFor(a, b, this.#stops, this.#view.h, this.#bar).forEach((by, j) => (this.#parts[j].cutout.style.transform = by ? `translateY(${by}px)` : ''));
  }

  /** The one place a scroll may read the layout, once a cut. */
  #begin(i: number): Running {
    // It may have been in the middle of a trial.
    this.#hooks.sheet(null);
    const running = this.#look(i);
    running.begin(this.#ready?.i === i ? this.#ready.running : null);
    this.#met.add(i);
    return running;
  }
  #look(i: number): Running {
    const { markIn, sheet } = this.#hooks;
    return new Running(this.#parts[i], this.#parts[i + 1], { cuts: this.#cuts, root: this.#root, view: this.#view, up: this.#stops[i].over, markIn, sheet });
  }

  /** Ends the cut in hand, leaving nothing of it behind. */
  #drop(): void {
    this.#running?.end();
    this.#running = null;
    this.#leaving = -1;
  }

  #clear(): void {
    this.#last = [];
    this.#sight = '';
    for (const { poster, cutout, track } of this.#parts) {
      for (const a of ['data-shut', 'data-covered']) poster.removeAttribute(a);
      for (const v of ['before', 'after', 'mark', 'pull', 'over']) track.style.removeProperty(`--t-${v}`);
      cutout.style.transform = '';
      layer(poster, null);
      this.#hooks.progress(poster, null);
    }
  }

  /** Tabbed to: the browser has brought it into the window, but its poster may be shut, or half cut away. */
  #focused = (e: FocusEvent): void => {
    const target = e.target as HTMLElement;
    const i = this.#parts.findIndex((p) => p.poster.contains(target));
    if (!this.#on || i < 0 || !target.matches(':focus-visible')) return;
    this.#straight();
    this.#land();
    cancelAnimationFrame(this.#raf);
    let [was, quiet, left] = [-1, 0, 60];
    const look = () => {
      if (document.activeElement !== target || !this.#on) return;
      this.#bringUp(target, i);
      // The browser may still be on its way there, smoothly.
      quiet = scrollY === was ? quiet + 1 : 0;
      was = scrollY;
      if (quiet < 3 && --left > 0) this.#raf = requestAnimationFrame(look);
    };
    this.#raf = requestAnimationFrame(look);
  };
  #bringUp(target: HTMLElement, i: number): void {
    const s = this.#stops[i];
    const { i: at, p } = whereAt(scrollY, this.#stops);
    const box = target.getBoundingClientRect();
    if (at === i && p === 0 && scrollY >= s.at - 1 && box.top >= this.#bar && box.bottom <= innerHeight) return;
    if (i === 0 && scrollY < s.at && box.top >= this.#bar && box.bottom <= innerHeight) return;
    this.#goTo(showInside(s, box.top - this.#parts[i].poster.getBoundingClientRect().top + box.height / 2, this.#view.h));
  }

  /** The browser and the router remember a scroll position, but put it back before the page is this shape. So the place is kept too. */
  #save = (): void => {
    try {
      const place = this.#on ? placeAt(scrollY, this.#stops) : null;
      if (place) sessionStorage.setItem(SAVED, JSON.stringify({ entry: this.#entry, place }));
      else sessionStorage.removeItem(SAVED);
    } catch {
      // Storage may be shut. The reader is then a poster or two out after a reload.
    }
  };
  #saved(): Place | null {
    const left = LEFT.get(this.#entry);
    if (left) return left;
    try {
      const { entry: was, place } = JSON.parse(sessionStorage.getItem(SAVED) ?? '{}');
      sessionStorage.removeItem(SAVED);
      return place && was === this.#entry && returning() ? place : null;
    } catch {
      return null;
    }
  }
}
/** The page was opened by a reload, or by Back or Forward from another site. */
const returning = (): boolean => /reload|back_forward/.test((performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type ?? '');
/** Where the reader was on each visit, while they are on this site. */
const LEFT = new Map<string, Place>();
const entry = (): string => `${location.pathname} ${history.state?.['sveltekit:history'] ?? ''}`;
