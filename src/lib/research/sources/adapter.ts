/** What every source of candidates looks like. Types only, so each adapter can import it without a cycle. */
import type { Candidate } from '../types';

export interface SourceSearchOptions {
  limit: number;
  /** Only things published or changed after this, where the source can say. */
  since?: Date;
  signal?: AbortSignal;
}

export interface SourceAdapter {
  id: string;
  /** The name a person reads. */
  label: string;
  /** True when a search can cost money. */
  paid: boolean;
  /** Least time between two requests to the source's host. */
  minGapMs: number;
  /** Set on a source that may not be set up, such as one needing a saved key. Absent means always there. */
  available?: () => Promise<boolean>;
  /** Throws a plain sentence when the source cannot be asked or does not answer. */
  search(q: string, o: SourceSearchOptions): Promise<Candidate[]>;
}
