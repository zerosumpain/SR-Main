/**
 * Tell the owner when somebody dies in Wildmind, and once a day what they made.
 *
 * On the pattern of `$lib/server/notify/health-watch`: a timer in the process
 * that owns the scheduler, a row in `notification_watermarks` for what has been
 * said, and `notifyOwner` to say it. What is worth saying, and how a death is
 * told exactly once, are in ./watch (pure, and explained there).
 *
 * It asks for the pulse every minute: a kilobyte or two that Wildmind answers
 * from memory. The next life starts about three minutes after a death, and the
 * pulse still lists that death afterwards, so nothing depends on being quick.
 *
 * It lives here and not beside the health watcher because the owner lane's
 * words may only be read in this folder and by the phone's own routes
 * (owner-boundary.test.ts); what it raises goes to the owner's ledger alone.
 */

import { eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { notificationWatermarks } from '$lib/db/schema';
import { notifyOwner, type NotifyInput } from '$lib/server/notify';
import { PulseSchema, type OwnerPulse } from './owner';
import { ownerLaneOpen, readOwner } from './owner.server';
import {
  RING_MAX,
  blank,
  deathKey,
  deathWords,
  discoveryDue,
  discoveryWords,
  ledgerId,
  localTime,
  parseMemory,
  pulseQuery,
  remember,
  sortDeaths,
  startedAgain,
  type Dealt,
  type Memory,
  type Words,
} from './watch';

const WATERMARK_ID = 'wildmind';
export const CATEGORY = 'wildmind';

/** A minute. A death is told within one of it happening. */
const DEFAULT_MS = 60 * 1000;

let interval: ReturnType<typeof setInterval> | undefined;
let startTimeout: ReturnType<typeof setTimeout> | undefined;
let running = false;
let inFlight: Promise<TickResult> | null = null;
/** Whether the valley answered last time; null before the first. Said once on each change, not every minute. */
let answering: boolean | null = null;

export interface TickResult {
  state: 'read' | 'offline' | 'error';
  /** Deaths this check was the one to tell of, by id. */
  deaths: string[];
  discovery: string | null;
}

/** What a check does outside itself. A test hands it others, to stop it half way. */
export interface Deps {
  /** What was last written down; the first time, `now` as the moment it was switched on, already written. */
  read(now: Date): Promise<Memory>;
  write(memory: Memory): Promise<void>;
  /** Null when the valley does not answer. */
  pulse(query: URLSearchParams): Promise<OwnerPulse | null>;
  /**
   * Raise one thing under a row of its own: `now` when this call wrote it,
   * `before` when it was already there (an earlier try, or the other process),
   * null when it could not be written and must be tried again.
   */
  tell(key: string, words: Words, rest: Pick<NotifyInput, 'severity' | 'url' | 'data'>): Promise<'now' | 'before' | null>;
}

export function startWildmindWatch(): void {
  if (running) return;
  // As the health watcher: with no lane there is nothing to watch, and a failure logged every minute is a log nobody reads.
  if (!ownerLaneOpen()) {
    console.log('[wildmind-watch] the owner lane is not configured — not watching');
    return;
  }
  running = true;

  // A NaN interval makes setInterval fire as fast as it can.
  const raw = parseInt(process.env.WILDMIND_WATCH_MS || '', 10);
  const ms = Number.isFinite(raw) && raw >= 1000 ? raw : DEFAULT_MS;
  console.log(`[wildmind-watch] checking every ${Math.round(ms / 1000)}s`);

  startTimeout = setTimeout(() => {
    startTimeout = undefined;
    void tick();
    interval = setInterval(() => void tick(), ms);
    interval.unref?.();
  }, 30_000);
  startTimeout.unref?.();
}

export function stopWildmindWatch(): void {
  if (startTimeout) clearTimeout(startTimeout);
  startTimeout = undefined;
  if (interval) clearInterval(interval);
  interval = undefined;
  running = false;
}

/** The timer's check: one asked for while another is in flight shares it. Never throws. */
export function tick(now: Date = new Date()): Promise<TickResult> {
  inFlight ??= check(now, real).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

/** One check. Never throws: whatever stops it, the next starts from what was last written down. */
export async function check(now: Date, deps: Deps): Promise<TickResult> {
  const result: TickResult = { state: 'read', deaths: [], discovery: null };
  try {
    const memory = await deps.read(now);
    const wanted = discoveryDue(memory, now);
    let pulse = await deps.pulse(pulseQuery(memory, wanted));
    if (pulse && startedAgain(memory, pulse)) pulse = await deps.pulse(pulseQuery({ ...memory, life: null }, wanted));
    if (!pulse) return { ...result, state: 'offline' };

    let next = await tellDeaths(memory, pulse, now, deps, result);
    if (wanted) next = await tellDiscovery(memory, next, pulse, now, deps, result);
    if (JSON.stringify(next) !== JSON.stringify(memory)) await deps.write(next);
    return result;
  } catch (error) {
    console.error('[wildmind-watch] check failed', error);
    return { ...result, state: 'error' };
  }
}

async function tellDeaths(memory: Memory, pulse: OwnerPulse, now: Date, deps: Deps, result: TickResult): Promise<Memory> {
  const { due, before } = sortDeaths(memory, pulse);
  const dealt: Dealt[] = [...before];
  const quiet = Math.max(0, due.length - RING_MAX);
  let left = 0;
  for (const [i, { death, dealt: it }] of due.entries()) {
    const told = await deps.tell(deathKey(it), deathWords(death, i === due.length - 1 ? quiet : 0), {
      severity: i < quiet ? 'info' : 'alert',
      url: 'sr://wildmind/stats',
      data: { kind: 'death', death: it.id, life: death.life, who: death.who, name: death.name, day: death.day, words: death.words, record: death.record },
    });
    if (!told) {
      left += 1;
      continue;
    }
    dealt.push(it);
    if (told === 'now') result.deaths.push(it.id);
  }
  if (result.deaths.length) console.log(`[wildmind-watch] told of ${result.deaths.join(', ')}`);
  return remember(memory, pulse, dealt, left, now);
}

async function tellDiscovery(memory: Memory, next: Memory, pulse: OwnerPulse, now: Date, deps: Deps, result: TickResult): Promise<Memory> {
  const { discovery } = pulse, best = discovery?.best;
  if (!discovery || !best || !memory.discovery) return next;
  const { day } = localTime(now);
  const told = await deps.tell(`discovery:${day}`, discoveryWords({ ...discovery, best }, memory.discovery.at, now), {
    // Information, which only the loudest level hears. This one reaches every
    // level because its `kind` says so ($lib/server/notify/push-dispatch).
    severity: 'info',
    url: `sr://wildmind/invention?id=${encodeURIComponent(best.id)}`,
    data: { kind: 'discovery', invention: best.id, name: best.name, by: best.by, day: best.day, solves: best.solves, count: discovery.count },
  });
  if (!told) return next;
  if (told === 'now') {
    result.discovery = best.id;
    console.log(`[wildmind-watch] told of ${best.id}, the best of ${discovery.count}`);
  }
  return { ...next, discovery: { life: pulse.life.id, minute: pulse.minute, at: now.toISOString(), day } };
}

// ---------------------------------------------------------------- the real ones

/** What is written down: undefined when nothing is, null when it cannot be read. */
async function readRow(): Promise<Memory | null | undefined> {
  const [row] = await db.select({ snapshot: notificationWatermarks.snapshot }).from(notificationWatermarks).where(eq(notificationWatermarks.id, WATERMARK_ID)).limit(1);
  return row && parseMemory(row.snapshot);
}

const stored = (memory: Memory, at: Date) => ({
  fingerprint: `life ${memory.life ?? '?'}, ${memory.deaths.length} deaths, ${memory.discovery?.day ?? 'no discovery yet'}`,
  snapshot: memory as unknown as Record<string, unknown>,
  updatedAt: at,
});

const real: Deps = {
  async read(now) {
    let memory = await readRow();
    if (memory) return memory;
    const first = blank(now);
    if (memory === undefined) {
      // Whichever process gets here first says when, and the other reads it back.
      await db.insert(notificationWatermarks).values({ id: WATERMARK_ID, ...stored(first, now) }).onConflictDoNothing();
      memory = await readRow();
      if (memory) return memory;
    }
    // Left alone, a row that cannot be read would start the watcher afresh every minute, and it would never tell of anything.
    console.error('[wildmind-watch] what was written down cannot be read; starting again from now');
    await real.write(first);
    return first;
  },

  async write(memory) {
    const values = stored(memory, new Date());
    await db
      .insert(notificationWatermarks)
      .values({ id: WATERMARK_ID, ...values })
      .onConflictDoUpdate({ target: notificationWatermarks.id, set: values });
  },

  async pulse(query) {
    const read = await readOwner('pulse', query, PulseSchema);
    const live = read.state === 'live';
    if (live !== answering) {
      if (!live) console.warn('[wildmind-watch] the valley is not answering; nothing that happens meanwhile is lost');
      else if (answering === false) console.log('[wildmind-watch] the valley is answering again');
      answering = live;
    }
    return read.state === 'live' ? read : null;
  },

  async tell(key, words, rest) {
    const told = await notifyOwner({
      ...rest,
      ...words,
      category: CATEGORY,
      eventId: ledgerId(key),
      dedupeKey: `wildmind:${key}`,
      // WhatsApp is off for this category. Its own words if it is ever turned on, because the usual text puts the site's address before the link.
      whatsappText: `*${words.title}*\n\n${words.body}`,
    });
    // A row was written: raised, or put away unread because the owner has turned this category off.
    if (told.raised || told.reason === 'throttled') return 'now';
    return told.reason === 'duplicate' ? 'before' : null;
  },
};
