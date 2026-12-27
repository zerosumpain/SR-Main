// The node and link shape the network graphs draw (intel and research).
//
// Kept in a plain .ts module rather than exported from a component: a Svelte
// component's instance `<script>` cannot export types, and putting them in a
// `module` block would make every importer pull the component in.

export interface NetNode {
  id: string;
  name: string;
  type: string;
  typeId: string;
  icon: string;
  color: string;
  summary: string | null;
  confirmed: boolean;
  confidence: string;
  noteCount: number;
  degree: number;
  importance: number;
  betweenness: number;
  brokerage: number;
  community: number;
  hops: number | null;
  /** ER category slugs, unioned across the notes asserting this entity. */
  categories: string[];
  /** Observed surface forms — searched alongside the name. */
  aliases: string[];
  /** Note sources that asserted this entity ('email', 'file', 'research', …). */
  sources: string[];
  /** Evidence view only — true when this node IS a source note, not an entity. */
  evidence?: boolean;
  /** 0..1 staleness weight — 1 is current, the floor is old but not gone. */
  recency: number;
  /**
   * 0..1 — confidence discounted by age, from `entityRelevance`. The same
   * number the entity card shows, computed server-side so the two views and the
   * card cannot disagree. Older payloads (a cached tab) may not carry it, hence
   * optional; `nodeRelevance` in graph-visual falls back to recency.
   */
  relevance?: number;
  /**
   * Inside the recency window on its own clock.
   *
   * Distinct from `recency`, which is a continuous 0..1 staleness weight used
   * for fading. This is a membership answer to the question the slicer asked,
   * and false for everything when no window is set.
   */
  recent?: boolean;
}

export interface NetEdge {
  id: string;
  source: string;
  target: string;
  type: string;
  label: string | null;
  strength: string;
  confidence: string;
  crossCommunity: boolean;
  /** Continuous 0..1 weight; `strength` is the display bucket derived from it. */
  weight: number;
  /** 0..1 staleness weight for this edge. */
  recency: number;
  /** The note source that asserted this edge, if known. Not an endpoint. */
  sourceKind: string | null;
  /** Inside the recency window. False for everything when no window is set. */
  recent?: boolean;
}
