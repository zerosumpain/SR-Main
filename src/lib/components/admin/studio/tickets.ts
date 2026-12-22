/**
 * The pass that lets an admin page open in the preview.
 *
 * An admin page refuses to be framed unless its address carries a frame ticket
 * and the request is the owner's (hooks.server.ts, $lib/server/frame-policy).
 * The studio's load mints the first; it lives ten minutes, so it is renewed
 * every four. A renewed ticket is for the next page, so nothing here is
 * reactive: it must not reload the one on screen.
 */
import { act } from './actions';

export interface Tickets {
  now: string | null;
  /** The last try for a fresh one failed, so a refusal can say so. */
  failed: boolean;
  renew: () => Promise<string | null>;
  /** Renew on a timer until the returned function is called. */
  keep: () => () => void;
}

export function makeTickets(first: string | null): Tickets {
  const t: Tickets = {
    now: first,
    failed: false,
    async renew() {
      const r = await act<{ ticket: string }>('frameTicket');
      t.failed = !(r.ok && typeof r.data.ticket === 'string');
      if (r.ok && !t.failed) t.now = r.data.ticket;
      return t.now;
    },
    keep() {
      const timer = setInterval(() => void t.renew(), 4 * 60 * 1000);
      return () => clearInterval(timer);
    },
  };
  return t;
}
