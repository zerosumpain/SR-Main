// src/lib/daydream/joined/shape.ts
//
// How a join is stored on a note, and read back. PURE, and imports nothing: the
// pages that say where a note came from read it in the browser.

export const STREAMS = ['email', 'calendar', 'file', 'trip', 'chat', 'research', 'activity', 'place', 'family', 'recording'] as const;
export type Stream = (typeof STREAMS)[number];

export const STREAM_LABEL: Record<Stream, string> = {
  email: 'Email', calendar: 'Calendar', file: 'Document', trip: 'Trip', chat: 'Chat',
  research: 'Research', activity: 'Activity', place: 'Place', family: 'Family movement', recording: 'Recording',
};

/** "Calendar, email and document". */
export function streamsInWords(streams: readonly Stream[]): string {
  const names = [...new Set(streams)].map((x, i) => (i ? STREAM_LABEL[x].toLowerCase() : STREAM_LABEL[x]));
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** What there is to gain or lose. */
export const STAKES = ['money', 'time', 'risk', 'people', 'health', 'plans'] as const;
export type Stake = (typeof STAKES)[number];
export const STAKE_LABEL: Record<Stake, string> = { money: 'Money', time: 'Time', risk: 'Something to miss', people: 'People', health: 'Health', plans: 'Plans' };

export const WORTH_EVIDENCE_KIND = 'think-worth';
export const JOINED_EVIDENCE_KIND = 'think-joined';
/** What tied it together (`lift.ts`): "answer+subject", and the parts of his life that met. */
export const BASIS_EVIDENCE_KIND = 'think-basis';

export interface JoinedPart {
  /** What it is in its own stream: `email:<id>`, `file:<id>` … */
  ref: string;
  stream: Stream;
  title: string;
  href: string | null;
  /** Not for a screen others can see. */
  quiet: boolean;
}

/** What a stored note joins and why it matters, or null for any other note. */
export function readJoined(evidence: unknown): { stake: Stake; worth: number; why: string; parts: JoinedPart[] } | null {
  if (!Array.isArray(evidence)) return null;
  const refs = evidence.filter((e): e is { kind: string; id: string; note?: string } => !!e && typeof e === 'object' && typeof e.kind === 'string' && typeof e.id === 'string');
  const w = refs.find((e) => e.kind === WORTH_EVIDENCE_KIND);
  const [said, worth] = (w?.id ?? '').split(':');
  const stake = STAKES.find((s) => s === said);
  if (!w?.note || !stake || !Number.isFinite(Number(worth))) return null;
  const parts = refs.filter((e) => e.kind === JOINED_EVIDENCE_KIND).flatMap((e): JoinedPart[] => {
    const stream = STREAMS.find((s) => e.id.startsWith(`${s}:`));
    try {
      const p = JSON.parse(e.note ?? '') as { title?: unknown; href?: unknown; quiet?: unknown };
      return stream && typeof p.title === 'string' ? [{ ref: e.id, stream, title: p.title, href: typeof p.href === 'string' ? p.href : null, quiet: p.quiet === true }] : [];
    } catch {
      return [];
    }
  });
  return parts.length ? { stake, worth: Number(worth), why: w.note, parts } : null;
}

/** "2027-03-21" as he would write it. The model reads the first; he reads this. */
export const datesInWords = (text: string): string => text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (d) => {
  const at = new Date(`${d}T00:00:00Z`);
  return Number.isNaN(at.getTime()) ? d : at.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
});

/** What a stored join was tied together by, or null for one from before that was kept. */
export function readBasis(evidence: unknown): { ties: string[]; contexts: string[] } | null {
  const e = Array.isArray(evidence) ? (evidence as Array<{ kind?: unknown; id?: unknown; note?: unknown } | null>).find((x) => x?.kind === BASIS_EVIDENCE_KIND) : null;
  return e && typeof e.id === 'string' ? { ties: e.id.split('+'), contexts: typeof e.note === 'string' && e.note ? e.note.split(' ') : [] } : null;
}
