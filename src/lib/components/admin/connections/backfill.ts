/** The latest Whoop backfill, in words. PURE. Times are unix seconds, as the job table keeps them. */
export interface BackfillJob {
  id: string;
  status: string;
  recordsSynced: number;
  currentStep: string | null;
  startedAt: number;
  finishedAt: number | null;
  errorMessage: string | null;
}

/** A failed query's message carries every id it was asked about: tens of thousands of characters. */
const ERROR_SHOWN = 240;

export const isRunning = (job: BackfillJob | null): boolean => job?.status === 'running' || job?.status === 'queued';

export function sayBackfill(job: BackfillJob): string {
  const records = `${job.recordsSynced.toLocaleString('en-GB')} record${job.recordsSynced === 1 ? '' : 's'}`;
  if (isRunning(job)) return `Fetching now: ${records} so far.`;
  const day = new Date((job.finishedAt ?? job.startedAt) * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });
  if (job.status === 'cancelled') return `The last one was stopped on ${day}, after ${records}.`;
  if (job.status !== 'error') return `The last one finished on ${day}, with ${records}.`;
  const why = job.errorMessage?.trim() ?? '';
  return `The last one failed on ${day}, after ${records}${why ? `: ${why.length > ERROR_SHOWN ? `${why.slice(0, ERROR_SHOWN)}…` : why}` : '.'}`;
}
