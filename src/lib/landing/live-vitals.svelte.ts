// live-vitals.svelte.ts — the landing page's one poll of /api/landing/vitals.
//
// Lifted out of the old vitals rail so the hero sentence and the grid
// below it read the same payload instead of polling twice. It asks once a
// minute, and not at all in a hidden tab. Nothing in it says what the builder is
// doing now, because that says when he is at the keyboard.

export interface LandingVitals {
  builder: {
    shippedCount: number;
    lastShippedTitle: string | null;
    lastShippedHref: string | null;
  };
  daydream?: { lastRunAt: string | null; nextRunAt: string | null; paused: boolean };
  generatedAt: string;
}

export class LiveVitals {
  v = $state<LandingVitals | null>(null);
  /** Wall clock for relative strings ("next think in 12 minutes"), re-ticked without a fetch. */
  now = $state(Date.now());

  /** Starts polling. Returns the teardown, so it can be handed straight back from onMount. */
  start(): () => void {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedule = () => {
      if (stopped || document.hidden) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(poll, 60_000);
    };
    const poll = async () => {
      try {
        const r = await fetch('/api/landing/vitals');
        if (r.ok) this.v = await r.json();
      } catch {
        /* keep last-known; the landing page never errors on a reading */
      } finally {
        schedule();
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        if (timer) clearTimeout(timer);
        timer = null;
      } else {
        void poll();
      }
    };

    void poll();
    document.addEventListener('visibilitychange', onVisibility);
    const tick = setInterval(() => (this.now = Date.now()), 30_000);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(tick);
    };
  }
}
