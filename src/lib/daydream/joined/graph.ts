// src/lib/daydream/joined/graph.ts
//
// What the knowledge graph says ties two things together. PURE; the reading is in
// `graph.server.ts`.
//
// Only a STATED relationship counts: "the policy covers the house". That a thing
// names something in the graph is no sign it matters: measured on 3,776 emails on
// 2026-09-06, that picked out marketing, because what he is interested in is what
// marketing is about. And a name with links to everything (his department, his
// home town, himself) ties nothing to anything.

import { normaliseName } from '$lib/intel-client/names';
import type { Trace } from './traces';

export interface GraphNode { id: string; name: string; aliases: string[]; kind?: string }
export interface GraphEdge { from: string; to: string; type: string; label: string | null }
export interface Graph { nodes: GraphNode[]; edges: GraphEdge[]; degree: Record<string, number> }

export interface GraphTie { a: Trace; b: Trace; why: string }

/** More links than this and it is a hub. */
const HUB = 25;
/** Says two things were seen together, and nothing else. */
const EMPTY = new Set(['related_to', 'associated_with', 'mentions', 'mentioned_in', 'co_occurs', 'linked_to', 'route_stop', 'includes', 'part_of_route']);
/** Somebody looked something up, or a record failed to show it. It says nothing about the thing itself. */
const LOOKED = /^(searched|queried|looked_up|checked|references?$|does_not_|has_no_|no_)/;
/**
 * Where things are written down. Two things in one ledger are no more tied than two
 * in one filing cabinet: on 2026-12-26 "ledger" joined a lottery to a Copilot notice.
 */
const RECORDS = new Set(['system', 'data_source', 'data_pipeline']);
/** A name on more things than this is a habit. */
const COMMON = 6;

/** Every name a trace could be known by in the graph. */
export const namesOf = (t: Trace): string[] => [...new Set([...t.names, ...(t.subjects ?? []).map((s) => s.slice(s.indexOf(':') + 1))].map(normaliseName).filter((n) => n.length > 3))];

export function graphTies(traces: readonly Trace[], g: Graph): GraphTie[] {
  const node = new Map(g.nodes.map((n) => [n.id, n]));
  const byName = new Map<string, string>();
  for (const n of g.nodes) for (const name of [n.name, ...n.aliases]) byName.set(normaliseName(name), n.id);
  const on = new Map<string, Trace[]>();
  for (const t of traces) for (const id of new Set(namesOf(t).flatMap((n) => byName.get(n) ?? []))) on.set(id, [...(on.get(id) ?? []), t]);
  const quiet = (id: string) => (g.degree[id] ?? 0) <= HUB;
  const through = (id: string) => quiet(id) && !RECORDS.has(node.get(id)?.kind ?? '');
  const near = new Map<string, Array<{ id: string; say: string }>>();
  for (const e of g.edges) {
    if (EMPTY.has(e.type.toLowerCase()) || LOOKED.test(e.type.toLowerCase())) continue;
    const [from, to] = [node.get(e.from), node.get(e.to)];
    if (!from || !to) continue;
    const say = `${from.name} ${e.type.replace(/_/g, ' ')} ${to.name}`;
    near.set(e.from, [...(near.get(e.from) ?? []), { id: e.to, say }]);
    near.set(e.to, [...(near.get(e.to) ?? []), { id: e.from, say }]);
  }
  const out = new Map<string, GraphTie>();
  for (const [id, mine] of on) {
    if (!quiet(id) || mine.length > COMMON) continue;
    // One step, or two through something that is neither a hub nor a record.
    const reach = (near.get(id) ?? []).flatMap((x) => [{ id: x.id, say: x.say }, ...(through(x.id) ? (near.get(x.id) ?? []).filter((y) => y.id !== id).map((y) => ({ id: y.id, say: `${x.say}, and ${y.say}` })) : [])]);
    for (const r of reach) {
      const theirs = on.get(r.id);
      if (!theirs || !quiet(r.id) || theirs.length > COMMON) continue;
      for (const a of mine) for (const b of theirs) {
        if (a.ref === b.ref || a.stream === b.stream) continue;
        const key = [a.ref, b.ref].sort().join('|');
        if (!out.has(key)) out.set(key, { a, b, why: `your graph says ${r.say}` });
      }
    }
  }
  return [...out.values()];
}
