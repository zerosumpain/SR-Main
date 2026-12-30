// src/lib/brain/grant.server.ts
//
// The only road from a plan to a tool. The runner puts a `planGrant` on the
// context of one call; `executeTool` spends it here before the tool runs. A
// grant carries no permission of its own: it names a step, and everything that
// lets the call through is read from the rows at the moment of spending.
//
// `planGrant` is added to ToolExecContext the way `brain` is in
// `acts.server.ts`, so only code in this process can set one: the invoke route
// builds its context field by field and never takes it from a body.

import { and, eq, sql } from 'drizzle-orm';
import { db } from '$lib/db';
import { jkaiPlan, jkaiPlanStep } from '$lib/db/schema';
import { principalArgsHash } from '$lib/tools/principal-intake';
import type { ToolTier } from '$lib/tools/invoke-contract';
import { noHigher, outsideLimits } from './plans';
import { neverInAPlan, seriousOf } from './serious';
import type { Limits } from './types';

export interface PlanGrant {
  planId: string;
  stepId: string;
  generation: number;
  specHash: string;
  /** Who holds the step's lease. */
  worker: string;
}

declare module '$lib/tools/registry-internal' {
  interface ToolExecContext {
    planGrant?: PlanGrant;
  }
}

/** What `plans.server.ts` keeps on the plan about each step, beside the columns. */
export interface PlanDetail {
  checked?: string[];
  touches?: string[];
  /** What the plan had read before its first step. */
  origin?: { private: boolean; strangers: boolean };
  /** Steps whose words are written when they come up. */
  later?: string[];
  /** The tier each call had when he was shown it. */
  tiers?: Record<string, Pick<ToolTier, 'effect' | 'confirm'>>;
  /** His yes to the exact words of one serious or later-written step. */
  yes?: Record<string, { hash: string; by: string; at: string }>;
  /** Which entry, file, post or wish a serious step's id is, looked up by code for its card. */
  named?: Record<string, string>;
  /** Why it has stopped for him. */
  asks?: { step: string; text: string; kind: 'yes' | 'words' } | null;
  runId?: string;
  /** He has seen that it stopped. */
  seen?: boolean;
  declined?: 'him' | 'time' | 'replaced';
}

const no = (why: string) => ({ ok: false as const, why });
const CHANGED = 'The plan has changed or stopped since this step was taken up, so it was not run.';

export async function spendGrant(
  g: PlanGrant,
  call: { tool: string; args: Record<string, unknown>; tier: ToolTier },
): Promise<{ ok: true } | { ok: false; why: string }> {
  const [row] = await db
    .select({ plan: jkaiPlan, step: jkaiPlanStep })
    .from(jkaiPlanStep)
    .innerJoin(jkaiPlan, eq(jkaiPlan.id, jkaiPlanStep.planId))
    .where(and(eq(jkaiPlanStep.id, g.stepId), eq(jkaiPlan.id, g.planId)))
    .limit(1);
  if (!row) return no('There is no such step in that plan.');
  const { plan, step } = row;
  const detail = plan.detail as PlanDetail;
  if (step.tool !== call.tool) return no('That step is for a different tool.');

  const hash = principalArgsHash(call.tool, call.args);
  if (step.argsHash) {
    if (step.argsHash !== hash) return no('The words are not the ones in the plan, so it was not run.');
  } else if (!step.limits) return no('The words for this step have not been written yet.');
  else {
    const wrong = outsideLimits(call.args, step.limits as Limits);
    if (wrong) return no(`It was outside what the plan allows: ${wrong}.`);
    if (seriousOf(call.tool, call.args, call.tier.effect)) return no('That needs your yes to its exact words, so it was not run.');
  }
  if (neverInAPlan(call.tool, call.args)) return no('No plan may do that, so it was not run.');

  const approved = detail.tiers?.[step.id];
  if (!approved || !noHigher(call.tier, approved)) return no('That tool can do more than it could when you said yes, so it was not run.');
  if ((step.serious || detail.later?.includes(step.id)) && detail.yes?.[step.id]?.hash !== hash) {
    return no('That step needs your yes to its exact words first.');
  }

  // One statement: the plan is still the one he approved and still running, the
  // lease is this worker's and has not ended, and a use is left.
  const spent = await db.execute(sql`
    UPDATE ${jkaiPlanStep} AS s SET used = s.used + 1
    FROM ${jkaiPlan} AS p
    WHERE s.id = ${g.stepId} AND p.id = s.plan_id AND p.id = ${g.planId}
      AND p.state = 'running' AND p.approved_at IS NOT NULL
      AND p.generation = ${g.generation} AND p.spec_hash = ${g.specHash}
      AND s.state = 'running' AND s.lease_by = ${g.worker} AND s.lease_until > now()
      AND s.used < s.max_uses
      AND s.tool = ${call.tool} AND s.args_hash IS NOT DISTINCT FROM ${step.argsHash}
    RETURNING s.id`);
  return spent.rows.length ? { ok: true } : no(CHANGED);
}
