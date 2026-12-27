// Briefing types and settings. The `canvas:morning-briefing` workflow produces
// the briefing; Main stores its collection, shows it and records feedback.

import type { BriefingMemoryRow } from '$lib/constants/briefing';
export {
  SETTINGS_ENABLED_KEY,
  SETTINGS_TOPICS_KEY,
  type BriefingMemoryRow,
} from '$lib/constants/briefing';

// Re-exported so nothing that already imported them from here had to change.
export { BRIEFINGS_COLLECTION, FEEDBACK_COLLECTION, briefingDateLabel } from '$lib/constants/briefing';

/**
 * The canvas workflow that actually produces the briefing. It gathers the
 * signals, composes a verified fact sheet, sends the WhatsApp summary and
 * writes the detail into the `briefings` collection for /jkai/daydreams/briefing.
 */
export const BRIEFING_WORKFLOW_NAME = 'canvas:morning-briefing';

export const SYSTEM_ACTOR = 'system';

// `workflow:*` is required because the briefing is written by the
// canvas:morning-briefing workflow, whose datastore actor is `workflow:<id>`.
export const BRIEFING_PERMS = {
  read: ['owner', 'jkai', 'system', 'workflow:*'],
  write: ['system', 'owner', 'workflow:*'],
  delete: ['owner', 'system'],
};

/** One gathered signal and whether it actually produced anything. */
export interface BriefingSourceRow {
  key: string;
  label: string;
  status: 'ok' | 'failed' | 'stale' | 'empty';
  /** The value when ok, the reason when not. */
  detail: string;
  error?: string | null;
}

export interface BriefingFactRow {
  section: string;
  label: string;
  value: string;
  source: string;
  /** Where the fact can be checked — a room of the hub, a thought's drill. */
  href?: string | null;
  /** 0–100, how strongly the composer put it forward (from 2026-10-03). */
  salience?: number;
  /** The composer's code-written judgement, e.g. "52m shorter than your average". */
  assessment?: string;
  /** Asks something of the reader today. */
  action?: boolean;
  /** Said word-for-word in the previous day's briefing. */
  repeat?: boolean;
}

/** Whether the written summary survived the draft check (from 2026-10-03). */
export interface BriefingVerification {
  verified: boolean;
  usedFallback: boolean;
  violations: string[];
  rejectedDraft?: string | null;
}

/**
 * The full detail behind a briefing — everything the WhatsApp summary had to
 * leave out, plus the evidence for every claim it made. Written by the
 * `briefing-compose` node so the page and the message share one source of
 * truth; absent on briefings produced before 2026-07-29.
 */
export interface BriefingDetail {
  headline: string;
  dateLabel: string;
  generatedAt: string;
  timezone: string;
  location: Record<string, unknown> | null;
  weather: {
    home: Record<string, unknown> | null;
    here: Record<string, unknown> | null;
    /** True when you are at home, so "here" would duplicate "home". */
    sameSpot: boolean;
  } | null;
  knowledge: { query: string | null; context: string } | null;
  /** Memories learned inside the configured recency window, newest first. */
  memories?: BriefingMemoryRow[];
  facts: BriefingFactRow[];
  gaps: Array<{ section: string; reason: string; required?: boolean; chronic?: boolean; notify?: boolean }>;
  sources: BriefingSourceRow[];
  /** weekday / monday / weekend / travel — what the composer led with. */
  mode?: string | null;
  ranking?: { mode: string; lead: number; repeats: number; feedbackApplied: string[]; comparedWith: string | null } | null;
  verification?: BriefingVerification | null;
  /**
   * The Daydreams block exactly as the WhatsApp message carries it (≤ 8 lines).
   * Written by `briefing-compose` from 2026-09-03; absent on older records.
   */
  daydreamsText?: string;
  /** The local day that block describes, `YYYY-MM-DD`. */
  daydreamsDay?: string | null;
  /**
   * The 19 factor cards, in display order (from 2026-10-27). Absent on older
   * records — every reader treats a missing list as empty.
   */
  factors?: FactorCard[];
  /** Cross-factor observations, most salient first (0–6). Absent on older records. */
  connections?: BriefingConnection[];
  /** What the day came down to, as the message carried it (from 2026-12-27). Absent on older records. */
  matters?: BriefingMatter[];
}

/** One of the day's three (`$lib/today/brief.ts` makes them). */
export interface BriefingMatter {
  /** Where its answers go: the needs list's id, or `note:<id>`. */
  id: string;
  title: string;
  why: string;
  next: string | null;
  by: 'you' | 'jkai';
  due: string | null;
  href: string | null;
}

export const FACTOR_GROUPS = ['Place', 'Body', 'Day', 'Home & family', 'Intelligence', 'Systems'] as const;
export type FactorGroup = (typeof FACTOR_GROUPS)[number];

export type FactorKey =
  | 'location' | 'weather-here' | 'weather-home' | 'air' | 'daylight' | 'trip'
  | 'sleep' | 'readiness' | 'activity'
  | 'calendar' | 'email' | 'todos'
  | 'family' | 'house'
  | 'news' | 'policy' | 'local' | 'intel'
  | 'systems';

export type FactorStatus = 'ok' | 'stale' | 'empty' | 'failed' | 'off';

export interface FactorFact {
  label: string;
  value: string;
  assessment?: string;
  /** Relative (`/jkai/...`) or absolute (a news story). */
  href?: string | null;
  action?: boolean;
}

/** One of the briefing's 19 factors, as SR-Workflows' composer writes it. */
export interface FactorCard {
  key: FactorKey;
  /** 1..19, display order. */
  n: number;
  label: string;
  group: FactorGroup;
  /** An SF Symbol name; the web maps it to a glyph. */
  icon: string;
  status: FactorStatus;
  /** One code-written line; '' when failed or off. */
  headline: string;
  /** 0–100, the max of its facts. */
  salience: number;
  facts: FactorFact[];
  /** The source ledger's one-liner (the reason when not ok). */
  detail: string;
}

export interface BriefingConnection {
  text: string;
  factors: FactorKey[];
  salience: number;
  action?: boolean;
}

export interface BriefingData {
  id: string;
  trigger: 'cron' | 'manual' | 'workflow';
  status: 'running' | 'complete' | 'failed' | 'skipped_disabled';
  startedAt: string;
  finishedAt?: string;
  title: string;
  /** The synthesised digest (markdown). */
  markdown: string;
  /** Which signal sources contributed. */
  sources: string[];
  llmCalls: number;
  costUsd: number;
  error?: string;
  /** Structured evidence — see BriefingDetail. */
  detail?: BriefingDetail;
}

export function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** e.g. "Fri 19 Jul" for a briefing title. */
