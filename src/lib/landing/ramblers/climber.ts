// The rambler on his pole: the rail down the side of the front page, with a
// ledge for every poster. He climbs from one to the next at the pace the cut
// between them is drawn, hangs where he is if the visitor stops half way, and
// on a ledge he stands about and now and then says something about the poster
// (exhibits.ts). He never talks while the visitor is moving.
//
// Lengths are in ledges, not pixels: 3.5 is half way from the fourth to the
// fifth. Pure apart from the random source; $lib/components/now/RailMan.svelte
// draws him and tells him what the visitor is doing.

import { Animator } from './animator';
import { actFor, cueBeats, remark, type Beat, type Cue, type ExhibitFacts, type Said, type Topic } from './exhibits';
import { FRONT_MODES, type Mode, type Pose, type View } from './rig';
import type { Line } from './talk';

/** Ledges a second. A cut is never drawn faster than the first, so he keeps up with one exactly. */
const CLIMB = 3;
/** Further behind than this he lets go and slides, or goes up hand over hand. */
const FAR = 1.6;
/** Seconds of the visitor standing still before he opens his mouth, on a ledge and half way. */
const SETTLED = 1.3;
const HANGING = 3;
/** Seconds between remarks at the same poster, and how many he makes before he lets them read. */
const GAP = 15;
const MOST = 3;
/** Seconds a remark stays up: long enough to read, no longer. */
const readFor = (text: string) => Math.min(5.2, 2 + text.length * 0.055);

const REST: readonly Mode[] = ['idle', 'look', 'idle', 'fidget', 'idle', 'yawn', 'lookout'];

export interface Where {
  /** Where the drawing has got to, in ledges. */
  at: number;
  /** Seconds since the visitor last moved the page. */
  still: number;
  topic: Topic | null;
}

export class Climber {
  /** Where he is, in ledges. */
  at: number;
  mode: Mode = 'idle';
  view: View = 'front';
  pose: Pose | null = null;
  /** Seconds into what he is doing. */
  t = 0;
  bubble: (Line & { until: number }) | null = null;
  /** Stock still, because the page is. */
  held = false;
  readonly anim: Animator;
  /** What he does next on this ledge, first to last. */
  private beats: Beat[] = [];
  private left = 0;
  /** Standing about, which anything may interrupt. */
  private idling = false;
  private clock = 0;
  private stood = -1;
  private remarks = 0;
  private spokeAt = -Infinity;
  /** He slid here, past several posters. */
  private slid = false;
  private moaned = false;

  constructor(
    at: number,
    private readonly facts: () => ExhibitFacts,
    /** Outlives him, so that going away and coming back is not the same jokes again. */
    private readonly said: Said = new Map(),
    private readonly random: () => number = Math.random,
  ) {
    this.at = at;
    this.anim = new Animator(random);
  }

  /** On the pole rather than on a ledge. */
  get climbing(): boolean {
    return this.mode === 'wall' || this.mode === 'rope';
  }

  /** The visitor has moved the page, by however little: whatever he was saying can wait. */
  hush(): void {
    this.bubble = null;
  }

  /** Something the visitor did that he has a word to say about, held still or not. */
  react(cue: Cue): void {
    const [beat, ...rest] = cueBeats(cue, this.random);
    if (!this.held && !this.climbing) this.beats = [beat, ...rest];
    else this.speak(beat.say?.() ?? null);
    this.left = 0;
  }

  /** Stock still where the page is, finished, until `freeze(false)`. */
  freeze(on: boolean): void {
    this.held = on;
    this.beats = [];
    this.left = 0;
  }

  update(dt: number, w: Where): void {
    this.clock += dt;
    if (this.bubble && this.clock > this.bubble.until) this.bubble = null;
    if (this.held) {
      this.at = Math.round(w.at);
      this.act('idle');
      this.t = 0;
      this.show(0);
      return;
    }
    const gap = w.at - this.at;
    const far = Math.abs(gap) > FAR;
    const speed = Math.max(CLIMB, Math.abs(gap) * 5);
    const by = Math.sign(gap) * Math.min(Math.abs(gap), speed * dt);
    this.at += by;
    const onLedge = Math.abs(this.at - Math.round(this.at)) < 0.02 && Math.abs(gap - by) < 0.02;
    if (!onLedge) this.climb(by, far, w);
    else this.stand(Math.round(w.at), dt, w);
    this.show(dt);
  }

  private climb(by: number, far: boolean, w: Where): void {
    if (far) this.slid = true;
    // Once he has let go he stays on the rope until he is there.
    this.act(far || (this.mode === 'rope' && by) ? 'rope' : 'wall');
    this.view = this.mode === 'rope' ? 'back' : 'side';
    // His hands move with the pole, up or down it, and stop when he does.
    this.t += this.mode === 'rope' && by > 0 ? 0 : -by * 1.6;
    this.stood = -1;
    this.beats = [];
    this.left = 0;
    if (by) this.moaned = false;
    else if (!this.moaned && w.still > HANGING) {
      this.moaned = true;
      this.speak(cueBeats('hanging', this.random)[0].say?.() ?? null);
    }
  }

  private stand(ledge: number, dt: number, w: Where): void {
    if (this.stood !== ledge) {
      this.stood = ledge;
      this.remarks = 0;
      this.act('land');
      this.left = 0.18;
      this.idling = false;
    }
    this.t += dt;
    this.left -= dt;
    // A remark waits for the visitor to settle, and gives them time to read between two.
    const quiet = w.still > SETTLED && (this.idling || this.left <= 0) && !this.bubble;
    if (quiet && !this.beats.length && w.topic && this.remarks < MOST && (!this.remarks || this.clock - this.spokeAt > GAP)) {
      if (this.slid && this.random() < 0.4) this.beats = cueBeats('slid', this.random);
      else {
        const line = remark(w.topic, this.facts(), this.said, this.random);
        if (line) this.beats = [{ mode: actFor(w.topic, this.random), dur: readFor(line.text), say: () => line }];
      }
      this.slid = false;
      this.remarks++;
      this.spokeAt = this.clock;
      this.left = 0;
    }
    if (this.left > 0) return;
    const next = this.beats.shift();
    this.idling = !next;
    if (next) {
      this.act(next.mode);
      this.left = next.dur;
      if (next.say) this.speak(next.say());
      return;
    }
    // Nothing to say: he stands about.
    this.act(REST[Math.floor(this.random() * REST.length) % REST.length]);
    this.left = this.mode === 'idle' ? 4 + this.random() * 5 : 3;
  }

  private act(mode: Mode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    // Going back to the pole he takes it up where his hands were.
    if (!this.climbing) this.t = 0;
    this.view = FRONT_MODES.includes(mode) ? 'front' : 'side';
  }

  private speak(line: Line | null): void {
    if (line) this.bubble = { ...line, until: this.clock + readFor(line.text) };
  }

  private show(dt: number): void {
    this.pose = this.anim.step(dt, { mode: this.mode, view: this.view, t: this.t, dist: 0, speed: 0, look: this.view === 'front' ? -0.8 : 0 });
  }
}

/** A box in the window. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const over = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/**
 * Where to hang his words: beside or over his head, and clear of the poster's.
 * `sizes` are the shapes the bubble can take, the best first; `edge` is the
 * furthest right it may go, `head` how high his head is. Null if everywhere he
 * could put it has more than `most` of it over something to read: then he
 * keeps it to himself.
 */
export function placeBubble(sizes: readonly { w: number; h: number }[], edge: number, head: number, view: { top: number; bottom: number }, words: readonly Rect[], most = 0.04): (Rect & { size: number }) | null {
  let best: (Rect & { size: number }) | null = null;
  let least = Infinity;
  sizes.forEach(({ w, h }, size) => {
    // Level with his head first, then further and further up or down.
    for (let off = 0; off <= 170; off += 10) {
      for (const way of off ? [-1, 1] : [1]) {
        const at = { x: edge - w, y: Math.round(head - h / 2 + off * way), w, h };
        if (at.y < view.top + 6 || at.y + h > view.bottom - 6) continue;
        // With a little air round it.
        const airy = { x: at.x - 6, y: at.y - 6, w: w + 6, h: h + 12 };
        const hit = words.reduce((n, r) => n + over(airy, r), 0) / (w * h);
        const cost = hit * 10 + off / 170 + size * 0.15;
        if (hit > most || cost >= least) continue;
        least = cost;
        best = { ...at, size };
      }
    }
  });
  return best;
}
