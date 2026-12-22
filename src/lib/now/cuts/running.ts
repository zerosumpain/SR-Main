/**
 * One cut under way: finds everything it moves on the two posters when it
 * begins, writes how they look at each moment, and leaves nothing behind when it
 * ends. When and how far is ../stack.ts; what it looks like is the cut itself.
 */
import { shifted, type Sheet } from '../clock';
import { readPalette, type Palette } from '../palette';
import { Clearance } from './clear';
import { clipPath, cropped, span, whole, WORDS as WHEN, type Box, type Cut, type Look, type Mark, type Scene, type Shape } from './cut';
import { cutFor, type Cuts, type End } from './choose';

/** What fades by itself. The outermost of these, and nothing that says it is part of the drawing. */
const WORDS = 'h1, h2, h3, h4, p, ul, ol, table, details, button, .label, .title, .figure, .fact, .facts, .keys, .key, .dash, .written';

export interface Part {
  id: string;
  track: HTMLElement;
  hold: HTMLElement;
  /** What is clipped, and moved out of the way: round the poster, so that the browser can keep the picture it has of it. */
  cutout: HTMLElement;
  poster: HTMLElement;
}
export interface Props {
  cuts: Cuts;
  root: HTMLElement;
  view: { w: number; h: number };
  /** How far the poster being left has been scrolled. */
  up: number;
  /** The thing marked by `el`, if a painting inside knows better than its element. Measured from the element's top left. */
  markIn: (el: HTMLElement, dark: boolean) => Mark | null;
  /** What to draw over both posters, or null for nothing. */
  sheet: (to: Omit<Sheet, 'canvas'> | null) => void;
}

/** How far through it a cut is painted once, out of sight, before it is wanted. */
const TRIALS = [0.14, 0.4, 0.67, 0.92];
/** On a screen this fine, words look the same on a layer of their own as off it, so they are left on it. */
const FINE = 1.5;
const LAYERED = new WeakMap<HTMLElement, HTMLElement[]>();
/**
 * Puts the words of a poster on layers of their own, or lets go of them all. Without, the whole poster is drawn again
 * for every step they fade by. And it is drawn again whenever this changes, so that is best done while it is out of sight.
 */
export function layer(poster: HTMLElement, els: HTMLElement[] | null): void {
  for (const el of LAYERED.get(poster) ?? []) if (!els?.includes(el)) el.style.willChange = '';
  for (const el of els ?? []) if (!el.style.willChange) el.style.willChange = 'opacity';
  if (els) LAYERED.set(poster, els);
  else LAYERED.delete(poster);
}

/** The marks on a poster that are really there: one may be for the other layout. */
const marked = (poster: HTMLElement, which: '[data-cut-from]' | '[data-cut-to]'): HTMLElement[] => [...poster.querySelectorAll<HTMLElement>(which)].filter((el) => el.getClientRects().length);
const dashOf = (poster: HTMLElement): HTMLElement | null => poster.querySelector<HTMLElement>('.hatch .dash');
export function endOf({ id, poster }: Part): End {
  const ground = poster.dataset.ground ?? [...poster.querySelectorAll<HTMLElement>('[data-ground]')].map((e) => e.dataset.ground).join();
  return { id, ground, quiet: !!dashOf(poster) && !marked(poster, '[data-cut-from]').length };
}
/** One block of words, where it is, and when it goes or comes. */
interface Block {
  el: HTMLElement;
  box: Box;
  when: readonly [number, number] | null;
  now: number;
}
/** A dash is a line across the middle of its box. */
const line = (b: Box): Box => ({ x: b.x, y: b.y + b.h * 0.525, w: b.w, h: b.h * 0.15 });
/** Fills a shape behind everything that is on the sheet already. */
function behind(x: CanvasRenderingContext2D, s: Shape, view: { w: number; h: number }, colour: string): void {
  if (s === 'nothing') return;
  x.save();
  x.globalAlpha = 1;
  x.globalCompositeOperation = 'destination-over';
  x.fillStyle = colour;
  x.beginPath();
  if (s === 'all') x.rect(0, 0, view.w, view.h);
  else if ('r' in s) x.arc(s.x, s.y, s.r, 0, 7);
  else for (const l of s.polys) l.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
  x.fill(s !== 'all' && 'odd' in s && s.odd ? 'evenodd' : 'nonzero');
  x.restore();
}

export class Running {
  readonly cut: Cut;
  readonly scene: Scene;
  #here: Part;
  #next: Part;
  #props: Props;
  #parts = new Map<string, HTMLElement[]>();
  /** The marked elements by name, and under '' the one it grows from. */
  #marks = new Map<string, HTMLElement>();
  /** The clip as it was last written. */
  #clip = '';
  /** What fades in the poster being left, and in the one arriving. */
  #words: [going: Block[], coming: Block[]];
  #clear: Clearance;
  #colours: { from: Palette; to: Palette } | null = null;
  #lifted: HTMLElement | null = null;
  /** What the sheet is in. */
  #cover: HTMLElement | null;
  /** The next poster has no figure to draw, and its hatching shows from the first. */
  #hatched: boolean;
  /** What there is to do before it is wanted, a frame at a time. */
  #todo: (() => void)[] | null = null;

  /** Reads the layout, and changes nothing: it may be made long before it begins. */
  constructor(here: Part, next: Part, props: Props) {
    [this.#here, this.#next, this.#props] = [here, next, props];
    const { root, view, up } = props;
    const end = endOf(here);
    this.cut = cutFor(end, endOf(next), props.cuts);
    const dark = !!root.closest('.sr-dark');
    const marks: Record<string, Mark> = {};
    const note = (el: HTMLElement, name: string | undefined, poster: HTMLElement, over: number): Mark => {
      const box = this.#box(el, poster, over, dark);
      if (name) {
        this.#marks.set(name, el);
        marks[name] = box;
      }
      return box;
    };
    const leaving = marked(here.poster, '[data-cut-from]');
    const [from] = leaving.map((el) => note(el, el.dataset.cutFrom, here.poster, up));
    const [to] = marked(next.poster, '[data-cut-to]').map((el) => note(el, el.dataset.cutTo, next.poster, 0));
    const dash = end.quiet ? dashOf(here.poster) : null;
    const first = leaving[0] ?? dash;
    if (first) this.#marks.set('', first);
    const [ax, ay] = this.cut.at ?? [0.5, 0.5];
    this.scene = { view, small: view.w <= 820, dark, from: from ?? (dash ? line(this.#box(dash, here.poster, up, dark)) : { x: ax * view.w, y: ay * view.h, w: 0, h: 0 }), to: to ?? null, marks };
    for (const { poster } of [here, next])
      for (const el of poster.querySelectorAll<HTMLElement>('[data-cut-part]')) this.#parts.set(el.dataset.cutPart!, [...(this.#parts.get(el.dataset.cutPart!) ?? []), el]);
    this.#words = [this.#wordsOf(here.poster, up), this.#wordsOf(next.poster, 0)];
    this.#clear = new Clearance(this.cut, this.scene);
    this.#hatched = !!dashOf(next.poster);
    this.#cover = root.querySelector<HTMLElement>(':scope > .sheet');
  }

  /** `ready` is the same cut as it was looked at beforehand. What was worked out then still holds for whatever has not moved. */
  begin(ready: Running | null): void {
    const [here, next] = [this.#here, this.#next];
    const known = new Map((ready ? ready.#words : []).flat().map((b) => [b.el, b]));
    for (const b of this.#words.flat()) {
      const was = known.get(b.el);
      if (was && (['x', 'y', 'w', 'h'] as const).every((k) => Math.abs(was.box[k] - b.box[k]) < 1)) b.when = was.when;
    }
    this.#layers(here, 0);
    this.#layers(next, 1);
    this.#props.root.setAttribute('data-cutting', '');
    here.poster.setAttribute('data-leaving', '');
    here.hold.style.zIndex = this.cut.top === 'this' ? '1' : '';
  }

  /**
   * A little of what the first frames of it would have to do, while the poster before is at rest. True if there is
   * more. `paint` is for the first time: the graphics card is slow at anything it has not been asked for before.
   */
  prepare(paint: boolean): boolean {
    const { words } = this.cut;
    this.#todo ??= [
      () => this.#layers(this.#next, 1),
      // Those of a poster that was gone to by a link, not scrolled to, are not on theirs yet.
      ...(devicePixelRatio < FINE ? [] : [() => this.#layers(this.#here, 0)]),
      ...this.#words[0].map((b) => () => (b.when ??= this.#clear.out(b.box, words))),
      ...this.#words[1].map((b) => () => (b.when ??= this.#clear.in(b.box, words))),
      ...(paint ? [...TRIALS.map((p) => () => this.#trial(p)), () => this.#props.sheet(null)] : []),
    ];
    const next = this.#todo.shift();
    next?.();
    return !!next;
  }
  #layers({ poster }: Part, k: 0 | 1): void {
    layer(poster, this.#words[k].map((b) => b.el));
  }
  #trial(p: number): void {
    const { lift, over } = this.cut.look(p, this.scene);
    const el = lift && this.#marks.get(lift.of ?? '');
    if (el || over) this.#props.sheet({ ...this.#props.view, trial: true, ...(lift && el && { lift: { ...lift, el } }), ...this.#overOf(over) });
  }

  /** A poll has taken something it uses off the page. */
  get broken(): boolean {
    return [...this.#marks.values()].some((el) => !el.isConnected);
  }

  show(p: number): void {
    const { cut } = this;
    const look = cut.look(p, this.scene);
    const mine = cut.top === 'this';
    const shape = cropped(look.clip, this.#props.view);
    const plain = look.plain && !mine && !this.#hatched ? shape : null;
    const clip = clipPath(look.painted ? (mine ? 'nothing' : 'all') : plain ? 'nothing' : whole(shape, this.#props.view) ? 'all' : shape, mine ? this.#props.up : 0);
    if (clip !== this.#clip) (mine ? this.#here : this.#next).cutout.style.clipPath = this.#clip = clip;
    this.#fade(p);
    for (const [name, how] of Object.entries(look.parts ?? {}))
      for (const el of this.#parts.get(name) ?? []) {
        el.style.transform = how.transform ?? '';
        if (how.opacity !== undefined) el.style.opacity = String(how.opacity);
      }
    // Under what is painted there are still links, which nobody can see to press.
    const words = { ...WHEN, ...cut.words };
    const hides = plain || (look.painted && p < words.in[0]);
    const over = hides && p > words.out[1] ? 'auto' : '';
    if (this.#cover && this.#cover.style.pointerEvents !== over) this.#cover.style.pointerEvents = over;
    this.#sheet(look, plain);
  }

  /** When is worked out as it is first wanted: the ones that come are no business of the frame a cut begins in. */
  #fade(p: number): void {
    const { words } = this.cut;
    const [out, coming] = this.#words;
    const put = (b: Block, v: number) => {
      if (b.now === v) return;
      b.now = v;
      b.el.style.opacity = v < 1 ? v.toFixed(3) : '';
    };
    const gone = p >= (words?.out ?? WHEN.out)[1];
    for (const b of out) put(b, gone ? 0 : 1 - span(p, ...(b.when ??= this.#clear.out(b.box, words))));
    const yet = p > (words?.in ?? WHEN.in)[0];
    for (const b of coming) put(b, yet ? span(p, ...(b.when ??= this.#clear.in(b.box, words))) : 0);
  }

  end(): void {
    if (this.#lifted) this.#lifted.style.visibility = '';
    if (this.#cover) this.#cover.style.pointerEvents = '';
    this.#props.sheet(null);
    this.#props.root.removeAttribute('data-cutting');
    this.#here.poster.removeAttribute('data-leaving');
    this.#here.hold.style.zIndex = '';
    for (const { cutout } of [this.#here, this.#next]) cutout.style.clipPath = '';
    for (const el of [...this.#parts.values()].flat()) el.style.transform = el.style.opacity = '';
    for (const { el } of this.#words.flat()) el.style.opacity = '';
    if (devicePixelRatio < FINE) for (const { poster } of [this.#here, this.#next]) layer(poster, null);
  }

  #sheet({ lift, over: own }: Look, plain: Shape | null): void {
    const over = plain ? (x: CanvasRenderingContext2D, c: { from: Palette; to: Palette }) => (own?.(x, c), behind(x, plain, this.#props.view, c.to.ground)) : own;
    const mark = (lift && this.#marks.get(lift.of ?? '')) ?? null;
    if (this.#lifted !== mark) {
      if (this.#lifted) this.#lifted.style.visibility = '';
      if (mark) mark.style.visibility = 'hidden';
      this.#lifted = mark;
    }
    if (!mark && !over) return this.#props.sheet(null);
    this.#props.sheet({ ...this.#props.view, ...(lift && mark && { lift: { ...lift, el: mark } }), ...this.#overOf(over) });
  }
  #overOf(over: Look['over']): Pick<Sheet, 'over'> {
    if (!over) return {};
    const ground = ({ poster }: Part) => readPalette(poster.dataset.ground ? poster : (poster.querySelector<HTMLElement>('[data-ground]') ?? poster));
    const colours = (this.#colours ??= { from: ground(this.#here), to: ground(this.#next) });
    return { over: (x) => over(x, colours) };
  }

  #wordsOf(poster: HTMLElement, up: number): Block[] {
    const els = this.cut.words?.all
      ? ([...(poster.querySelector(':scope > .inside') ?? poster).children] as HTMLElement[])
      : [...poster.querySelectorAll<HTMLElement>(WORDS)].filter((el) => !el.parentElement?.closest(WORDS) && !el.closest('[data-cut-keep], .sr-only'));
    const b = poster.getBoundingClientRect();
    const range = document.createRange();
    return els.map((el) => {
      // As far as the words go, and not the column they stand in.
      range.selectNodeContents(el);
      const a = range.getBoundingClientRect();
      return { el, when: null, now: 1, box: { x: a.left - b.left, y: a.top - b.top - up, w: a.width, h: a.height } };
    });
  }

  /** An element's box in the view, with its poster where it stands during the cut. */
  #box(el: HTMLElement, poster: HTMLElement, up: number, dark: boolean): Mark {
    const [a, b] = [el.getBoundingClientRect(), poster.getBoundingClientRect()];
    const [x, y] = [a.left - b.left, a.top - b.top - up];
    const own = this.#props.markIn(el, dark);
    return own ? shifted(own, x, y) : { x, y, w: a.width, h: a.height };
  }
}
