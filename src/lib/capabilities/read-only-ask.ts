import type { CapabilityHit } from './manifest';
import type { CapabilityEntry } from './types';

// The ask a live row matches and still cannot do. PURE.
//
// Until 2026-12-28 a gap was filed only when nothing on the site matched at
// all. "Categorise the uncategorised spending" matched Spend, which can only be
// read, so it counted as found: jkai could not do it and nothing was recorded.
// The backlog had never held one gap from this road.

/**
 * Words that ask for a change. Base forms only, so "what has changed" and "the
 * latest update" stay questions.
 */
const CHANGE_WORDS =
  /\b(?:(?:re)?categori[sz]e|(?:re)?classify|correct|edit|rename|move|delete|remove|cancel|add|create|save|mark|merge|archive|upload|approve|accept|reject|assign|tag|hide|pause|resume|enable|disable|reorder|book|log)\b/i;

export const asksForChange = (query: string): boolean => CHANGE_WORDS.test(query);

/**
 * The live row an ask for a change is about, when every tool that row has only
 * reads. Null when it asks for no change, when the best match is not live, or
 * when a row that scores as well can change things.
 */
export function readOnlyMatch(query: string, hits: readonly CapabilityHit[], canChange: (tool: string) => boolean): CapabilityEntry | null {
  const top = hits[0];
  if (!top || top.entry.status !== 'live' || !asksForChange(query)) return null;
  const level = hits.filter((h) => h.score === top.score);
  return level.some((h) => h.entry.tools.some(canChange)) ? null : top.entry;
}
