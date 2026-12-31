/**
 * Do the steps that are due.
 *
 * Runs on the background process only, called by the `research-steps` heartbeat.
 * Bounded by the clock: no new step starts after `startFor`, and one in hand is
 * told to stop at `stepMs`. A step that fails is recorded on the step, never
 * thrown at the heartbeat, which would pause the whole engine over one bad page.
 */
import { randomUUID } from 'node:crypto';
import { runWithResearchMeter } from '$lib/context/research-meter';
import { AllowanceSpent, runInStep } from '$lib/context/research-step';
import type { ResearchStep } from '$lib/db/schema';
import { claimStep, failStep, finishStep, LEASE_MS, releaseStep, renewStep, reserve } from './queue.server';
import type { StepKind } from './types';

export interface StepContext {
  step: ResearchStep;
  /** Aborts when time is up or the lease is lost. Pass it to every fetch and model call. */
  signal: AbortSignal;
}
export interface StepOutcome {
  /** One plain sentence for the page: "Read 'State of IT' (NAO): 6 findings". */
  note: string;
  result?: unknown;
  skipped?: boolean;
}
export type StepHandler = (ctx: StepContext) => Promise<StepOutcome>;

/** Throw this when trying again cannot help. */
export class GiveUp extends Error {}

const nextMidnight = () => {
  const d = new Date();
  d.setUTCHours(24, 1, 0, 0);
  return d;
};

export async function runStep(step: ResearchStep, worker: string, handler: StepHandler | undefined, stepMs = 100_000): Promise<'done' | 'failed' | 'released'> {
  if (!handler) {
    await failStep(step, worker, `No handler for "${step.kind}"`, { final: true });
    return 'failed';
  }
  const stop = new AbortController();
  const clock = setTimeout(() => stop.abort(new Error('This step ran out of time')), stepMs);
  const beat = setInterval(() => {
    renewStep(step, worker).then((ok) => ok || stop.abort(new Error('Another worker has this step')), () => {});
  }, LEASE_MS / 4);
  const work = () =>
    runInStep(
      {
        stepId: step.id,
        sessionId: step.sessionId,
        reservePaidSearch: () => reserve(step, 'paid'),
        reserveModelCall: () => reserve(step, 'model'),
      },
      () => handler({ step, signal: stop.signal }),
    );
  try {
    const out = await (step.sessionId ? runWithResearchMeter(step.sessionId, work) : work());
    await finishStep(step, worker, { status: out.skipped ? 'skipped' : 'done', note: out.note, result: out.result });
    return 'done';
  } catch (err) {
    // Out of today's allowance is not a fault: the work waits for tomorrow.
    if (err instanceof AllowanceSpent) {
      await releaseStep(step, worker, nextMidnight());
      return 'released';
    }
    await failStep(step, worker, err instanceof Error ? err.message : String(err), { final: err instanceof GiveUp });
    return 'failed';
  } finally {
    clearTimeout(clock);
    clearInterval(beat);
  }
}

export interface DrainResult { done: number; failed: number; released: number }

export async function drain(
  handlers: Partial<Record<StepKind, StepHandler>>,
  opts: { startFor?: number; lanes?: number; stepMs?: number } = {},
): Promise<DrainResult> {
  const until = Date.now() + (opts.startFor ?? 45_000);
  const out: DrainResult = { done: 0, failed: 0, released: 0 };
  const lane = async () => {
    const worker = randomUUID();
    let idle = 0;
    while (Date.now() < until) {
      const step = await claimStep(worker);
      if (!step) {
        // Another lane may be finishing the stage this one is waiting for.
        if (++idle > 3) return;
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      idle = 0;
      out[await runStep(step, worker, handlers[step.kind as StepKind], opts.stepMs)] += 1;
    }
  };
  await Promise.all(Array.from({ length: opts.lanes ?? 3 }, lane));
  return out;
}
