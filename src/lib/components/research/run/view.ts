/** What every view of a run is given, and the views in the order the rail shows them. */
import type { RunView } from '$lib/research/view.server';

export const RUN_VIEWS = [
  { id: 'answer', label: 'Answer' },
  { id: 'new', label: 'What’s new' },
  { id: 'sources', label: 'Sources' },
  { id: 'connections', label: 'Connections' },
  { id: 'studio', label: 'Studio' },
  { id: 'made', label: 'Things made' },
  { id: 'ran', label: 'How it ran' },
] as const;
export type RunViewId = (typeof RUN_VIEWS)[number]['id'];

export const runViewOf = (value: string | null): RunViewId => RUN_VIEWS.find((v) => v.id === value)?.id ?? 'answer';

/** What an Instant, Scan or Brief run says about itself while it streams. */
export interface LiveState {
  summary: string;
  reasoning: string;
  log: string[];
  sources: number;
  /** Searches it has queued or run, newest state of each. */
  leads: Array<{ id: string; query: string; status: string; reason?: string | null }>;
}

/** What the page knows that the run's own view does not. */
export interface PageExtras {
  canWrite: boolean;
  /** The run is the reader's own, so it may be kept in Drive. */
  ownRun: boolean;
  /** A share link is live. */
  shared: boolean;
  /** A quick run's time limit. */
  budgetMs: number | null;
  /** Said under an Instant answer: whether it searched. */
  grounded: boolean;
  scopeLabel: string;
  savedSourceIds: string[];
  /** Parts of an older report that the shared view leaves out. */
  older: {
    hypotheses: string[];
    contradictions: string[];
    followups: string[];
  };
  topEntities: string[];
}

export interface ViewProps {
  run: RunView;
  owner: boolean;
  /** Change view, and scroll to an element id inside it if given. */
  go: (view: RunViewId, anchor?: string) => void;
  refresh: () => Promise<void>;
  /** Open the page behind a citation number. */
  openSource: (number: number) => void;
  page?: PageExtras;
  live?: LiveState;
}
