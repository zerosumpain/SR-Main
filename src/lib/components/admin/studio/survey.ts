/**
 * Measure many pages one after another, in one hidden frame the size of a
 * computer screen. A page that will not open, or that sends the frame
 * somewhere else, is left out and counted.
 */
import { FRAME_TICKET_PARAM } from '$lib/constants/frame-ticket-param';
import { measurePage, type Counts } from '$lib/design/score';
import { needsFrameTicket } from '$lib/design/studio-pages';
import type { Tickets } from './tickets';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function surveyPages(
  pages: { route: string; path: string }[],
  tickets: Tickets,
  on: { page: (route: string, counts: Counts | null) => void; stopped: () => boolean },
): Promise<void> {
  const frame = document.createElement('iframe');
  frame.title = 'Measuring';
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, { position: 'fixed', left: '-20000px', top: '0', width: '1440px', height: '900px', border: '0', visibility: 'visible' });
  document.body.appendChild(frame);
  try {
    for (const p of pages) {
      if (on.stopped()) return;
      const query = needsFrameTicket(p.path) && tickets.now ? `?${FRAME_TICKET_PARAM}=${encodeURIComponent(tickets.now)}` : '';
      const loaded = new Promise<void>((r) => (frame.onload = () => r()));
      frame.src = p.path + query;
      await Promise.race([loaded, wait(20_000)]);
      // What a page fetches for itself is part of it.
      await wait(900);
      let counts: Counts | null = null;
      try {
        const d = frame.contentDocument;
        if (d?.body && d.location.pathname === p.path) counts = (await measurePage(d, () => !on.stopped()))?.counts ?? null;
      } catch {
        /* refused: left out */
      }
      if (on.stopped()) return;
      on.page(p.route, counts);
    }
  } finally {
    frame.remove();
  }
}
