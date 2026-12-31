/**
 * The research step this code is running inside, if any.
 *
 * Platform, not `$lib/research`, so the search function can ask "may I spend?"
 * without importing the feature that sets the answer. The ceiling is enforced
 * here, at the one place money leaves, so it holds whatever a recipe does.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

export interface StepSpend {
  stepId: string;
  sessionId: string | null;
  /** Take one paid search from the run's allowance. False means there is none left: do not search. */
  reservePaidSearch: () => Promise<boolean>;
  /** Take one model call. False means stop and leave the rest for another day. */
  reserveModelCall: () => Promise<boolean>;
}

const store = new AsyncLocalStorage<StepSpend>();

export const runInStep = <T>(spend: StepSpend, fn: () => Promise<T>): Promise<T> => store.run(spend, fn);
export const currentStepSpend = (): StepSpend | null => store.getStore() ?? null;

/** Thrown when a run's allowance is used up. The step ends quietly and the run rests; it is not a failure. */
export class AllowanceSpent extends Error {
  constructor(readonly what: 'paid searches' | 'model calls') {
    super(`This run has used its allowance of ${what}.`);
    this.name = 'AllowanceSpent';
  }
}
