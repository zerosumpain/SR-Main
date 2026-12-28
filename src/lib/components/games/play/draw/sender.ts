// The drawer's line to the server: a queue of ink, undo and clear, sent one at
// a time and in order while the finger is still down. Points for one stroke
// join up while they wait, so a slow connection sends bigger pieces, never
// more requests; a failed send is kept and tried again, so a drawing is never
// left with a hole in it. Plain fields, nothing reactive (svelte5-pitfalls §1).

import type { Color, Width } from '$lib/games/draw-guess';

/** Between sends: about seven a second, inside the 8/s the app's own lane allows. */
export const SEND_GAP_MS = 140;
/** Points in one post (the rules' `MAX_POST_POINTS`). */
export const POST_POINTS = 300;
/** While a finger moves, a point at most this often: a 100 s drawing stays under the rules' 5000. */
export const POINT_GAP_MS = 24;
const RETRY_MS = [300, 700, 1500, 3000];

type Op =
  | { action: 'stroke'; id: number; color: Color; width: Width; points: [number, number][] }
  | { action: 'undo' }
  | { action: 'clear' };

export interface SenderHooks {
  /** Post one move; resolves to the drawing revision it made. */
  send(body: Record<string, unknown>): Promise<number | null>;
  /** Whether a failure is worth trying again (the network, a busy server). */
  retry(err: unknown): boolean;
  /** A move the server refused for good. */
  refused(err: unknown): void;
  /** Everything queued has been answered. */
  idle(): void;
}

export class InkSender {
  private queue: Op[] = [];
  private busy = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastAt = -Infinity;
  private failures = 0;
  private run = 0;
  /** The drawing revision the server last answered with. */
  acked = 0;

  constructor(private readonly hooks: SenderHooks) {}

  get isIdle(): boolean {
    return !this.busy && this.queue.length === 0;
  }

  ink(id: number, color: Color, width: Width, points: [number, number][]): void {
    const tail = this.queue[this.queue.length - 1];
    if (tail?.action === 'stroke' && tail.id === id) tail.points.push(...points);
    else this.queue.push({ action: 'stroke', id, color, width, points: points.slice() });
    this.pump();
  }

  undo(): void {
    this.queue.push({ action: 'undo' });
    this.pump();
  }

  clear(): void {
    // What was still waiting would only be wiped.
    this.queue = [{ action: 'clear' }];
    this.pump();
  }

  /** Forget everything (the turn is over); an answer still on its way is ignored. */
  reset(): void {
    this.run += 1;
    this.queue = [];
    this.busy = false;
    this.failures = 0;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private pump(wait = 0): void {
    if (this.busy || this.timer || !this.queue.length) return;
    const due = Math.max(wait, this.lastAt + SEND_GAP_MS - Date.now());
    if (due > 0) {
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.post();
      }, due);
    } else void this.post();
  }

  private async post(): Promise<void> {
    const op = this.queue.shift();
    if (!op) return;
    if (op.action === 'stroke' && op.points.length > POST_POINTS) {
      this.queue.unshift({ ...op, points: op.points.slice(POST_POINTS) });
      op.points = op.points.slice(0, POST_POINTS);
    }
    const run = this.run;
    this.busy = true;
    this.lastAt = Date.now();
    let wait = 0;
    try {
      const revision = await this.hooks.send({ ...op, since: this.acked });
      if (run !== this.run) return;
      if (revision !== null) this.acked = revision;
      this.failures = 0;
    } catch (err) {
      if (run !== this.run) return;
      if (this.hooks.retry(err)) {
        this.queue.unshift(op);
        wait = RETRY_MS[Math.min(this.failures++, RETRY_MS.length - 1)];
      } else {
        this.failures = 0;
        this.hooks.refused(err);
      }
    }
    this.busy = false;
    if (this.queue.length) this.pump(wait);
    else this.hooks.idle();
  }
}
