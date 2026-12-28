// src/lib/home-check/rule.server.ts
//
// His word on something jkai read or checked. It takes effect at once, and it is
// written to jkai's memory as something he SAID, so the next check, the
// daydreams and chat all have it. Saying otherwise later replaces it.

import { writeMemory } from '$lib/jkai/memory/service.server';
import { EFFECTS, allowed, titleKey, type Effect } from '$lib/home/presence/diary';
import { loadChecks, ruleOnCheck } from '$lib/home/presence/checked.server';
import { loadDiary, loadReadings, ruleOnEntry } from '$lib/home/presence/diary.server';
import { listMembers } from '$lib/home/presence/members';
import { errMsg } from '$lib/home/presence/types';
import { canHold } from './ask';

/** Written as his. A memory that will not save does not undo his word on the page. */
async function told(content: string, sourceId: string, replacesId: string | undefined): Promise<string | null> {
  const write = (replaces?: string) => writeMemory({ category: 'patterns', content, ...(replaces ? { replacesId: replaces } : {}), provenance: { origin: 'user', sourceId, assertion: 'stated', scope: 'daydream' } });
  try {
    // The old one may have been tidied away since.
    return (await write(replacesId).catch((err) => { if (!replacesId) throw err; return write(); })).id;
  } catch (err) {
    console.error('[home-check] his word was not remembered:', errMsg(err));
    return null;
  }
}

export async function ruleOnClaim(id: string, right: boolean): Promise<{ held: boolean } | null> {
  const was = (await loadChecks()).items[id];
  if (!was) return null;
  const memoryId = await told(`The home pages say: "${was.text}" John says that is ${right ? 'right' : 'wrong'}.`, `home:${id}`, was.memoryId);
  const c = await ruleOnCheck(id, right, { hold: canHold(id), memoryId });
  return c && { held: c.held };
}

const MEANS: Record<Effect, (who: string) => string> = {
  ignore: () => 'does not change where anybody will be, and is to be left out of the forecast',
  'school-off': () => 'means there is no school',
  away: (who) => `means ${who} away`,
  'off-work': (who) => `means ${who} off work`,
  out: (who) => `is somewhere ${who} to be`,
};
export async function ruleOnDiary(key: string, effect: string, who: readonly string[]): Promise<{ ok: true; title: string } | { ok: false; error: string }> {
  const now = new Date(), item = (await loadDiary(now)).find((i) => i.key === key);
  if (!item) return { ok: false, error: 'That is no longer in the diary.' };
  if (!(EFFECTS as readonly string[]).includes(effect)) return { ok: false, error: 'Say what it means.' };
  const members = await listMembers(), kind = effect as Effect, people = kind === 'ignore' || kind === 'school-off' ? [] : members.filter((m) => who.includes(m.subject));
  // The same rules jkai's answer is held to: his word would otherwise be saved and do nothing.
  const may = allowed(item, { effect: kind, who: people.map((m) => m.subject), why: '', because: null, sure: true, by: 'john' }, members.map((m) => m.subject));
  if (!may.sure) return { ok: false, error: may.why };
  const names = people.map((m) => m.displayName).join(' and '), verb = kind === 'out' ? (people.length === 1 ? 'has' : 'have') : people.length === 1 ? 'is' : 'are';
  const when = item.standing ? 'every time' : `on ${item.on[0].from}`;
  const memoryId = await told(`In the family diary, "${item.title}" (${when}) ${MEANS[kind](names ? `${names} ${verb}` : 'somebody is')}. John says so.`, `diary:${titleKey(key).slice(0, 160)}`, (await loadReadings())[key]?.memoryId);
  await ruleOnEntry(key, { effect: kind, who: people.map((m) => m.subject), memoryId }, now);
  // The night does this too; he is looking at the week now.
  await import('$lib/home/presence/trip-log.server').then((m) => m.rebuildAhead(now)).catch((err: unknown) => console.error('[home-check] week ahead not rebuilt:', errMsg(err)));
  return { ok: true, title: item.title };
}
