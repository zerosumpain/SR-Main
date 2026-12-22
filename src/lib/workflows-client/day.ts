/**
 * What the workflows did today, in words. Pure: the reads are in
 * day.server.ts. Home, the admin overview, the jkai desk and the navigation
 * all say this the same way because they all say it from here.
 */
export interface WorkflowDayRow {
  /** Null for a job that is not drawn on the canvas, so it has no page. */
  slug: string | null;
  workflowId: string;
  title: string;
  ran: number;
  failed: number;
  running: boolean;
  lastAt: string;
  /** How the latest run ended. A job that failed at 03:00 and has been fine since needs nobody. */
  lastStatus: string;
  /** The last failure's first line. Owner only: errors can carry private detail. */
  error: string | null;
}
export interface WorkflowDay {
  ran: number;
  failed: number;
  running: number;
  /** Runs stopped part way for his answer. */
  waiting: { slug: string | null; title: string; at: string }[];
  /** One row per workflow that ran today, failures first, then the latest. */
  rows: WorkflowDayRow[];
  next: { slug: string | null; title: string; at: string } | null;
  schedulesOn: number;
}

/** One jkai cannot finish building without an answer. */
export interface WorkflowAsking {
  slug: string;
  title: string;
  question: string | null;
  at: string;
}

const CANVAS = 'canvas:';
/** Jobs other apps registered for themselves: real runs, but not his workflows. */
const REGISTERED = 'canvas:reg--';

export const canvasSlug = (name: string): string | null => (name.startsWith(CANVAS) ? name.slice(CANVAS.length) : null);
export const isRegisteredJob = (name: string): boolean => name.startsWith(REGISTERED);

/** The readable title lives in `description` for a canvas workflow. */
export function workflowTitle(name: string, description: string | null): string {
  const slug = canvasSlug(name);
  if (description?.trim() && slug !== null) return description.trim().split('\n')[0];
  return (slug ?? name).replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

/** Is its latest run the one that went wrong? Earlier failures it has since recovered from are history. */
export const wentWrong = (r: Pick<WorkflowDayRow, 'lastStatus' | 'running'>): boolean => !r.running && (r.lastStatus === 'failed' || r.lastStatus === 'completed_with_errors');

/** "Failed at 07:00", or "Finished at 07:00 with a problem" when it got to the end. */
export const troubleSentence = (r: Pick<WorkflowDayRow, 'lastStatus' | 'lastAt'>): string =>
  r.lastStatus === 'completed_with_errors' ? `Finished at ${clock(r.lastAt)} with a problem` : `Failed at ${clock(r.lastAt)}`;

export const workflowHref = (slug: string | null): string => (slug ? `/jkai/canvas/${encodeURIComponent(slug)}` : '/jkai/canvas');

const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
const day = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

/** "at 07:00", "tomorrow at 07:00", "on Thu at 07:00". */
export function whenSentence(iso: string, now = new Date()): string {
  const d = day(iso);
  if (d === day(now.toISOString())) return `at ${clock(iso)}`;
  if (d === day(new Date(now.getTime() + 86_400_000).toISOString())) return `tomorrow at ${clock(iso)}`;
  return `on ${new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'Europe/London' })} at ${clock(iso)}`;
}

/** "14 ran today. 1 failed. Next: Morning briefing tomorrow at 07:00." */
export function daySentence(d: WorkflowDay, now = new Date()): string {
  const parts = [d.ran ? `${d.ran} ran today.` : 'Nothing has run today.'];
  if (d.failed) parts.push(`${d.failed} failed.`);
  if (d.waiting.length) parts.push(`${d.waiting.length} waiting for you.`);
  if (d.next) parts.push(`Next: ${d.next.title} ${whenSentence(d.next.at, now)}.`);
  return parts.join(' ');
}
export function rowSentence(r: WorkflowDayRow): string {
  if (r.running) return 'Running now';
  if (r.ran === 1 && (r.lastStatus === 'pending' || r.lastStatus === 'queued')) return 'Waiting to start';
  const times = r.ran === 1 ? `Ran at ${clock(r.lastAt)}` : `Ran ${r.ran} times`;
  if (!r.failed) return r.ran === 1 ? times : `${times}, all fine`;
  if (r.ran === 1) return troubleSentence(r);
  return `${times}, ${r.failed} failed${wentWrong(r) ? '' : ', fine since'}`;
}
