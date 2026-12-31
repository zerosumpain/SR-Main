// src/lib/daydream/think/questions.ts
//
// What one think cycle is FOR: a channel, an outcome, and a sentence.
//
// ── Why a question and not a lens ───────────────────────────────────────────
//
// The ponder lens (2026-09-17) rotated what the pack WEIGHTED, and every cycle
// still read the same ~170-card haystack. 74% of first-pass musings were
// echoes, and over 30 days diary/plans took 32% of everything said while chat
// took 0% — there was no chat channel at all. Rotating emphasis over a fixed
// haystack is not rotating attention.
//
// A question is narrower on purpose. It names where the cycle STARTS (the
// channel) and what kind of thing it is trying to produce (the outcome), and
// the cycle then goes and fetches only what that question needs. The channel is
// a starting point, not a fence: "the house's heating against how he slept"
// starts in the house and ends in health, and that is the shape wanted.
//
// ── Even, on two axes at once ───────────────────────────────────────────────
//
// The owner's ask was attention spread EQUALLY across his channels, and the
// outcomes are a second axis with the same requirement. Rotating each
// independently would pair them at random, including pairs that make no sense
// (a build proposal out of a chat thread, money analysis of a heart rate). So
// the pairing is a fixed schedule — each channel gets eight visits per period,
// each outcome its OUTCOME_SHARE — and the skip table below is what the
// schedule is checked against. Both are pinned by tests.
//
// Clock-derived, like `ponder/lens.ts`: no cursor row to drift, a restart
// cannot reset the rotation, and two boxes agree. PURE — no db, no model.

export const CHANNELS = ['health', 'home', 'mail', 'chat', 'diary', 'money', 'research'] as const;
export type Channel = (typeof CHANNELS)[number];

export const OUTCOMES = [
  'correlate',
  'efficiency',
  'quality_of_life',
  'research',
  'build',
  'health_plan',
  'suggest',
  'money_analysis',
] as const;
export type Outcome = (typeof OUTCOMES)[number];

/**
 * One question every four hours, so four or five in a waking day, unless he
 * moves the pace (`../pace.ts`), which passes its own length to `slotAt`.
 *
 * It was 45 minutes until 2026-12-23. In the 30 days before, 268 cycles ran and
 * 183 wrote nothing, on 10.5M prompt tokens. The heartbeat still wakes every 45
 * minutes (`daydream-think.ts`): that is what finds a quiet moment inside the
 * slot, and what sends reminders and tracker results on time.
 */
export const THINK_CADENCE_MS = 4 * 60 * 60_000;

/**
 * Pairs that make no sense, and why. A pair here never appears in SCHEDULE.
 *
 * The research rule is the one that matters for safety rather than taste: a
 * research cycle reads the open web, so it may hold no private data, so it can
 * only ever produce research or a suggestion — and the research OUTCOME needs
 * the web, so it can only come from a research cycle. See `tools.ts`.
 */
export const SKIP: ReadonlyArray<readonly [Channel, Outcome, string]> = [
  // Research ↔ research/suggest, both ways.
  ['research', 'correlate', 'a research cycle holds no owner data to correlate'],
  ['research', 'efficiency', 'a research cycle holds no owner data'],
  ['research', 'quality_of_life', 'a research cycle holds no owner data'],
  ['research', 'build', 'a build proposal needs the owner data a research cycle cannot hold'],
  ['research', 'health_plan', 'a health plan needs health data a research cycle cannot hold'],
  ['research', 'money_analysis', 'a research cycle holds no owner data'],
  ['health', 'research', 'the research outcome needs the web, which private cycles never get'],
  ['home', 'research', 'the research outcome needs the web'],
  ['mail', 'research', 'the research outcome needs the web'],
  ['chat', 'research', 'the research outcome needs the web'],
  ['diary', 'research', 'the research outcome needs the web'],
  ['money', 'research', 'the research outcome needs the web'],
  // Nonsense pairs.
  ['chat', 'build', 'the spec names it: a chat thread is not a build brief'],
  ['chat', 'health_plan', 'a training week does not start in a chat thread'],
  ['chat', 'money_analysis', 'there is no money in a chat thread'],
  ['health', 'money_analysis', 'there is no money in a heart rate'],
  ['home', 'money_analysis', 'there is no energy-cost data to analyse'],
  ['home', 'suggest', 'an activity or reading suggestion does not start in the sensors'],
  ['mail', 'correlate', 'mail metadata is counts of other people, not his days'],
  ['mail', 'health_plan', 'a training week does not start in the inbox'],
  ['mail', 'suggest', 'an activity or reading suggestion does not start in the inbox; what the mail says has its own cycle (`mail-room.ts`)'],
  ['money', 'health_plan', 'a training week does not start in spend rows'],
  ['money', 'suggest', 'a reading suggestion does not start in spend rows'],
] as const;

const SKIPPED = new Set(SKIP.map(([c, o]) => `${c}|${o}`));

export function isSkipped(channel: Channel, outcome: Outcome): boolean {
  return SKIPPED.has(`${channel}|${outcome}`);
}

/**
 * Each channel's eight visits per period, in order.
 *
 * A 7 × 8 table whose rows each sum to 8 (every channel an equal share), with
 * a zero wherever SKIP says so. The columns were all 7 until 2026-10-16; they
 * are now OUTCOME_SHARE. The research row is forced — the research outcome can
 * only come from here, so seven of its eight visits are research. Within a
 * row, repeats are spread apart so a channel never asks the same kind of
 * question twice running.
 *
 * Why health_plan has 3 and not 7: a week's plan is ONE living note now
 * (`subjects.ts`, key `plan:current`). At 7 visits the loop wrote ~50 plans in
 * 22 days, about four versions of the same week every day — the best-rated
 * kind (25 useful), written ten times more often than the week changes. Three
 * visits is about one look a day; the four freed visits went to efficiency
 * (home ×2 and health — 4 of 12 rated useful there) and money_analysis (diary).
 * At four hours a slot, three visits is about two looks a week.
 * The home and diary plan visits were the ones cut; diary × health_plan stays
 * because it was the best pair of all (7 of 23).
 */
export const SCHEDULE: Readonly<Record<Channel, readonly Outcome[]>> = {
  health: ['correlate', 'health_plan', 'efficiency', 'quality_of_life', 'correlate', 'suggest', 'efficiency', 'quality_of_life'],
  home: ['correlate', 'efficiency', 'quality_of_life', 'correlate', 'efficiency', 'quality_of_life', 'correlate', 'efficiency'],
  mail: ['money_analysis', 'efficiency', 'quality_of_life', 'money_analysis', 'efficiency', 'money_analysis', 'quality_of_life', 'efficiency'],
  chat: ['suggest', 'quality_of_life', 'correlate', 'suggest', 'efficiency', 'suggest', 'quality_of_life', 'suggest'],
  diary: ['health_plan', 'efficiency', 'money_analysis', 'correlate', 'health_plan', 'quality_of_life', 'suggest', 'money_analysis'],
  money: ['money_analysis', 'efficiency', 'money_analysis', 'correlate', 'money_analysis', 'efficiency', 'money_analysis', 'correlate'],
  research: ['research', 'research', 'research', 'suggest', 'research', 'research', 'research', 'research'],
};

/** Visits per outcome per 56-slot period — the SCHEDULE's column sums,
 *  pinned so a reshuffle cannot quietly move attention. */
export const OUTCOME_SHARE: Readonly<Record<Outcome, number>> = {
  correlate: 9,
  efficiency: 12,
  quality_of_life: 9,
  research: 7,
  // None since 2026-12-23. The seven visits wrote 74 build notes in October and
  // none was accepted: a cycle that reads his life and never the site cannot
  // know what the site needs. The site reviewer (`$lib/site-review`) can.
  build: 0,
  health_plan: 3,
  suggest: 7,
  money_analysis: 9,
};

/** Visits per channel per period — the length of every SCHEDULE row. */
export const VISITS_PER_PERIOD = 8;

/** Where each channel starts from. Second person, one clause. */
const CHANNEL_FOCUS: Record<Channel, string> = {
  health:
    'his health — sleep, recovery, HRV, resting heart rate, wrist temperature, daylight, workouts, and what /health itself has concluded (tripwires, moves, experiments, forecasts)',
  home:
    'the house — the Home Assistant sensors, heating, lights, doors and presence, and what they were doing while nobody was looking',
  mail:
    'his mail, as facts extracted from it and never the messages themselves — what each thread, attachment and document says (the backlog), who writes and how often, what is owed, due, renewing or waiting on him',
  chat:
    'what he has been asking jkai — the threads he opened, what they were about, when he was up asking them',
  diary:
    'his diary — what is booked, what collides, what the week ahead asks of him',
  money:
    'his money — verified spend rows, what recurs, what renews, what is about to be charged',
  research:
    'his stated interests and notebook topics, read against what the open web says now',
};

/** What each outcome asks for. These are also the outcome DEFINITIONS the
 *  prompt carries, so the rotation and the rules cannot disagree. */
export const OUTCOME_ASK: Record<Outcome, string> = {
  correlate:
    'Find one relationship worth testing between this and another part of his life — mood, who he was with, being away, the diary, his body — and TEST it before you say anything: correlate() for two measures, with a "control" when a third thing could drive both; compare_days() for a kind of day (with family, away, busy). Report the figures — a null result on a sensible question is worth saying once, and a link that vanishes under a control is worth saying too.',
  efficiency:
    'Find one concrete thing that is costing him time or effort for nothing, and propose the specific change.',
  quality_of_life:
    'Find one specific thing that would make his days measurably better, from the evidence, and say exactly what to do.',
  research:
    'Pick one interest or notebook topic and find what is genuinely new or useful about it on the web now. Cite the pages.',
  build:
    'Propose one piece of functionality this site could build for him that the evidence shows he would use. Name what it reads, what it does, and what it would have caught.',
  health_plan:
    'Propose the coming week — training, sleep and recovery — from what the data says now, day by day, alongside what /health already recommends.',
  suggest:
    'Suggest one specific activity or thing to read that fits what the evidence shows about him right now, and say why it fits.',
  money_analysis:
    'Find one concrete anomaly or saving in what he actually pays — a duplicate, a renewal, a price change, a charge that stopped — with the figures.',
};

export interface Question {
  channel: Channel;
  outcome: Outcome;
  /** One sentence the prompt leads with. */
  brief: string;
  /** The clock slot this came from, for the pulse. */
  slot: number;
}

/** The slot a moment falls in. Floor, so a slot is a half-open interval. */
export function slotAt(now: Date, cadenceMs = THINK_CADENCE_MS): number {
  return Math.floor(now.getTime() / cadenceMs);
}

/** While an ambition is on, all but one slot in five are for looking at one (`daydream-think.ts`). */
export const OPEN_EVERY = 5;
/** The slot that stays an open question. By number, so two processes agree. */
export const openSlot = (slot: number): boolean => slot % OPEN_EVERY === OPEN_EVERY - 1;

/**
 * The question for a slot.
 *
 * Channel is `slot mod 7`, so consecutive cycles walk the channels in order; the
 * outcome is that channel's next visit in SCHEDULE. Over any 56 consecutive
 * slots every channel appears exactly 8 times and every outcome its
 * OUTCOME_SHARE.
 *
 * And because a day is exactly six slots at four hours, and 6 mod 7 is 6, each
 * day starts the channel walk one place back — so over a week the 07:00–23:00
 * window sees every channel equally too, rather than the same three every
 * morning. Changing the cadence changes that arithmetic; the test checks it.
 */
export function questionForSlot(slot: number): Question {
  const n = CHANNELS.length;
  const channel = CHANNELS[((slot % n) + n) % n];
  const visit = Math.floor(slot / n);
  const row = SCHEDULE[channel];
  const outcome = row[((visit % row.length) + row.length) % row.length];
  return { channel, outcome, brief: briefFor(channel, outcome), slot };
}

export function questionAt(now: Date, cadenceMs = THINK_CADENCE_MS): Question {
  return questionForSlot(slotAt(now, cadenceMs));
}

export function briefFor(channel: Channel, outcome: Outcome): string {
  return `THIS CYCLE STARTS FROM ${CHANNEL_FOCUS[channel]}. ${OUTCOME_ASK[outcome]}`;
}

/** Research cycles read the web and hold no private data. See tools.ts. */
export function isResearchChannel(channel: Channel): boolean {
  return channel === 'research';
}
