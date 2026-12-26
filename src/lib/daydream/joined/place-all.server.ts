// src/lib/daydream/joined/place-all.server.ts
//
// Everything on the table, labelled, put in its place, and with what the graph
// says of it. OWNER ONLY. Each of the three can fail alone: what is not known is
// left out, and the look goes on with code's own guesses.

import { localDay } from '../features/build';
import { errMsg } from '../types';
import { withLabel } from './context';
import type { Graph } from './graph';
import { graphFor } from './graph.server';
import { labelKey, labelMore, labelOf, loadLabels, type Labelled, type Labels } from './labels.server';
import type { Trace } from './traces';
import { arrivedAt } from './where';
import { arrivals, locate } from './where.server';

export interface Placed {
  traces: Trace[];
  graph: Graph | null;
  home: { lat: number; lon: number } | null;
  labels: Omit<Labelled, 'labels'>;
}

const or = <T>(what: string, instead: T) => (err: unknown): T => {
  console.error(`[joined] ${what} not read:`, errMsg(err));
  return instead;
};

/** `ask`: a model may be asked to label what has no label yet. */
export async function placeAll(raw: readonly Trace[], who: { household: readonly string[]; owner: string }, now: Date, opts: { ask: boolean }): Promise<Placed> {
  const today = localDay(now);
  const before = await loadLabels().catch(or('labels', {} as Labels));
  // Where somebody turned up comes first: it is part of what a trip is about.
  const where = await arrivals(now, opts).catch(or('arrivals', { list: [], home: null, places: [] }));
  // Whose it is, as last read, though its words may have changed since.
  const things = raw.map((t) => arrivedAt(before[labelKey(t)] ? { ...t, who: before[labelKey(t)].who } : t, where.list, who.owner));
  const got = opts.ask
    ? await labelMore(things, before, who, today).catch((err: unknown): Labelled => ({ labels: before, asked: 0, waiting: things.length, error: errMsg(err) }))
    : { labels: before, asked: 0, waiting: things.filter((t) => !labelOf(before, t)).length, error: null };
  const labelled = things.map((t) => withLabel(t, labelOf(got.labels, t), who.household, who.owner));
  const [traces, graph] = await Promise.all([locate(labelled, where, today).catch(or('places', labelled)), graphFor(labelled).catch(or('the graph', null))]);
  return { traces, graph, home: where.home, labels: { asked: got.asked, waiting: got.waiting, error: got.error } };
}
