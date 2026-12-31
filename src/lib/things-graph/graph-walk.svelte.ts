/**
 * One person's walk over the graph: what is drawn, what is picked, and what is
 * known of the one pressed last. Pressing a name picks it and adds what it is
 * tied to; pressing it again lets it go, and the picture stays. A thing (a page,
 * a trip, other research) on the graph is opened, not picked. The placing is
 * ./graph; whoever makes the walk says where it is fetched from (./run-asker).
 */
import { KIND_WORD, aboutThing, type About, type NameGroup, type Tie as Known } from '$lib/nav/things';
import { STEP, begin, grow, type Graph, type Tie } from './graph';

export interface Pick {
  id: string;
  name: string;
  group: NameGroup;
}

/** The most that can be picked at once; Core reads no more. */
export const PICKS_MAX = 8;
/** The middle of a search's graph: the words, not a thing, so it cannot be picked. */
export const WORDS_ID = 'search:words';
export const AWAY = 'The graph is not answering just now. Press the name to try again.';

export type Asker = (id: string) => ReturnType<typeof aboutThing>;

export const idOf = (a: About): string => a.name?.id ?? a.thing!.ref;
export const labelOf = (a: About): string => a.name?.name ?? a.thing!.title;
const groupOf = (a: About): string => a.name?.group ?? 'thing';
/** A thing says what sort it is, so an email and a trip can be told apart. */
export const tieOf = (t: Known): Tie => ({ id: t.id, label: t.kind ? `${KIND_WORD[t.kind]}: ${t.label}` : t.label, group: t.group, how: t.how });

export class GraphWalk {
  graph = $state.raw<Graph | null>(null);
  picked = $state.raw<readonly Pick[]>([]);
  /** The one the page tells of: pressed last, or where it started. */
  current = $state.raw<About | null>(null);
  start = $state<string | null>(null);
  busy = $state<string | null>(null);
  added = $state.raw<readonly string[]>([]);
  told = $state('');
  problem = $state<string | null>(null);

  // Not for drawing: what has been fetched, and which graph a late answer was for.
  #known = new Map<string, About>();
  #words: Tie[] = [];
  #turn = 0;
  #ask: Asker;
  #reach: number;
  constructor(ask: Asker = aboutThing, reach = Infinity) {
    this.#ask = ask;
    this.#reach = reach;
  }

  /** Clears everything; an answer still on its way is ignored. */
  reset(): number {
    this.graph = null;
    this.picked = [];
    this.current = null;
    this.start = null;
    this.busy = null;
    this.added = [];
    this.told = '';
    this.problem = null;
    this.#known = new Map();
    this.#words = [];
    return ++this.#turn;
  }

  async #get(id: string): Promise<About | null> {
    const had = this.#known.get(id);
    if (had) return had;
    const mine = this.#turn;
    this.busy = id;
    const r = await this.#ask(id);
    if (mine !== this.#turn) return null;
    this.busy = null;
    if (!r.ok) {
      this.problem = r.status === 404 ? 'That is no longer in the graph.' : AWAY;
      return null;
    }
    this.#known.set(id, r.data);
    this.#known.set(idOf(r.data), r.data);
    return r.data;
  }

  #grow(id: string, ties: readonly Tie[], step = STEP): number {
    if (!this.graph) return 0;
    const g = grow(this.graph, id, ties, step, this.#reach);
    this.graph = g.graph;
    this.added = [id, ...g.added];
    return g.added.length;
  }

  /** One thing in the middle; `me` for the owner. */
  async startAt(id: string): Promise<About | null> {
    this.reset();
    const got = await this.#get(id);
    if (!got) return null;
    this.graph = begin({ id: idOf(got), label: labelOf(got), group: groupOf(got) });
    this.start = idOf(got);
    this.current = got;
    this.#grow(idOf(got), got.ties.map(tieOf));
    return got;
  }

  /** Some words in the middle, and what answers them around it. */
  startWith(words: string, ties: readonly Tie[]): void {
    this.reset();
    this.#words = [...ties];
    this.graph = begin({ id: WORDS_ID, label: `“${words}”`, group: 'words' });
    this.start = WORDS_ID;
    this.#grow(WORDS_ID, ties);
  }

  left(id: string): number {
    return this.graph?.nodes.find((n) => n.id === id)?.more ?? 0;
  }

  has(id: string): boolean {
    return this.picked.some((p) => p.id === id);
  }

  /** Picked, or let go; a thing is opened. `tie` is what is known of one that is not drawn yet. */
  async press(id: string, tie?: Omit<Tie, 'id'>): Promise<void> {
    if (!this.graph || this.busy) return;
    this.problem = null;
    if (id === WORDS_ID) return this.more(id);
    if (this.has(id)) return this.letGo(id);
    const drawn = this.graph.nodes.find((n) => n.id === id);
    if ((drawn ?? tie)?.group !== 'thing' && this.picked.length >= PICKS_MAX) {
      this.told = `${PICKS_MAX} names is the most at once. Take one off first.`;
      return;
    }
    if (!drawn) {
      if (!tie) return;
      const from = this.picked.at(-1)?.id ?? this.start!;
      const more = this.left(from);
      this.#grow(from, [{ id, ...tie }], 1);
      // One added from a list leaves the count of what is still to come as it was.
      this.graph = { ...this.graph, nodes: this.graph.nodes.map((n) => (n.id === from ? { ...n, more } : n)) };
    }
    const got = await this.#get(id);
    if (!got) return;
    const n = this.#grow(id, got.ties.map(tieOf));
    this.current = got;
    if (got.name) this.picked = [...this.picked, { id, name: got.name.name, group: got.name.group }];
    this.told = n ? `Added ${n} tied to ${labelOf(got)}.` : `Nothing more to add for ${labelOf(got)}.`;
  }

  async more(id: string): Promise<void> {
    if (!this.graph || this.busy) return;
    if (id === WORDS_ID) {
      this.#grow(id, this.#words);
      return;
    }
    const got = await this.#get(id);
    if (!got) return;
    this.told = `Added ${this.#grow(id, got.ties.map(tieOf))} more tied to ${labelOf(got)}.`;
  }

  letGo(id: string): void {
    this.picked = this.picked.filter((p) => p.id !== id);
    this.current = this.#known.get(this.picked.at(-1)?.id ?? this.start ?? '') ?? null;
    this.added = [];
    this.told = '';
  }

  clear(): void {
    this.picked = [];
    this.current = this.#known.get(this.start ?? '') ?? null;
    this.added = [];
    this.told = '';
  }
}

/** The words of a search a pick has not already answered: "carmel" says nothing more once Carmel College is picked. */
export function wordsLeft(q: string, picked: readonly Pick[]): string {
  const names = picked.map((p) => ` ${p.name.toLowerCase()}`);
  return q.trim().split(/\s+/).filter((w) => w && !names.some((n) => n.includes(` ${w.toLowerCase()}`))).join(' ');
}
