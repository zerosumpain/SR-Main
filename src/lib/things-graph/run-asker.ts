/**
 * Where a walk from a research run fetches from. The run answers for its own
 * names, pages and ties (`/api/research/[id]/graph`). For the owner it carries
 * on into everything else through SR-Jkai-Core's one search ($lib/nav/things),
 * which is another app and may not answer: the run's own answer stands alone.
 */
import { aboutThing, findThings, type About, type Answer, type Thing, type ThingKind, type Tie } from '$lib/nav/things';

/** How long the other app is given before the run's own answer is drawn without it. */
const PATIENCE_MS = 4000;
/** Outside things are put this far up the list, so the first press shows some. */
const OUTSIDE_AFTER = 5;

const KINDS: Record<string, ThingKind | undefined> = { research: 'research', trip: 'trip', project: 'project', file: 'file', blog: 'post', news: 'article' };

export interface RunAsker {
  (id: string): Promise<Answer<About>>;
  /** The server's own sentence for the last refusal. */
  said: string | null;
  /** True once the other app has failed to answer, until it answers again. */
  away: boolean;
  /** For a name the other app also knows: its id there. */
  outsideName: (id: string) => string | null;
}

export function runAsker(o: { runId: string; outside: boolean; fetch?: typeof globalThis.fetch }): RunAsker {
  const get = o.fetch ?? ((...a: Parameters<typeof globalThis.fetch>) => globalThis.fetch(...a));
  /** Which run answers for an id. Ids found outside are not in it. */
  const home = new Map<string, string>([[`research:${o.runId}`, o.runId]]);
  const outside = new Set<string>();
  const seen = new Map<string, Tie>();
  const elsewhere = new Map<string, string>();
  const patient = () => ({ fetch: get, signal: AbortSignal.timeout(PATIENCE_MS) });

  const note = (ties: readonly Tie[], run: string | null) => {
    for (const t of ties) {
      if (home.has(t.id) || outside.has(t.id)) continue;
      seen.set(t.id, t);
      // A tie to the rest of the site is not the run's to answer for.
      if (run && /^(research|article):|^[^:]+$/.test(t.id)) home.set(t.id, run);
      else outside.add(t.id);
    }
  };

  async function fromOutside(id: string): Promise<Answer<About>> {
    const got = await aboutThing(id, patient());
    if (got.ok) {
      asker.away = false;
      note(got.data.ties, null);
      return got;
    }
    if (got.status !== 404) asker.away = true;
    const tie = seen.get(id);
    if (!tie) return got;
    // Known only as a tie: say what is known rather than that it has gone.
    const thing: Thing = { ref: id, kind: tie.kind ?? 'file', title: tie.label, says: tie.how, day: null, until: null, href: null, names: [] };
    return { ok: true, data: { name: null, thing, ties: [], with: [] } };
  }

  async function fromRun(id: string, run: string): Promise<Answer<About>> {
    let res: Response;
    try {
      res = await get(`/api/research/${encodeURIComponent(run)}/graph?about=${encodeURIComponent(id)}`);
    } catch {
      return { ok: false, status: 0 };
    }
    const body = await res.json().catch(() => null);
    if (!res.ok || !body) {
      asker.said = typeof body?.error === 'string' ? body.error : null;
      return { ok: false, status: res.status };
    }
    const about = body as About;
    const of = id.startsWith('research:') ? id.slice('research:'.length) : run;
    const ties = about.ties.map((t): Tie => {
      if (t.group !== 'thing') return t;
      // A page read for a run is not a saved article.
      if (t.id.startsWith('article:')) return { ...t, label: `Page: ${t.label}`, kind: undefined };
      return { ...t, kind: KINDS[t.kind ?? ''] };
    });
    note(ties, of);
    return { ok: true, data: { ...about, ties } };
  }

  /** What the owner has elsewhere under this name. */
  async function further(name: string, about: About): Promise<About> {
    const got = await findThings({ q: name, limit: 5, namesMax: 3 }, patient());
    asker.away = !got.ok;
    if (!got.ok) return about;
    const same = got.data.names.find((n) => n.name.toLowerCase() === name.toLowerCase());
    if (same && about.name) elsewhere.set(about.name.id, same.id);
    // Only some of the words matching is too loose to draw a line for.
    if (got.data.loose) return about;
    const have = new Set(about.ties.map((t) => t.id));
    const more = got.data.things
      .filter((t) => !have.has(t.ref))
      .map((t): Tie => ({ id: t.ref, label: t.title, group: 'thing', kind: t.kind, how: `also names ${name}` }));
    for (const t of more) if (!home.has(t.id)) {
      seen.set(t.id, t);
      outside.add(t.id);
    }
    return { ...about, ties: [...about.ties.slice(0, OUTSIDE_AFTER), ...more, ...about.ties.slice(OUTSIDE_AFTER)] };
  }

  const asker = (async (id: string) => {
    asker.said = null;
    if (outside.has(id)) return o.outside ? fromOutside(id) : { ok: false as const, status: 404 };
    const got = await fromRun(id, home.get(id) ?? o.runId);
    if (got.ok && got.data.name && o.outside) return { ok: true as const, data: await further(got.data.name.name, got.data) };
    return got;
  }) as RunAsker;
  asker.said = null;
  asker.away = false;
  asker.outsideName = (id) => elsewhere.get(id) ?? null;
  return asker;
}
