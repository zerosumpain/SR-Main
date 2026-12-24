// What the posters share: the clock, whether the page is held still, the "it
// has just come on screen" helper, and which poster the reader is on. Made by
// Posters.svelte, one per page.
import { getContext, setContext, tick } from 'svelte';
import type { Cuts } from './cuts/choose';
import type { Due } from './cuts/onward';
import type { Pace } from './cuts/tracks';
import { Clock, hasArrived, OPEN_ENOUGH } from './clock';
import { Stack, type Progress } from './stack';

const KEY = Symbol('now-stage');

export interface Arrival {
  /** It is words: it waits for its poster's words to be let in, and not only for the poster to open. */
  words?: boolean;
  /** It is still below the fold: get ready to start from nothing. Not called if it is already in view, or the page is held. */
  wait?: () => void;
  /** It has come on screen, or will never be allowed to move: be finished, by moving if `moving`. */
  go: (moving: boolean) => void;
}

export class Stage {
  /** "Hold still" is on. */
  held = $state(false);
  /** Each poster opens out of the last as the page is scrolled, and what is on it arrives. Off, it scrolls as any page does and only the drawings move. */
  cutting = $state(true);
  /** The clock is running, so a poster may start from nothing. False on the server and without JavaScript. */
  live = $state(false);
  /** Every poster on the page, in order, once it is awake. */
  posters = $state.raw<{ id: string; label: string }[]>([]);
  /** The poster the reader is on. In the middle of a cut, the one with more of the window. */
  index = $state(0);
  /** The same as it is drawn, with the cut under way: 3.5 is half way from the fourth poster to the fifth. For what keeps pace with it. */
  at = $state(0);
  /** The page is about to go on to the next poster by itself. Null when it is not. */
  due = $state.raw<Due | null>(null);
  readonly id = $derived(this.posters[this.index]?.id ?? null);
  #stack: Stack | null = null;
  /** Posters with a cut under way or to come. One that is not here is simply on the page. */
  #open = new WeakMap<Element, Progress>();
  #clock: Clock | null = null;
  #waiting = new Map<Element, Arrival>();
  #seen: IntersectionObserver | null = null;

  constructor(cutting = true) {
    this.cutting = cutting;
  }

  /** The page's clock. In a browser only. */
  get clock(): Clock {
    return (this.#clock ??= new Clock());
  }

  start(root: HTMLElement, sheet: HTMLCanvasElement, cuts: Cuts = {}, pace?: Pace, onward = false): () => void {
    const clock = this.clock;
    const stack = (this.#stack = new Stack(root, {
      progress: (poster, p) => this.#progress(poster, p),
      markIn: (el, dark) => clock.markIn(el, dark),
      sheet: (to) => clock.spread(to && { ...to, canvas: sheet }),
      expect: (poster) => this.#finishWords(poster),
      view: (size) => clock.expect(sheet, size),
      wake: clock.wake,
      current: (i, at) => ([this.index, this.at] = [i, at]),
      due: (due) => (this.due = due),
    }, cuts, pace, onward));
    clock.lead = (dt) => stack.step(dt);
    clock.spare = () => stack.prepare();
    clock.laboured = (heavy) => {
      if (heavy) root.querySelector('[data-leaving]')?.setAttribute('data-laboured', '');
      else for (const el of root.querySelectorAll('[data-laboured]')) el.removeAttribute('data-laboured');
    };
    // After whatever took it away has put something else there.
    clock.lost = () => setTimeout(() => this.#stack?.redo());
    this.posters = this.#stack.posters;
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const follow = () => this.hold(calm.matches);
    follow();
    this.#stack.start();
    this.live = true;
    calm.addEventListener('change', follow);
    const print = () => this.#finishAll();
    addEventListener('beforeprint', print);
    return () => {
      this.#stack?.destroy();
      this.#stack = null;
      calm.removeEventListener('change', follow);
      removeEventListener('beforeprint', print);
      this.#seen?.disconnect();
      this.#waiting.clear();
      this.#clock?.destroy();
      this.#clock = null;
    };
  }

  hold(held: boolean): void {
    this.held = held;
    this.clock.hold(held);
    this.#stack?.allow(!held && this.cutting);
    if (held) this.#finishAll();
  }

  /** Turns the cuts on or off. Asking for them also lets go of a page that is held still. */
  async cut(on: boolean): Promise<void> {
    this.cutting = on;
    // A poster may be a different height without them, and they are measured as they start.
    await tick();
    if (on && this.held) this.hold(false);
    else this.#stack?.allow(on && !this.held);
    if (!on) this.#finishAll();
  }

  /** The theme has changed: every drawing reads its colours again, and a cut under way looks again for what it grows from. */
  recolour(): void {
    this.clock.recolour();
    this.#stack?.redo();
  }

  /** The page does not go on by itself until the reader has scrolled down again. */
  stay(): void {
    this.#stack?.stay();
  }

  /** Goes to a poster by its id. A plain link to #id does the same, and works without JavaScript. */
  jumpTo(id: string): void {
    this.#stack?.jumpTo(id);
  }

  #progress(poster: HTMLElement, p: Progress | null): void {
    const was = this.#open.get(poster);
    if (p) this.#open.set(poster, p);
    else this.#open.delete(poster);
    this.clock.progress(poster, p);
    if (!was) return;
    // Open enough to begin. The observer has long since said that it is in the window, and will not say so again.
    // Words that a cut brings in are finished: a figure on its way to what it is says something untrue until it gets there.
    for (const [el, a] of [...this.#waiting]) if (!ready(was, a) && ready(p, a) && poster.contains(el) && hasArrived(el.getBoundingClientRect(), innerHeight)) this.#go(el, !a.words);
  }
  #shut(el: Element): boolean {
    const poster = el.closest('.poster');
    return !ready((poster && this.#open.get(poster)) ?? null, this.#waiting.get(el));
  }

  #cutting(el: Element): boolean {
    const poster = el.closest('.poster');
    const p = poster && this.#open.get(poster);
    return !!p && (p.into < 1 || p.out > 0);
  }

  /** Tells `a` when `el` comes on screen, once. Returns the teardown. */
  arrival(el: Element, a: Arrival): () => void {
    const box = el.getBoundingClientRect();
    // Already in view when the page wakes up: it has been read, so it stays as it is.
    if (box.top < innerHeight && box.bottom > 0) {
      a.go(false);
      return () => {};
    }
    if (this.held || !this.cutting || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      a.go(false);
      return () => {};
    }
    a.wait?.();
    this.#waiting.set(el, a);
    this.#seen ??= new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting && !this.#shut(e.target) && hasArrived(e.boundingClientRect, innerHeight)) this.#go(e.target, !this.#waiting.get(e.target)?.words || !this.#cutting(e.target));
      },
      { threshold: Array.from({ length: 11 }, (_, i) => i / 10) },
    );
    this.#seen.observe(el);
    return () => this.#drop(el);
  }

  /**
   * `{@attach stage.arrive}` for anything drawn in CSS or SVG: it wears
   * `data-wait` until it comes on screen, so its starting state is one
   * selector and a transition does the rest. Without JavaScript it is never set.
   */
  arrive = (el: Element): (() => void) =>
    this.arrival(el, {
      wait: () => el.setAttribute('data-wait', ''),
      go: () => el.removeAttribute('data-wait'),
    });

  #go(el: Element, moving: boolean): void {
    const a = this.#waiting.get(el);
    this.#drop(el);
    a?.go(moving);
  }
  #drop(el: Element): void {
    this.#waiting.delete(el);
    this.#seen?.unobserve(el);
  }
  /** The words of a poster that a cut is about to bring in. They will not be moving, so they may as well be there now, and not in the middle of it. */
  #finishWords(poster: HTMLElement): void {
    for (const [el, a] of [...this.#waiting]) if (a.words && poster.contains(el)) this.#go(el, false);
  }
  #finishAll(): void {
    for (const el of [...this.#waiting.keys()]) this.#go(el, false);
  }
}

/** Whether a poster this far open is open enough for something on it to arrive. Null is simply on the page. */
const ready = (p: Progress | null, a: Arrival | undefined): boolean => !p || (p.into >= OPEN_ENOUGH && (!a?.words || p.words));

export const provideStage = (cutting = true): Stage => setContext(KEY, new Stage(cutting));
/** The page's stage, or null in a poster rendered on its own. */
export const useStage = (): Stage | null => getContext<Stage | undefined>(KEY) ?? null;
