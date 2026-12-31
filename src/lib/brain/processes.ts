// src/lib/brain/processes.ts
//
// The catalogue: what every job is, in words a person reads, and which of the six
// stations it works at. Every heartbeat handler sits in exactly one process
// (`processes.test.ts`), so a new job fails that test until it is placed. PURE.
//
// Job names are the heartbeat rows' identities and are never renamed here: only
// the words beside them.

import type { Station } from './types';

export interface ProcessDef {
  id: string;
  station: Station;
  label: string;
  what: string;
  /** Heartbeat names, or work that is not on the heartbeat (`core:think`). */
  jobs: readonly string[];
}

export interface JobDef {
  /** Few words, for a block on the sequence. */
  title: string;
  /**
   * Set when Hold does not stop this job, with the reason: it keeps people safe,
   * it is not jkai's thinking, or stopping it would lose data.
   */
  keepsGoing?: string;
  /** Worth showing under what is coming up. Housekeeping is not. */
  next?: true;
}

/** What a plan's run is called where nothing may say what it is about. */
export const PLAN_WORK = 'Working on a plan';
/** What its run says while it has stopped for him. */
export const PLAN_WAITS = 'Waiting for you';

export const JOBS: Readonly<Record<string, JobDef>> = {
  'household-live': { title: 'Arrivals and departures', keepsGoing: 'Keeps the family safe: where everyone is, and arrive and leave alerts.' },
  'daydream-observe': { title: 'Watching over the family', keepsGoing: 'Keeps the family safe: it records where everyone is and warns parents.' },
  'daydream-places': { title: 'Working out places', keepsGoing: 'A location job. It works out places from where people have been.' },
  'forecast-nightly': { title: 'Scoring the family forecast', keepsGoing: 'A location job for the family pages.' },
  'daydream-features': { title: 'Adding up the days', keepsGoing: 'It adds up the figures for each day. There is no thinking in it.' },
  'activity-sync': { title: 'Bringing in activities', keepsGoing: 'It moves your data and carries out requests to erase it.' },
  'daydream-bank': { title: 'Bringing in bank payments', keepsGoing: 'A long gap would lose payments for good.' },
  'alexa-voice-sync': { title: 'What was said to Alexa', keepsGoing: 'Home Assistant keeps these for a month only.' },
  'alexa-signals-sync': { title: 'Room readings', keepsGoing: 'Home Assistant keeps these for a month only.' },
  'alexa-voice-topics': { title: 'Sorting what was said' },
  'news-pulse': { title: 'Reading the news wires', keepsGoing: 'How fast a story is moving cannot be read afterwards. Its summary waits.' },
  'security-advisories': { title: 'Checking for security warnings', keepsGoing: 'Keeps the machines safe.', next: true },
  'nightly-suite': { title: 'Checking the nightly tests', keepsGoing: 'Keeps the site safe: it says when the tests fail.' },
  'daydream-notebook': { title: 'Reading your notes' },
  'site-things': { title: 'Filing trips and projects', keepsGoing: 'It files your own things for search. There is no thinking in it.' },
  'home-check': { title: 'Checking the home pages', next: true },
  'daydream-think': { title: 'Thinking a question over', next: true },
  'daydream-mail': { title: 'Looking at new mail', next: true },
  'daydream-joined': { title: 'Finding what goes together', next: true },
  'daydream-here': { title: 'A look at where you are' },
  'daydream-habits': { title: 'A look at your habits' },
  'daydream-news': { title: 'Reading the news for you', next: true },
  'daydream-mull': { title: 'Another look at an open question' },
  'daydream-site-review': { title: 'Looking over the site', next: true },
  'core:think': { title: 'Thinking something through' },
  'jkai:ambitions': { title: 'Looking at what you are after' },
  'daydream-propose': { title: 'Thinking a suggestion through' },
  'daydream-brief': { title: 'Writing the morning brief', next: true },
  'jkai-plans': { title: 'Carrying out a plan' },
  'jkai:plans': { title: PLAN_WORK },
  'wishlist-sweep': { title: 'Checking the wish list', keepsGoing: 'You asked for these alerts, and a price that is missed cannot be read later.', next: true },
  'family-steps': { title: 'Counting family steps', keepsGoing: 'A steps job for the family. It is not thinking.' },
  'family-steps-4pm': { title: 'Steps at four', keepsGoing: 'A steps job for the family. It is not thinking.' },
  'family-backlog-digest': { title: 'The family list round-up', keepsGoing: 'A family message they asked for. It is not thinking.' },
  'research-steps': { title: 'Researching' },
  'research-watch': { title: 'Checking watched pages', next: true },
  'daydream-memory': { title: 'Sorting what it remembers', next: true },
  'daydream-stale-sweep': { title: 'Filing old notes' },
  'daydream-improve': { title: 'Overnight improvements', next: true },
  'model-routing': { title: 'Choosing models', keepsGoing: 'It looks after the settings the site runs on.' },
  'voice-drift': { title: 'Checking your writing voice', keepsGoing: 'A measure once a month. There is no thinking in it.' },
};

export const PROCESSES: readonly ProcessDef[] = [
  { id: 'where', station: 'sense', label: 'Where everyone is', what: 'Reads the phones and sends arrive and leave alerts.', jobs: ['household-live', 'daydream-observe'] },
  { id: 'mail', station: 'sense', label: 'Mail and files', what: 'Brings in your mail, files, diary and activities.', jobs: ['activity-sync'] },
  { id: 'money', station: 'sense', label: 'Money', what: 'Brings in what you spend.', jobs: ['daydream-bank'] },
  { id: 'home-voice', station: 'sense', label: 'Home and voice', what: 'Listens to the house and what is said to Alexa.', jobs: ['alexa-voice-sync', 'alexa-signals-sync', 'alexa-voice-topics'] },
  { id: 'news', station: 'sense', label: 'News', what: 'Watches the news wires.', jobs: ['news-pulse'] },
  { id: 'safety', station: 'sense', label: 'Safety checks', what: 'Looks for security warnings and failing tests.', jobs: ['security-advisories', 'nightly-suite'] },
  { id: 'places', station: 'understand', label: 'Places and days', what: 'Works out places, routines and what each day held.', jobs: ['daydream-places', 'forecast-nightly', 'daydream-features'] },
  { id: 'facts', station: 'understand', label: 'People and facts', what: 'Joins your notes, trips and projects to the people and things in them.', jobs: ['daydream-notebook', 'site-things'] },
  { id: 'page-checks', station: 'understand', label: 'Page checks', what: 'Checks what the home pages say against what it knows.', jobs: ['home-check'] },
  {
    id: 'thinking',
    station: 'think',
    label: 'Thinking',
    what: 'Looks at what has come in and thinks questions through.',
    jobs: ['daydream-think', 'daydream-mail', 'daydream-joined', 'daydream-here', 'daydream-habits', 'daydream-news', 'daydream-mull', 'daydream-site-review', 'core:think', 'jkai:ambitions'],
  },
  { id: 'suggestions', station: 'decide', label: 'Suggestions', what: 'Works up the ideas worth putting to you.', jobs: ['daydream-propose'] },
  { id: 'brief', station: 'decide', label: 'Morning brief', what: 'Picks what matters today.', jobs: ['daydream-brief'] },
  { id: 'plans', station: 'act', label: 'Plans', what: 'Carries out the plans you said yes to.', jobs: ['jkai-plans', 'jkai:plans'] },
  { id: 'watches', station: 'act', label: 'Watches', what: 'Keeps an eye on what you asked it to watch.', jobs: ['wishlist-sweep'] },
  { id: 'family', station: 'act', label: 'Family messages', what: 'Sends the steps and list messages the family turned on.', jobs: ['family-steps', 'family-steps-4pm', 'family-backlog-digest'] },
  { id: 'research', station: 'act', label: 'Research', what: 'Reads around a question and writes up what it found.', jobs: ['research-steps', 'research-watch'] },
  { id: 'memory', station: 'learn', label: 'Memory', what: 'Sorts what it has learned about you.', jobs: ['daydream-memory'] },
  { id: 'upkeep', station: 'learn', label: 'Upkeep', what: 'Files old notes and keeps itself in order.', jobs: ['daydream-stale-sweep', 'daydream-improve', 'model-routing', 'voice-drift'] },
];

const byJob = new Map(PROCESSES.flatMap((p) => p.jobs.map((j) => [j, p] as const)));
const byId = new Map(PROCESSES.map((p) => [p.id, p]));

/** The process a job belongs to, by the job's name. */
export function processOf(name: string): ProcessDef | null {
  return byJob.get(name) ?? null;
}

/** A process by its id or by one of its jobs: a run may be written under either. */
export function findProcess(key: string): ProcessDef | null {
  return byId.get(key) ?? byJob.get(key) ?? null;
}

/** Whether Hold leaves this job running. A job not in the catalogue is held. */
export function runsWhenHeld(name: string): boolean {
  return !!JOBS[name]?.keepsGoing;
}
