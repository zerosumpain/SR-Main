// What the posters share: the clock, whether the page is held still, and the
// "it has just come on screen" helper. Made by Posters.svelte, one per page.
import { getContext, setContext } from 'svelte';
import { Clock, hasArrived } from './clock';

const KEY = Symbol('now-stage');

export interface Arrival {
  /** It is still below the fold: get ready to start from nothing. Not called if it is already in view, or the page is held. */
  wait?: () => void;
  /** It has come on screen, or will never be allowed to move: be finished, by moving if `moving`. */
  go: (moving: boolean) => void;
}

export class Stage {
  /** "Hold still" is on. */
  held = $state(false);
  /** The clock is running, so a poster may start from nothing. False on the server and without JavaScript. */
  live = $state(false);
  #clock: Clock | null = null;
  #waiting = new Map<Element, Arrival>();
  #seen: IntersectionObserver | null = null;

  /** The page's clock. In a browser only. */
  get clock(): Clock {
    return (this.#clock ??= new Clock());
  }

  start(): () => void {
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const follow = () => this.hold(calm.matches);
    follow();
    this.live = true;
    calm.addEventListener('change', follow);
    const print = () => this.#finishAll();
    addEventListener('beforeprint', print);
    return () => {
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
    if (held) this.#finishAll();
  }

  /** Tells `a` when `el` comes on screen, once. Returns the teardown. */
  arrival(el: Element, a: Arrival): () => void {
    const box = el.getBoundingClientRect();
    // Already in view when the page wakes up: it has been read, so it stays as it is.
    if (box.top < innerHeight && box.bottom > 0) {
      a.go(false);
      return () => {};
    }
    if (this.held || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      a.go(false);
      return () => {};
    }
    a.wait?.();
    this.#waiting.set(el, a);
    this.#seen ??= new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting && hasArrived(e.boundingClientRect, innerHeight)) this.#go(e.target, true);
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
  #finishAll(): void {
    for (const el of [...this.#waiting.keys()]) this.#go(el, false);
  }
}

export const provideStage = (): Stage => setContext(KEY, new Stage());
/** The page's stage, or null in a poster rendered on its own. */
export const useStage = (): Stage | null => getContext<Stage | undefined>(KEY) ?? null;
