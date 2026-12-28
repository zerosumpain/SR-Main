// What a member sees of the owner's build machinery: jkai · develop and the
// daydream impact room ($lib/access/catalogue).
//
// The admin showcase's rule ($lib/server/showcase), for more rooms: a page's
// LOAD (or an API's handler) strips what is personal or secret before it
// returns, never the template, because everything a load returns is serialised
// into __data.json whether the page draws it or not.
//
// Every helper here is an ALLOW list. A field added to a source type later is
// dropped for members until someone decides it is safe, rather than shipped
// because nobody thought to strip it. Pure: no server imports, so each rule is
// unit-tested on its own (index.test.ts).

import type { DoctorRunData, NarrativeRun, PhaseName, PhaseRecord } from '$lib/workflows-client/doctor-client';

// ── develop ──────────────────────────────────────────────────────────────────

/**
 * An archive row with nothing but its shape: the prompt, conversation, model,
 * git, budget and serve config are the owner's; what it cost is spend, which
 * the member hub never shows.
 */
export function memberArchiveRow<
  T extends {
    id: string;
    title: string | null;
    status: string;
    outcome: string | null;
    planStatus: string | null;
    origin: string | null;
    publishedSlug: string | null;
    projectSlug?: string | null;
    cardTitle: string | null;
    cardBlurb: string | null;
    cardTag: string | null;
    iterationCount: number;
    createdAt: string | Date;
  },
>(b: T) {
  return {
    id: b.id,
    title: b.title,
    // The page falls back to the prompt for an untitled build; a member's
    // fallback is nothing, so the prompt never has to ship.
    prompt: '',
    status: b.status,
    outcome: b.outcome,
    planStatus: b.planStatus,
    origin: b.origin,
    gitTargetConfig: null,
    publishedSlug: b.publishedSlug,
    projectSlug: b.projectSlug ?? null,
    serveConfig: null,
    cardTitle: b.cardTitle,
    cardBlurb: b.cardBlurb,
    cardTag: b.cardTag,
    iterationCount: b.iterationCount,
    tokensUsed: null,
    createdAt: b.createdAt,
  };
}

// ── doctor ───────────────────────────────────────────────────────────────────

/** A doctor night as numbers: no actions, no report, no phase detail, no cost. */
export function memberDoctorRun(r: NarrativeRun): NarrativeRun {
  const d = r.data ?? ({} as DoctorRunData);
  const phases = {} as Record<PhaseName, PhaseRecord>;
  for (const [name, p] of Object.entries(d.phases ?? {}) as Array<[PhaseName, PhaseRecord]>) {
    phases[name] = { status: p.status, ms: p.ms };
  }
  return {
    runId: r.runId,
    createdAt: r.createdAt,
    data: {
      status: d.status,
      trigger: d.trigger,
      startedAt: d.startedAt,
      finishedAt: d.finishedAt,
      phases,
      llmCalls: d.llmCalls,
      tokensIn: d.tokensIn,
      tokensOut: d.tokensOut,
      costUsd: 0,
      workflowsFailing: d.workflowsFailing,
      signaturesSeen: d.signaturesSeen,
      autoApplyEnabled: d.autoApplyEnabled,
      breakerEnabled: d.breakerEnabled,
      fixesApplied: d.fixesApplied,
      fixesReverted: d.fixesReverted,
      fixesRefusedSensitive: d.fixesRefusedSensitive,
      schedulesQuarantined: d.schedulesQuarantined,
      proposalsOpened: d.proposalsOpened,
      findingsResolved: d.findingsResolved,
      whatsappDelivered: d.whatsappDelivered,
      actions: [],
      report: '',
    },
  };
}

// ── links ────────────────────────────────────────────────────────────────────

/**
 * True when a link on an opened page leads somewhere this viewer can go. The
 * owner passes no `reach` and follows everything; a member follows only a page
 * their grants open (`memberReach`, from the /jkai layout). A `[param]` page
 * is never in reach, so a link into the owner's rows (a canvas, a feature
 * workspace) is hidden rather than left to 403.
 */
export function mayFollow(href: string, reach: readonly string[] | null | undefined): boolean {
  if (!reach) return true;
  return reach.includes(href.split(/[?#]/)[0]);
}
