import os from 'node:os';
import { startedSomething } from '$lib/context/activity';
import type { ActivityHandler } from '../types';

/** No new piece starts after this. One in hand finishes. */
const SLICE_MS = 45_000;

/**
 * The one-off review of his old email (`$lib/mail-review`), a slice a minute.
 * Does nothing until he starts one at /admin/ai/mail-review, and nothing once
 * it is ready. What goes wrong is kept on the run and shown on that page, so it
 * is not an `error` here: a run of those would pause the job itself.
 */
export const mailReview: ActivityHandler = {
  name: 'mail-review',
  description: 'Works through a review of old email that the owner started at /admin/ai/mail-review: counts it, reads it, and writes up what it says about him for his yes or no. Idle the rest of the time.',
  defaultCadenceSeconds: 60,
  defaultEnabled: true,
  defaultConfig: {},

  async run() {
    // Prod only, as research-steps: the test machine shares the mailbox and the model budget.
    if (os.hostname() === 'homeserv' && process.env.MAIL_REVIEW_ALLOW_DEV !== '1') {
      return { outcome: 'skipped', summary: 'host is homeserv: the review runs on prod only' };
    }
    const [{ liveDeps, slice }, { loadRun }] = await Promise.all([import('$lib/mail-review/run.server'), import('$lib/mail-review/store.server')]);
    const run = await loadRun();
    if (!run || run.paused || run.phase === 'counted' || run.phase === 'ready') return { outcome: 'ok', summary: 'no review to work on' };
    await startedSomething();
    const r = await slice(await liveDeps(), SLICE_MS);
    return { outcome: 'ok', summary: `${r.phase}: ${r.read} read, ${r.found} found`, details: { phase: r.phase, read: r.read, found: r.found } };
  },
};
