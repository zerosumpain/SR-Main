/**
 * One cut under way: finds everything it moves on the two posters when it
 * begins, writes how they look at each moment, and leaves nothing behind when it
 * ends. When and how far is ../stack.ts; what it looks like is the cut itself.
 */
import { shifted, type Sheet } from '../clock';
import { readPalette, type Palette } from '../palette';
import { clipPath, cropped, whole, wordsAt, type Box, type Cut, type Look, type Mark, type Scene } from './cut';
import { cutFor, type Cuts, type End } from './choose';

/** What fades by itself. The outermost of these, and nothing that says it is part of the drawing. */
const WORDS = 'header, h1, h2, h3, h4, p, ul, ol, table, details, button, .label, .title, .figure, .fact, .facts, .keys, .key, .notice';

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

/** The marks on a poster that are really there: one may be for the other layout. */
const marked = (poster: HTMLElement, which: '[data-cut-from]' | '[data-cut-to]'): HTMLElement[] => [...poster.querySelectorAll<HTMLElement>(which)].filter((el) => el.getClientRects().length);
const dashOf = (poster: HTMLElement): HTMLElement | null => poster.querySelector<HTMLElement>('.hatch .dash');
export function endOf({ id, poster }: Part): End {
  const ground = poster.dataset.ground ?? [...poster.querySelectorAll<HTMLElement>('[data-ground]')].map((e) => e.dataset.ground).join();
  return { id, ground, quiet: !!dashOf(poster) && !marked(poster, '[data-cut-from]').length };
}
/** A dash is a line across the middle of its box. */
const line = (b: Box): Box => ({ x: b.x, y: b.y + b.h * 0.525, w: b.w, h: b.h * 0.15 });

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
  #words: { els: HTMLElement[]; now: number }[];
  #colours: { from: Palette; to: Palette } | null = null;
  #lifted: HTMLElement | null = null;

  /** Reads the layout. Everything else here only writes. */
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
    this.#words = [here, next].map(({ poster }) => ({ els: this.#wordsOf(poster), now: 1 }));
    // Each on a layer of its own while it fades, or the whole poster is drawn again for every step of it.
    for (const { els } of this.#words) for (const el of els) el.style.willChange = 'opacity';
    root.setAttribute('data-cutting', '');
    here.poster.setAttribute('data-leaving', '');
    here.hold.style.zIndex = this.cut.top === 'this' ? '1' : '';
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
    const clip = clipPath(whole(shape, this.#props.view) ? 'all' : shape, mine ? this.#props.up : 0);
    if (clip !== this.#clip) (mine ? this.#here : this.#next).cutout.style.clipPath = this.#clip = clip;
    const words = wordsAt(p, cut.words);
    [words.out, words.in].forEach((v, k) => {
      const w = this.#words[k];
      if (w.now === v) return;
      w.now = v;
      for (const el of w.els) el.style.opacity = v < 1 ? v.toFixed(3) : '';
    });
    for (const [name, how] of Object.entries(look.parts ?? {}))
      for (const el of this.#parts.get(name) ?? []) {
        el.style.transform = how.transform ?? '';
        if (how.opacity !== undefined) el.style.opacity = String(how.opacity);
      }
    this.#sheet(look);
  }

  end(): void {
    if (this.#lifted) this.#lifted.style.visibility = '';
    this.#props.sheet(null);
    this.#props.root.removeAttribute('data-cutting');
    this.#here.poster.removeAttribute('data-leaving');
    this.#here.hold.style.zIndex = '';
    for (const { cutout } of [this.#here, this.#next]) cutout.style.clipPath = '';
    for (const el of [...this.#parts.values()].flat()) el.style.transform = el.style.opacity = '';
    for (const el of this.#words.flatMap((w) => w.els)) el.style.opacity = el.style.willChange = '';
  }

  #sheet({ lift, over }: Look): void {
    const mark = (lift && this.#marks.get(lift.of ?? '')) ?? null;
    if (this.#lifted !== mark) {
      if (this.#lifted) this.#lifted.style.visibility = '';
      if (mark) mark.style.visibility = 'hidden';
      this.#lifted = mark;
    }
    if (!mark && !over) return this.#props.sheet(null);
    const ground = ({ poster }: Part) => readPalette(poster.dataset.ground ? poster : (poster.querySelector<HTMLElement>('[data-ground]') ?? poster));
    if (over) this.#colours ??= { from: ground(this.#here), to: ground(this.#next) };
    this.#props.sheet({ ...this.#props.view, ...(lift && mark && { lift: { ...lift, el: mark } }), ...(over && { over: (x) => over(x, this.#colours!) }) });
  }

  #wordsOf(poster: HTMLElement): HTMLElement[] {
    if (this.cut.words?.all) return [...(poster.querySelector(':scope > .inside') ?? poster).children] as HTMLElement[];
    return [...poster.querySelectorAll<HTMLElement>(WORDS)].filter((el) => !el.parentElement?.closest(WORDS) && !el.closest('[data-cut-keep], .sr-only'));
  }

  /** An element's box in the view, with its poster where it stands during the cut. */
  #box(el: HTMLElement, poster: HTMLElement, up: number, dark: boolean): Mark {
    const [a, b] = [el.getBoundingClientRect(), poster.getBoundingClientRect()];
    const [x, y] = [a.left - b.left, a.top - b.top - up];
    const own = this.#props.markIn(el, dark);
    return own ? shifted(own, x, y) : { x, y, w: a.width, h: a.height };
  }
}
