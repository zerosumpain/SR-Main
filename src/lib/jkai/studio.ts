/**
 * Studio build creator.
 *
 * Mirrors `forge.ts`: one place that creates a preconfigured build so every
 * entry point — the API route, the `studio_build` chat tool, the builds UI —
 * produces an identical row.
 *
 * A Studio build turns a challenge statement into a multi-chapter interactive
 * explainer published at /projects/<slug>/. See
 * 2026-08-10-jkai-studio-explainer-builds-design.md in the Drive archive linked
 * from docs/README.md.
 */
import { db } from '$lib/db';
import { jkaiBuilds } from '$lib/db/schema';
import { eq } from 'drizzle-orm';
import { builderClient } from '$lib/jkai/builder-client';
import { resolveBuilderModel } from '$lib/server/models/workload-settings';
import { withoutOpencodeGo } from '$lib/constants/opencode-go';
import type { ModelContext } from '$lib/server/models/types';
import { snapshotPrice } from '$lib/server/models/price-snapshot';
import type { BudgetConfig } from './types';
import { RESEARCH_MODES, type ResearchMode } from './research-brief';

/**
 * Deeper than the app default (25 iterations / 1M tokens per hour / 120 min).
 *
 * The tokens-per-hour rise is the load-bearing change. `checkBudget` sums every
 * iteration in the trailing hour, failed ones included — correctly, after build
 * #126 spent 3.08M tokens across three iterations while only one completed
 * iteration's 490k was visible. But a chapter is a large unit of work, and at
 * 1M/hour a single 800k chapter sleeps the build for the rest of the hour.
 *
 * maxCostUsd is the real backstop and the number to tune: 15 is a first guess,
 * not a measurement. Calibrate on the first three builds.
 */
export const STUDIO_BUDGET: BudgetConfig = Object.freeze({
  maxIterations: 20,
  maxTotalMinutes: 480,
  maxTokensPerHour: 3_000_000,
  maxTokensPerIteration: 900_000,
  activeMinutesPerHour: 50,
  maxCostUsd: 15,
  maxIdleIterations: 3,
});

/**
 * Input caps live here, not on the route.
 *
 * There are two entry points and only one of them is an HTTP route: the
 * `studio_build` chat tool is registered in the `builds` toolset, so a running
 * build's own agent can start a Studio build over the tool bridge without ever
 * touching /api/jkai/studio's validation. Capping in the shared creator is the
 * only place both inherit it. Throw rather than truncate — a silently halved
 * challenge produces a confidently wrong syllabus, and the caller cannot tell.
 */
export const MAX_CHALLENGE_LEN = 4_000;
export const MAX_TITLE_LEN = 200;

export async function createStudioBuild({
  challenge,
  title,
  researchMode = 'extend',
  modelContext,
}: {
  challenge: string;
  title?: string;
  /** See ResearchMode in research-brief.ts. Defaults to 'extend'. */
  researchMode?: ResearchMode;
  /**
   * The chat session's pinned model, when this was started from a pinned thread.
   *
   * Passed in rather than read from the ambient chat context because this is
   * also the entry point for `POST /api/jkai/studio` (the service-token lane),
   * which has no chat at all — an ambient read there would be a silent null and
   * the parameter makes the difference visible at both call sites.
   */
  modelContext?: ModelContext;
}): Promise<{ buildId: string }> {
  // The single choke point. drizzle's `enum` on a text column is a TypeScript
  // hint only — it emits no CHECK constraint — and the insert below is
  // `as never`, which disables type checking on the values object. So an
  // unvalidated string from any caller would land in the column verbatim.
  if (!RESEARCH_MODES.includes(researchMode)) {
    throw new Error(
      `createStudioBuild: unknown researchMode '${researchMode}' (expected ${RESEARCH_MODES.join(', ')}).`,
    );
  }
  const trimmed = challenge.trim();
  if (!trimmed) throw new Error('createStudioBuild: challenge is required');
  if (trimmed.length > MAX_CHALLENGE_LEN) {
    throw new Error(
      `createStudioBuild: challenge too long (${trimmed.length} chars, max ${MAX_CHALLENGE_LEN})`,
    );
  }
  const trimmedTitle = title?.trim();
  if (trimmedTitle && trimmedTitle.length > MAX_TITLE_LEN) {
    throw new Error(
      `createStudioBuild: title too long (${trimmedTitle.length} chars, max ${MAX_TITLE_LEN})`,
    );
  }

  const ctx = withoutOpencodeGo(modelContext ?? (await resolveBuilderModel()));
  const priceSnapshot = await snapshotPrice(ctx);

  const [build] = await db
    .insert(jkaiBuilds)
    .values({
      title: trimmedTitle || `Studio: ${trimmed.slice(0, 60)}`,
      prompt: trimmed,
      origin: 'studio',
      // Design enforcement stays ON. Only the mounted worked example changes —
      // the linter was never the problem, the admin-list-page reference was.
      enforceDesignSystem: true,
      // No human approval gate: the research brief and the plan self-approve.
      planStatus: 'approved',
      budgetConfig: { ...STUDIO_BUDGET },
      chapterPlan: [],
      researchMode,
      modelProvider: ctx.provider,
      modelId: ctx.modelId,
      priceSnapshot,
    } as never)
    .returning();

  try {
    await builderClient.startBuild(build.id);
  } catch (err) {
    // Record WHY, not just that. This marked the row `failed` with a null
    // `failure` and rethrew, so the reason existed only in the POST response —
    // gone the moment the tab moved on, which for a studio build is instantly,
    // because the form navigates to /jkai/builds/<id> on success. Three builds
    // in the production history carry status='failed' with no envelope at all
    // and there is now no way to learn what happened to them.
    //
    // This is the sidecar-unreachable path specifically: the row is written and
    // the handoff is what failed, so it is a tooling problem rather than
    // anything the prompt did.
    await db
      .update(jkaiBuilds)
      .set({
        status: 'failed',
        failure: {
          kind: 'tooling_unavailable',
          message:
            `The build was created but the builder sidecar would not start it: ` +
            `${err instanceof Error ? err.message : String(err)}. ` +
            `Check jkai-builder.service on the build host.`,
          attempts: 1,
        },
      })
      .where(eq(jkaiBuilds.id, build.id));
    throw err;
  }

  return { buildId: build.id };
}
