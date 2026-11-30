import { getFromExtracted, postToExtracted } from './extracted-app';

/**
 * The SR app's keynote mode: the talk John is giving now, and Next / Back.
 *
 * Casebook owns the talk. Its presenter view (on the laptop) is the one truth
 * for where the talk is; a phone only sends commands, which that window carries
 * out and reports back (Casebook `server/live.ts`). Casebook's `/talk` answers
 * whichever talk was given most recently, long-polling on `?since=<seq>`, and
 * takes `{slug, deck, cmd}`. Main is only the door: the phone holds a site
 * credential, Casebook's gateway service lane signs the owner.
 *
 * The shape is copied field by field rather than passed through, so nothing
 * Casebook adds later reaches a phone by accident.
 */

const BASE = '/projects/casebook/talk';
/**
 * Casebook holds a long-poll for 12 s; this leaves room for the hop from the
 * VPS to porkserv and back so the phone gets Casebook's answer, not a timeout.
 */
const POLL_MS = 16_000;

export interface NativeTalk {
  live: boolean;
  slug?: string;
  deck?: string;
  title?: string;
  seq?: number;
  slide?: number;
  slides?: number;
  down?: number;
  proof?: boolean;
  heading?: string;
  notes?: string;
  cues?: string[];
  startedAt?: number;
  minutes?: number | null;
  traditional?: boolean;
  canBack?: boolean;
  canNext?: boolean;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : 0);

export function toNativeTalk(raw: unknown): NativeTalk {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (r.live !== true || !str(r.slug) || !str(r.deck)) return { live: false };
  return {
    live: true,
    slug: str(r.slug),
    deck: str(r.deck),
    title: str(r.title),
    seq: int(r.seq),
    slide: int(r.slide),
    slides: int(r.slides),
    down: int(r.down),
    proof: r.proof === true,
    heading: str(r.heading),
    notes: str(r.notes),
    cues: Array.isArray(r.cues) ? r.cues.filter((c): c is string => typeof c === 'string').slice(0, 10) : [],
    startedAt: int(r.startedAt),
    minutes: typeof r.minutes === 'number' ? int(r.minutes) : null,
    traditional: r.traditional === true,
    canBack: r.canBack === true,
    canNext: r.canNext === true,
  };
}

/** The talk now, or once it moves past `since` (Casebook holds the request until then, or 12 s). */
export async function talkNow(since: number | null): Promise<NativeTalk> {
  const path = since === null ? BASE : `${BASE}?since=${since}`;
  return toNativeTalk(await getFromExtracted<unknown>('casebook', path, { timeoutMs: POLL_MS }));
}

export type KeynoteCommand = 'right' | 'left';

/** Next (`right`) or Back (`left`) for the talk named; false when it has ended. */
export async function sendKeynote(slug: string, deck: string, cmd: KeynoteCommand): Promise<boolean> {
  const res = await postToExtracted<{ ok?: unknown }>('casebook', BASE, { slug, deck, cmd }, { timeoutMs: 6000 });
  return res?.ok === true;
}
