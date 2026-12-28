// src/lib/daydream/joined/graph.server.ts
//
// The part of the knowledge graph that names something on the table. OWNER ONLY,
// and only reads: SR-Jkai-Core owns every row. The rules are in `graph.ts`.

import { sql, type SQL } from 'drizzle-orm';
import { db } from '$lib/db';
import { pgTextArray } from '$lib/db/sql-array';
import { OWNER_INTEL_SCOPE, spaceIn } from '$lib/intel-client/scope';
import { namesOf, type Graph } from './graph';
import type { Trace } from './traces';

const NAMES_MAX = 3000;
/** An idea links everything it is an idea about. */
const NOT_THINGS = ['concept', 'process_step', 'research_topic', 'standard', 'font', 'risk', 'role'];

/** As `normaliseName` has it, near enough: small letters, and no punctuation. */
const plain = (name: SQL): SQL => sql`btrim(regexp_replace(lower(${name}), '[^[:alnum:]]+', ' ', 'g'))`;

export async function graphFor(traces: readonly Trace[]): Promise<Graph> {
  const names = [...new Set(traces.filter((t) => !t.background).flatMap(namesOf))].slice(0, NAMES_MAX);
  const none: Graph = { nodes: [], edges: [], degree: {} };
  if (!names.length) return none;
  const mine = (column: string) => spaceIn(sql.raw(column), OWNER_INTEL_SCOPE);
  // Their names, then every stated link of theirs, and the names at the other end.
  const hit = await db.execute(sql`
    select e.id from intel_entities e join intel_entity_types t on t.id = e.type_id
    where e.merged_into_id is null and ${mine('e.space_id')} and not (t.name = any(${pgTextArray(NOT_THINGS)}::text[]))
      and (${plain(sql`e.name`)} = any(${pgTextArray(names)}::text[]) or lower(e.canonical_name) = any(${pgTextArray(names)}::text[])
        or exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(e.aliases) = 'array' then e.aliases else '[]'::jsonb end) a where ${plain(sql`a`)} = any(${pgTextArray(names)}::text[])))
    limit 800`);
  const ids = (hit.rows as Array<{ id: string }>).map((r) => r.id);
  if (!ids.length) return none;
  const edges = await db.execute(sql`
    select r.source_entity_id as "from", r.target_entity_id as "to", r.type, r.label from intel_relationships r
    where r.suppressed is not true and ${mine('r.space_id')} and r.confidence <> 'low'
      and (r.source_entity_id = any(${pgTextArray(ids)}::text[]) or r.target_entity_id = any(${pgTextArray(ids)}::text[]))
    limit 6000`);
  const list = edges.rows as unknown as Graph['edges'];
  const all = [...new Set([...ids, ...list.flatMap((e) => [e.from, e.to])])];
  const nodes = await db.execute(sql`
    select e.id, e.name, e.aliases, t.name as kind,
      (select count(*)::int from intel_relationships r where r.source_entity_id = e.id or r.target_entity_id = e.id) as degree
    from intel_entities e join intel_entity_types t on t.id = e.type_id where e.id = any(${pgTextArray(all)}::text[]) and ${mine('e.space_id')} and e.merged_into_id is null`);
  const rows = nodes.rows as Array<{ id: string; name: string; aliases: unknown; kind: string; degree: number }>;
  return {
    nodes: rows.map((n) => ({ id: n.id, name: n.name, kind: n.kind, aliases: Array.isArray(n.aliases) ? n.aliases.filter((a): a is string => typeof a === 'string') : [] })),
    edges: list,
    degree: Object.fromEntries(rows.map((n) => [n.id, n.degree])),
  };
}
