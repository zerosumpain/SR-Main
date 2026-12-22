/**
 * Posters that slide over each other on a wide screen. Each is pinned under
 * the site bar while the next one comes up over it.
 *
 * A pinned poster that is out of sight still counts as on screen to the
 * browser, which breaks tabbing backwards, links to a poster and find in page.
 * So a poster is pinned only while some of it can be seen and for a little
 * after; then it is let go and lies where the page says it does. Letting go
 * moves nothing else, because pinning never took it out of the page's flow.
 */
const WIDE = '(min-width: 821px) and (min-height: 640px) and (prefers-reduced-motion: no-preference)';
/** How far past covered a poster has to be before it is let go, so a small scroll back up never shows the join. */
const SLACK = 500;

export interface StackState {
  pinned: boolean;
  covered: boolean;
}
/** `nextTop` is where the next poster lies in the page, not where it is pinned. */
export const stackState = (nextTop: number | null, bar: number): StackState => ({
  covered: nextTop !== null && nextTop <= bar,
  pinned: nextTop === null || nextTop > bar - SLACK,
});

/** Where a poster is pinned: under the bar, or with its foot on the window's foot if it is taller than the window. */
export const pinTop = (posterHeight: number, windowHeight: number, bar: number): number => Math.min(bar, windowHeight - posterHeight);

/** The scroll position that shows something inside a covered poster: nearest its middle, without the next one coming up. */
export function scrollToShow(o: { posterTop: number; posterHeight: number; inside: number; windowHeight: number; bar: number }): number {
  const first = o.posterTop - o.bar;
  const last = Math.max(first, o.posterTop + o.posterHeight - o.windowHeight);
  return Math.min(last, Math.max(first, o.posterTop + o.inside - o.windowHeight * 0.4));
}

/** Runs the stack on a container of `.at` + `.poster` pairs. Returns the teardown. */
export function stack(root: HTMLElement): () => void {
  const wide = matchMedia(WIDE);
  const pairs = [...root.querySelectorAll<HTMLElement>(':scope > .poster')].map((poster) => ({ poster, at: poster.previousElementSibling as HTMLElement }));
  const bar = () => parseFloat(getComputedStyle(root).getPropertyValue('--site-nav-height')) || 48;
  let raf = 0;
  let barHeight = bar();

  const settle = () => {
    raf = 0;
    if (!wide.matches) return;
    const tops = pairs.map((p) => p.at.getBoundingClientRect().top);
    pairs.forEach(({ poster }, i) => {
      const s = stackState(tops[i + 1] ?? null, barHeight);
      poster.toggleAttribute('data-pinned', s.pinned);
      poster.toggleAttribute('data-covered', s.covered);
    });
  };
  const soon = () => {
    raf ||= requestAnimationFrame(settle);
  };
  const measure = () => {
    barHeight = bar();
    for (const { poster } of pairs) {
      if (wide.matches) poster.style.setProperty('--pin', `${pinTop(poster.offsetHeight, innerHeight, barHeight)}px`);
      else {
        poster.removeAttribute('data-pinned');
        poster.removeAttribute('data-covered');
      }
    }
    soon();
  };
  let settling = 0;
  /** Calls `then` once the page has stopped scrolling, or after `most` frames whatever it is doing. */
  const onceSettled = (then: () => void, most = 60) => {
    cancelAnimationFrame(settling);
    let [was, quiet, left] = [scrollY, 0, most];
    const look = () => {
      quiet = scrollY === was ? quiet + 1 : 0;
      was = scrollY;
      if (quiet >= 2 || --left <= 0) then();
      else settling = requestAnimationFrame(look);
    };
    settling = requestAnimationFrame(look);
  };
  // The browser scrolls to what has just been tabbed to, but only until it is in the window: the next
  // poster may be lying over it, or this one may be pinned again further down by the time it gets there.
  // So let it finish, then look. The same going forwards and backwards.
  const onFocus = (e: FocusEvent) => {
    const target = e.target as HTMLElement;
    const pair = pairs.find((p) => p.poster.contains(target));
    const next = pair && pairs[pairs.indexOf(pair) + 1];
    if (!wide.matches || !pair || !next) return;
    onceSettled(() => {
      if (document.activeElement !== target) return;
      settle();
      const box = target.getBoundingClientRect();
      if (box.top >= barHeight && box.bottom <= Math.min(innerHeight, next.at.getBoundingClientRect().top)) return;
      scrollTo({
        behavior: 'instant',
        top: scrollToShow({
          posterTop: pair.at.getBoundingClientRect().top + scrollY,
          posterHeight: pair.poster.offsetHeight,
          inside: box.top - pair.poster.getBoundingClientRect().top + box.height / 2,
          windowHeight: innerHeight,
          bar: barHeight,
        }),
      });
    });
  };

  const sized = new ResizeObserver(measure);
  for (const { poster } of pairs) sized.observe(poster);
  addEventListener('scroll', soon, { passive: true });
  addEventListener('resize', measure);
  wide.addEventListener('change', measure);
  root.addEventListener('focusin', onFocus);
  measure();
  return () => {
    cancelAnimationFrame(raf);
    cancelAnimationFrame(settling);
    sized.disconnect();
    removeEventListener('scroll', soon);
    removeEventListener('resize', measure);
    wide.removeEventListener('change', measure);
    root.removeEventListener('focusin', onFocus);
  };
}
