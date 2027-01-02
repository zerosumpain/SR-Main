// src/lib/brain/came.ts
//
// What came of one pass of a job, from what its handler really returns. Most
// passes do nothing, and for those the answer is null: they leave no row. Words
// and counts only, never a subject, an amount or a place, and never the
// handler's own summary, which can carry any of them. PURE.

import { IDEAS } from '$lib/daydream/idea-href';

/** The part of a handler's result read here; the heartbeat imports this folder, so nothing is taken from it. */
export interface PassResult {
  outcome: string;
  summary: string;
  details?: Record<string, unknown>;
  conversationId?: string | null;
}

export interface Made {
  kind: string;
  id: string;
  title: string;
  href: string | null;
}

export interface Came {
  detail: string;
  made: Made[];
}

type Bag = Record<string, unknown>;

const bag = (v: unknown): Bag => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Bag) : {});
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : Array.isArray(v) ? v.length : 0);
const things = (count: number, kind: string, title: string, href: string | null = null): Made[] =>
  Array.from({ length: Math.min(count, 50) }, (_, i) => ({ kind, id: String(i + 1), title, href }));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** Something was counted: say it, and list it. */
const counted = (n: number, one: string, many: string, kind: string, href: string | null = null): Came | null =>
  n > 0 ? { detail: plural(n, one, many), made: things(n, kind, one, href) } : null;

/** A thinking job's notes: `notes` is a count, or `{ created }`. With no details it looked, found nothing to think about and stopped. */
const notes = (d: Bag): Came | null => {
  if (!Object.keys(d).length) return null;
  const n = num(d.notes) || num(bag(d.notes).created);
  const came = counted(n, 'new note', 'new notes', 'note');
  if (!came) return { detail: 'Nothing worth saying', made: [] };
  // The key each was kept under, when the job says: `runs.server` finds its page from it.
  const keys = strings(d.noteKeys ?? bag(d.notes).createdKeys);
  return { ...came, made: came.made.map((m, i) => (keys[i] ? { ...m, id: keys[i] } : m)) };
};

const BY_JOB: Record<string, (d: Bag, r: PassResult) => Came | null> = {
  'household-live': (d) => {
    const alerts = bag(d.alerts);
    const told = num(alerts.pushed) + num(alerts.forwarded) + num(alerts.whatsappSent) + num(bag(d.battery).sent);
    const seen = num(bag(d.crossings).written);
    const lights = num(bag(d.awayLights).restored);
    const erased = num(bag(d.accountDeletions).deleted);
    const made = [...things(told, 'alert', 'An alert sent'), ...things(seen, 'arrival', 'An arrival or a departure'), ...things(lights, 'lights', 'Lights put back on'), ...things(erased, 'erasure', 'An account erased')];
    if (!made.length) return null;
    const parts = [...(seen ? [plural(seen, 'arrival or departure', 'arrivals and departures')] : []), ...(told ? [plural(told, 'alert sent', 'alerts sent')] : []), ...(lights ? ['lights put back on'] : []), ...(erased ? [plural(erased, 'account erased', 'accounts erased')] : [])];
    return { detail: parts.join(', '), made };
  },
  'daydream-observe': (d) => counted(num(bag(d.parents).sent) + num(bag(d.watch).raised), 'alert raised', 'alerts raised', 'alert'),
  'daydream-places': (d) => counted(num(d.created), 'new place', 'new places', 'place'),
  'forecast-nightly': () => ({ detail: 'Checked against what happened', made: things(1, 'forecast', 'The family forecast') }),
  'daydream-features': (d) => (num(d.written) ? { detail: `${plural(num(d.written), 'day')} added up`, made: things(1, 'days', 'The figures for each day') } : null),
  'daydream-bank': (d) => counted(num(d.written), 'new payment', 'new payments', 'payment'),
  'alexa-voice-sync': (d) => counted(num(d.inserted), 'new line', 'new lines', 'line'),
  'alexa-signals-sync': (d) => counted(num(d.inserted), 'change in the house', 'changes in the house', 'reading'),
  'alexa-voice-topics': (d) => counted(num(d.tagged), 'line sorted', 'lines sorted', 'line'),
  'news-pulse': (d) => (num(d.headlines) ? { detail: 'The top of the news page is written', made: things(1, 'news', 'The news summary', '/news') } : null),
  'security-advisories': (d) => (d.runId ? { detail: num(d.newKeys) ? plural(num(d.newKeys), 'new warning') : 'Nothing new', made: things(num(d.newKeys), 'warning', 'A security warning') } : null),
  'nightly-suite': (d) => (d.raised ? { detail: 'The tests failed, and you were told', made: things(1, 'alert', 'A failing test run') } : null),
  'daydream-notebook': (d) => counted(num(d.reviewed) + num(d.woven) + num(d.queued), 'note read', 'notes read', 'note'),
  'home-check': (d) => {
    const n = num(bag(d.diary).asked) + num(bag(d.claims).asked);
    return n ? { detail: `${plural(n, 'thing')} checked`, made: [] } : null;
  },
  // A turn that went to an ambition has its own run, begun by the look.
  'daydream-think': (d) => (d.ambition ? null : notes(d)),
  'daydream-mail': notes,
  'daydream-joined': notes,
  'daydream-here': notes,
  'daydream-habits': notes,
  'daydream-news': notes,
  'daydream-mull': () => ({ detail: 'Another look has begun', made: [] }),
  'daydream-site-review': (d) => {
    const shown = Array.isArray(d.ideas) && d.ideas.some((i) => bag(i).shown);
    return shown ? { detail: 'One idea for the site', made: things(1, 'idea', 'An idea for the site', IDEAS) } : { detail: 'Nothing worth putting to you', made: [] };
  },
  // Every `ok` from this one is a suggestion moved on; `summary` is read only for the word "ready".
  'daydream-propose': (d, r) => {
    if (typeof d.thoughtId === 'string') return { detail: 'A suggestion begun', made: [{ kind: 'proposal', id: d.thoughtId, title: 'A suggestion', href: `/jkai/thoughts/${encodeURIComponent(d.thoughtId)}` }] };
    return /proposal ready/.test(r.summary) ? { detail: 'A suggestion is ready', made: things(1, 'proposal', 'A suggestion') } : { detail: 'A suggestion looked at', made: [] };
  },
  'daydream-brief': (d) => ({ detail: num(d.matters) ? `${plural(num(d.matters), 'thing')} for today` : 'Nothing pressing today', made: things(1, 'brief', 'The morning brief', '/jkai/daydreams/briefing') }),
  'daydream-memory': (d) => counted(num(d.themesCreated) + num(d.themesUpdated), 'theme written', 'themes written', 'theme') ?? (num(d.memoriesReviewed) ? { detail: 'Read through, nothing changed', made: [] } : null),
  'mail-review': (d) => {
    const n = num(d.read) + num(d.found);
    return n ? { detail: num(d.found) ? plural(num(d.found), 'finding for you', 'findings for you') : plural(num(d.read), 'old email read', 'old emails read'), made: [] } : null;
  },
  'daydream-improve': (d) => {
    const n = num(d.shipped) + num(d.repaired) + num(d.queued) + num(d.prs) + num(d.watches);
    return counted(n, 'improvement', 'improvements', 'improvement') ?? { detail: 'Nothing changed', made: [] };
  },
  'daydream-stale-sweep': (d) => counted(num(d.filed), 'old note filed', 'old notes filed', 'note'),
  'model-routing': (d) => (d.runId ? { detail: 'Models chosen', made: things(1, 'choice', 'The choice of models', '/admin/ai/models?tab=routing') } : null),
  'voice-drift': (d) => (d.material === true ? { detail: 'Your writing has moved from its measure', made: things(1, 'note', 'A note on your writing voice') } : null),
  'wishlist-sweep': (d) => {
    const n = Array.isArray(d.checked) ? d.checked.reduce((sum: number, c) => sum + num(bag(c).events), 0) : 0;
    return counted(n, 'find on your wish list', 'finds on your wish list', 'offer', '/jkai/daydreams/watches');
  },
  'family-steps': (d) => counted(num(d.pushed), 'message sent', 'messages sent', 'message'),
  'family-steps-4pm': (d) => counted(num(d.pushed), 'message sent', 'messages sent', 'message'),
  'family-backlog-digest': (d) => counted(num(d.pushed), 'message sent', 'messages sent', 'message'),
};

/** Whether a null from `cameOf` means this job did nothing, and not that nobody has written its line. */
export const saysWhatCame = (job: string): boolean => Object.hasOwn(BY_JOB, job);

/** Null when the pass did nothing. A job with no line here leaves a row only if it said it had started. */
export function cameOf(job: string, result: PassResult): Came | null {
  if (result.outcome !== 'ok' && result.outcome !== 'fired' && result.outcome !== 'completed') return null;
  return BY_JOB[job]?.(bag(result.details), result) ?? null;
}

/** A watch on a task: it did something only when it posted. */
export function cameOfWatch(result: PassResult): Came | null {
  if (result.outcome !== 'fired' && result.outcome !== 'completed') return null;
  const href = result.conversationId ? `/jkai?c=${result.conversationId}` : null;
  return { detail: result.outcome === 'completed' ? 'The task has finished' : 'An update posted', made: things(1, 'update', 'An update on a task', href) };
}

/**
 * A fault a pulse carries while its outcome says otherwise: `error`, `errors` or
 * `…Error` at the top of its details or one level down.
 */
export function hiddenFault(details: unknown): boolean {
  const has = (o: Bag) =>
    Object.entries(o).some(([k, v]) => /^errors?$|Errors?$/.test(k) && (Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v.length > 0 : false));
  const d = bag(details);
  return has(d) || Object.values(d).some((v) => has(bag(v)));
}
