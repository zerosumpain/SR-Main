// The one poll behind /now and the landing strip: every 30 seconds while the
// tab is on screen, not at all while it is hidden. A failed poll keeps the
// last figures rather than blanking them.
import type { NowFigures } from './now';

const EVERY_MS = 30_000;

export class NowLive {
  figures = $state.raw<NowFigures | null>(null);
  /** The wait for the next check: when it began (performance.now) and how long it is. Null while asking, or hidden. */
  next = $state.raw<{ from: number; ms: number } | null>(null);

  /** Starts polling. Returns the teardown, to hand straight back from onMount. */
  start({ immediately = false } = {}): () => void {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const wait = () => {
      if (timer) clearTimeout(timer);
      timer = stopped || document.hidden ? null : setTimeout(read, EVERY_MS);
      this.next = timer ? { from: performance.now(), ms: EVERY_MS } : null;
    };
    const read = async () => {
      try {
        const res = await fetch('/api/now');
        if (res.ok && !stopped) this.figures = await res.json();
      } catch {
        /* keep the last figures */
      }
      wait();
    };
    const onVisibility = () => (document.hidden ? wait() : void read());
    document.addEventListener('visibilitychange', onVisibility);
    if (immediately) void read();
    else wait();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }
}
