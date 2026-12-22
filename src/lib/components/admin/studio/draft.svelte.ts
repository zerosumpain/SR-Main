/**
 * The design being worked on: what is on the site, the draft over it, undo and
 * redo, and the copy kept on this computer (./kept) until it is published or
 * thrown away.
 */
import { untrack } from 'svelte';
import { lookOf } from '$lib/design/diff';
import { normaliseStudio, type StudioSettings } from '$lib/design/model';
import { forget, newKey, offers, storeOf, write, type Offer, type Store } from './kept';

const STEPS = 100;

/** The settings as one string: what is drawn, sent and stepped back through. */
export const keyOf = (s: StudioSettings) => JSON.stringify(normaliseStudio(s));
const stamp = (s: StudioSettings) => s.updatedAt ?? '';

export class Draft {
  /** What is on the site. */
  saved = $state<StudioSettings>()!;
  /** What is being made. Edit it, then `commit`. */
  now = $state<StudioSettings>()!;
  #past = $state.raw<string[]>([]);
  #future = $state.raw<string[]>([]);
  /** Drafts from earlier visits not answered yet, newest first. */
  #offers = $state.raw<Offer[]>([]);
  /** The one being offered back. */
  kept = $derived<Offer | null>(this.#offers[0] ?? null);
  more = $derived(Math.max(0, this.#offers.length - 1));
  /** The draft as it stands is written down on this computer. */
  written = $state(false);

  #store: Store | null = null;
  /** Where this visit writes its own. */
  readonly slot = newKey();
  /** The other visits' drafts have been looked for. */
  #ready = $state(false);

  key = $derived(keyOf(this.now));
  /** The draft, tidied: what is drawn, exported and published. */
  clean = $derived<StudioSettings>(JSON.parse(this.key));
  dirty = $derived(lookOf(this.now) !== lookOf(this.saved));
  /** The moment the design under the draft was published: the server refuses a publish over any other. */
  base = $derived(stamp(this.saved));
  canUndo = $derived(this.#past.length > 1);
  canRedo = $derived(this.#future.length > 0);

  constructor(settings: StudioSettings) {
    this.saved = structuredClone(settings);
    this.#restart(settings);
  }
  #restart(s: StudioSettings) {
    this.now = structuredClone(s);
    this.#past = [keyOf(s)];
    this.#future = [];
  }

  /** The draft as it stands becomes one step (a slider let go, a button pressed). */
  commit = () => {
    const k = keyOf(this.now);
    if (this.#past.at(-1) === k) return;
    this.#past = [...this.#past.slice(1 - STEPS), k];
    this.#future = [];
  };
  undo = () => {
    // A slider still being dragged is a step of its own.
    this.commit();
    if (this.#past.length < 2) return;
    this.#future = [this.#past.at(-1)!, ...this.#future];
    this.#past = this.#past.slice(0, -1);
    this.now = JSON.parse(this.#past.at(-1)!);
  };
  redo = () => {
    if (!this.#future.length) return;
    this.#past = [...this.#past, this.#future[0]];
    this.now = JSON.parse(this.#future[0]);
    this.#future = this.#future.slice(1);
  };
  /** A whole other design in its place: a version, a file, the original. One step. */
  replace = (s: StudioSettings) => {
    this.now = { ...normaliseStudio(s), updatedAt: this.saved.updatedAt };
    this.commit();
  };
  /** Back to what is on the site. */
  discard = () => this.replace(this.saved);
  /** The site took what was sent: a fresh start from there, unless more was changed while it was on its way. */
  published = (s: StudioSettings, sent: string) => {
    const more = this.key !== sent;
    this.saved = structuredClone(s);
    if (!more) this.#restart(s);
  };
  /**
   * The site has another design now: published from another tab, or put back.
   * Changes not published stay, over the new one. False if this is not news.
   * An answer may be late, so an older design is ignored, unless the server
   * has just refused a publish because of it (`certain`): a row put back from
   * a backup is older, and is what is there.
   */
  siteMoved = (s: StudioSettings, certain = false): boolean => {
    if (certain ? stamp(s) === stamp(this.saved) : stamp(s) <= stamp(this.saved)) return false;
    const mine = this.dirty;
    this.saved = structuredClone(s);
    if (!mine) this.#restart(s);
    return true;
  };

  // ——— kept on this computer ———

  /** Look for drafts from before. Call once, in the browser. */
  open(store: Store | null = storeOf()) {
    this.#store = store;
    const site = lookOf(this.saved);
    this.#offers = offers(store, (d) => lookOf(d) === site);
    this.#ready = true;
  }
  /** Write the draft down as it changes. Run it in an effect. */
  keep() {
    const key = this.key;
    const dirty = this.dirty;
    const base = this.saved.updatedAt ?? null;
    if (!this.#ready) return;
    untrack(() => {
      if (dirty) this.written = write(this.#store, this.slot, { draft: JSON.parse(key), base, at: new Date().toISOString() });
      else {
        this.written = false;
        forget(this.#store, this.slot);
      }
    });
  }
  /** Another tab took or threw away this tab's copy while it is still being worked on: write it again. */
  heard = (e: Pick<StorageEvent, 'key' | 'newValue'>) => {
    if ((e.key === this.slot || e.key === null) && e.newValue === null) this.keep();
  };
  takeKept = () => {
    const k = this.kept;
    if (!k) return;
    this.replace(k.draft);
    // Under this visit's name before the old one goes.
    this.keep();
    this.dropKept();
  };
  dropKept = () => {
    const k = this.kept;
    if (!k) return;
    this.#offers = this.#offers.slice(1);
    forget(this.#store, k.key);
  };
}
