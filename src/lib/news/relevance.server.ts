// The short list of things in his graph that a story is read against, and what
// was decided about each story. OWNER ONLY: neither goes to anybody else's desk.

import { sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { researchInterests } from '$lib/daydream/think/run';
import { OWNER_INTEL_SCOPE, spaceIn } from '$lib/intel-client/scope';
import { getSetting, setSetting } from '$lib/server/models/settings';
import { NEWS_NOTE } from './correlate.server';
import { LENSES, NOT_A_SUBJECT, weighEntity, type Lens, type Verdict } from './relevance';

// `.3`: the first two were nearly all 0, from answers that were not read as given (`judgePrompt`, `readVerdicts`).
const VERDICTS_KEY = 'news.relevance.3';
/** A story is off the wire long before this many more have been read. */
const VERDICTS_KEPT = 500;
const INTERESTS = 12;
/** "Card *6878", an account or a contract number: his, and no news story's subject. */
const ACCOUNT = /\*\s?\d|\d{5,}/;

/** `follow`: the topics he asked for by name, so a story about one that does not say the word is still found. */
export async function loadLenses(now = new Date(), follow: readonly string[] = []): Promise<Lens[]> {
  const scoped = (column: string) => spaceIn(sql.raw(column), OWNER_INTEL_SCOPE);
  const [found, interests] = await Promise.all([
    db.execute<{ id: string; name: string; type: string; summary: string | null; confirmed: boolean; degree: number; notes: number; recent: number; sources: number }>(sql`
      WITH degrees AS (
        SELECT x.id, count(*)::int AS degree FROM (
          SELECT source_entity_id AS id FROM intel_relationships WHERE ${scoped('space_id')}
          UNION ALL
          SELECT target_entity_id FROM intel_relationships WHERE ${scoped('space_id')}
        ) x GROUP BY x.id
      ), evidence AS (
        SELECT ne.entity_id AS id,
          count(DISTINCT ne.note_id)::int AS notes,
          count(DISTINCT ne.note_id) FILTER (WHERE n.created_at > ${now.toISOString()}::timestamptz - interval '45 days')::int AS recent,
          count(DISTINCT n.source)::int AS sources,
          count(DISTINCT ne.note_id) FILTER (WHERE n.source IS DISTINCT FROM 'email')::int AS own
        FROM intel_note_entities ne JOIN intel_notes n ON n.id = ne.note_id AND ${scoped('n.space_id')}
        WHERE NOT coalesce(${NEWS_NOTE}, false)
        GROUP BY ne.entity_id
      )
      SELECT e.id, e.name, t.name AS type, e.summary, e.confirmed, coalesce(d.degree, 0)::int AS degree, v.notes, v.recent, v.sources
      FROM intel_entities e
      JOIN intel_entity_types t ON t.id = e.type_id
      JOIN evidence v ON v.id = e.id
      LEFT JOIN degrees d ON d.id = e.id
      WHERE e.merged_into_id IS NULL AND ${scoped('e.space_id')}
        -- Mail alone is what other people want of him.
        AND v.own > 0 AND (v.sources > 1 OR e.confirmed)
        AND t.name NOT IN (${sql.join(NOT_A_SUBJECT.map((t) => sql`${t}`), sql`, `)})
    `),
    researchInterests(now).catch(() => []),
  ]);

  const seen = new Set<string>();
  const lenses: Lens[] = [];
  const add = (l: Lens) => {
    const name = l.name.toLowerCase();
    if (seen.has(name) || ACCOUNT.test(l.name) || l.name.length < 2) return;
    seen.add(name);
    lenses.push(l);
  };
  for (const word of follow) add({ id: `topic:${word}`, name: word, type: 'topic he follows', summary: '', weight: 1 });
  // What he is looking into now is always on it.
  for (const i of interests.slice(0, INTERESTS)) add({ id: `interest:${i.title}`, name: i.title.slice(0, 90), type: 'looking into', summary: '', weight: 1 });
  const entities = found.rows.map((r) => ({ id: r.id, name: r.name, type: r.type, summary: ACCOUNT.test(r.summary ?? '') ? '' : (r.summary ?? ''), weight: weighEntity(r) }));
  for (const l of entities.sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name))) {
    if (lenses.length >= LENSES) break;
    add(l);
  }
  return lenses;
}

export async function loadVerdicts(): Promise<Record<string, Verdict>> {
  return (await getSetting<Record<string, Verdict>>(VERDICTS_KEY)) ?? {};
}

export async function keepVerdicts(fresh: Record<string, Verdict>): Promise<void> {
  const all = Object.entries({ ...(await loadVerdicts()), ...fresh }).sort(([, a], [, b]) => b.at.localeCompare(a.at));
  await setSetting(VERDICTS_KEY, Object.fromEntries(all.slice(0, VERDICTS_KEPT)));
}
