import { invalidate } from '$app/navigation';
import { sendAct, type DeskAct } from './desk-act';

/** Doing one thing at a time from a page of work, and saying how it went. */
export function useAct() {
  let busy = $state(false);
  let outcome = $state<{ ok: boolean; text: string; url?: string } | null>(null);
  return {
    get busy() { return busy; },
    get outcome() { return outcome; },
    async act(what: DeskAct): Promise<boolean> {
      busy = true;
      outcome = null;
      outcome = await sendAct(what);
      const { ok } = outcome;
      if (ok) await invalidate('releases:desk');
      busy = false;
      return ok;
    },
  };
}
