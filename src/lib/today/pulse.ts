// src/lib/today/pulse.ts
//
// The menu's live words: "2 waiting for you" beside jkai. PURE.
//
// Counts and short fixed phrases, and nothing else. The menu is on screen
// wherever he is, often with someone beside him, so a title or an error never
// goes in here; `pulse.test.ts` holds that. A place with nothing to say is
// left out, and the menu keeps its own fixed line for it.

import { wentWrong, type WorkflowDay } from '$lib/workflows-client/day';
import { DESK_HREF, type WaitingDelivery } from './today';

export interface PulsePlace {
  /** At most a few words, lower case unless it starts with a capital by nature. */
  text: string;
  /** Something there waits on him; the menu may mark it. */
  needsYou: boolean;
}

export interface NavPulse {
  /** When it was read. */
  at: string;
  /** By the menu row's own href. An absent href has nothing to report. */
  places: Record<string, PulsePlace>;
}

export interface PulseInput {
  needsYou: { deliveries: Pick<WaitingDelivery, 'id'>[] } | null;
  /** How much is on the one list of what needs him. Null when it cannot be told. */
  needs: number | null;
  workflows: Pick<WorkflowDay, 'ran' | 'failed' | 'running' | 'waiting' | 'rows'> | null;
  connections: { needsAttention: number } | null;
  briefing: { day: string } | null;
}

export function navPulse(i: PulseInput, now: Date, today: string): NavPulse {
  const places: Record<string, PulsePlace> = {};
  const say = (href: string, text: string, needsYou = false) => void (places[href] = { text, needsYou });

  if (i.needs) say('/jkai', `${i.needs} waiting for you`, true);

  const ready = i.needsYou?.deliveries.length ?? 0;
  if (ready) say(DESK_HREF, `${ready} to test`, true);

  const w = i.workflows;
  if (w?.waiting.length) say('/jkai/canvas', `${w.waiting.length} waiting for you`, true);
  else if (w?.failed) say('/jkai/canvas', `${w.failed} failed today`, w.rows.some(wentWrong));
  else if (w?.running) say('/jkai/canvas', `${w.running} running now`);
  else if (w?.ran) say('/jkai/canvas', `${w.ran} ran today`);

  const broken = i.connections?.needsAttention ?? 0;
  if (broken) say('/admin/connections', `${broken} ${broken === 1 ? 'needs' : 'need'} fixing`, true);

  if (i.briefing?.day === today) say('/jkai/daydreams/briefing', "Today's is in");
  return { at: now.toISOString(), places };
}
