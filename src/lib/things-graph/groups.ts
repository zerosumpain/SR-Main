/** The five sorts of name on the graph: the word for one, its colour, and the colour drawn on it. The same as Drive's. */
import type { NameGroup } from '$lib/nav/things';

export const LINK_GROUP: Readonly<Record<NameGroup, { one: string; paint: string; words: string }>> = {
  person: { one: 'Person', paint: 'var(--c-orange)', words: 'var(--c-ink)' },
  organisation: { one: 'Organisation', paint: 'var(--c-petrol)', words: 'var(--c-cream)' },
  project: { one: 'Project', paint: 'var(--c-olive)', words: 'var(--c-cream)' },
  place: { one: 'Place', paint: 'var(--c-leaf)', words: 'var(--c-ink)' },
  topic: { one: 'Topic', paint: 'var(--c-paper)', words: 'var(--c-ink)' },
};
