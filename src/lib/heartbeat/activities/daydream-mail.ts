import { getSetting } from '$lib/server/models/settings';
import { shouldWait } from '$lib/heartbeat/idle';
import { listChatJobs } from '$lib/jkai/chat/activity';
import { aheadOfTheDay, quotaGuard, type Depth } from '$lib/daydream/budget';
import { patienceMs } from '$lib/daydream/pace';
import { loadPace, sitsOut } from '$lib/daydream/pace.server';
import { resolveDaydreamModel } from '$lib/daydream/model';
import { runThink } from '$lib/daydream/think/run';
import { SETTINGS_ENABLED_KEY, errMsg } from '$lib/daydream/types';
import { checkWords, type Look } from '$lib/daydream/looks';
import { itemText } from '$lib/daydream/mail-room';
import { seatsFirst } from '$lib/daydream/rank';
import type { ActivityHandler } from '../types';
import { startedSomething } from '$lib/context/activity';

const NAME = 'daydream-mail';

interface MailConfig {
  /** Wait if the owner messaged inside this window, for an hour at most (`shouldWait`). */
  idleWindowMinutes?: number;
  /** Backlog rows looked at in one cycle. */
  batch?: number;
}

const DEFAULTS: Required<MailConfig> = { idleWindowMinutes: 20, batch: 12 };

/** The items are already on cards, so the rounds are for checking, not finding. */
const ROUNDS_BY_DEPTH: Record<Depth, number> = { minimal: 2, standard: 3, deep: 4 };

/**
 * The mail backlog drain — what his mail, calendar and documents say, a dozen
 * items at a time.
 *
 * SR-Jkai-Core reads each thread, entry and document once and stores FACTS
 * (`source_backlog`, spec 2026-11-15-source-backlog). This activity takes the
 * unconsidered rows that still have something ahead of them, puts them in
 * front of a think cycle as cards, and records what came of each: a note,
 * nothing, or — without a model call — "reachable in aggregate only". The
 * message itself is never read here.
 *
 * New rows and the back catalogue (rows passed over before the model was shown
 * its cards) are ONE queue, ranked by how recent they are, a date still ahead,
 * an ask and what is at stake (`rank.ts`). The best dozen are looked at, and
 * the whole look is kept: scores, what it read, what came of each and why.
 *
 * A note reaches his phone only when its item is time-critical
 * (`timeCritical`), inside the same daily allowance as every other daydream
 * note; the rest wait in the Mail room and the Sunday digest.
 *
 * With an ambition on it looks half as often, to pay for the looks at it. A
 * time-critical item does not wait: the other wakes take those and nothing else.
 *
 * Spends the same Codex caps as the think loop — in `SPENDING_ACTIONS`, and
 * `details.quota` below is load-bearing.
 */
export const daydreamMail: ActivityHandler = {
  name: NAME,
  description:
    'The mail backlog drain: on spare cycles, up to a dozen unconsidered backlog items — facts extracted from mail, calendar and documents, never the content — go in front of a think cycle with the private read-only tool set. At most two cited notes; only time-critical ones interrupt, the rest wait in the Mail room. Spends against the Codex caps.',
  defaultCadenceSeconds: 30 * 60,
  defaultEnabled: true,
  defaultActiveHours: { start: '07:00', end: '23:00', tz: 'Europe/London' },
  defaultConfig: DEFAULTS as unknown as Record<string, unknown>,

  async run(ctx) {
    const cfg = { ...DEFAULTS, ...(ctx.config as MailConfig) };
    const now = new Date(ctx.now);

    const enabled = await getSetting<boolean>(SETTINGS_ENABLED_KEY);
    if (enabled === false) {
      return { outcome: 'skipped', summary: 'daydreaming disabled' };
    }

    // Spare cycles means spare — the think loop's two gates.
    const running = ctx.asked ? [] : (await listChatJobs()).filter((j) => j.status === 'running');
    if (running.length > 0) {
      return { outcome: 'skipped', summary: `${running.length} job(s) in flight — not spare` };
    }
    if (!ctx.asked && (await shouldWait(ctx.action.id, cfg.idleWindowMinutes * 60_000, patienceMs(await loadPace())))) {
      return { outcome: 'skipped', summary: 'waiting for a quiet moment, as you were talking to jkai' };
    }

    // Filing rows as aggregate-only is queries, not spend, so it happens
    // before the budget is asked: a thin budget still shortens the queue.
    const { loadQueue, markConsidered } = await import('$lib/daydream/mail-room.server');
    const { openLook, seatsOf } = await import('$lib/daydream/looks.server');
    let queue: Awaited<ReturnType<typeof loadQueue>>;
    try {
      queue = await loadQueue(now, true);
      if (queue.file.length) await markConsidered(queue.file, 'aggregate', now);
    } catch (err) {
      // The table is created by hand at release; before that there is nothing to drain.
      return { outcome: 'skipped', summary: `backlog not readable: ${errMsg(err).slice(0, 120)}` };
    }
    const filed = queue.file.length;
    const filedBit = filed ? ` · ${filed} filed without a look` : '';
    // With an ambition on, every other wake takes only what cannot wait, so no date is met later than it was.
    const datedOnly = !ctx.asked && (await sitsOut(ctx.action, now));
    const waiting = datedOnly ? queue.rows.filter((r) => r.critical) : queue.rows;
    const turn = datedOnly ? { datedOnly: true } : {};
    let order = seatsFirst(waiting, seatsOf(cfg));
    let rows = order.slice(0, seatsOf(cfg));
    const more = (id: string) => queue.repeats.get(id) ?? [];
    if (rows.length === 0) {
      return { outcome: 'skipped', summary: `${datedOnly && queue.rows.length ? 'looked at half as often while you have an ambition on' : 'nothing waiting'}${filedBit}`, details: { filed } };
    }

    const model = await resolveDaydreamModel();
    const guard = quotaGuard({ action: NAME, isCodexModel: model.provider === 'codex', now });
    const verdict = await guard.check();
    const budget = verdict.status;
    if (!verdict.allowed) {
      return { outcome: 'skipped', summary: `budget: ${verdict.reason}${filedBit}`, details: { budget, filed } };
    }

    // The back catalogue is thousands, a look is about a fiftieth of a day's
    // allowance, and at a fast pace it would all be gone by eight in the
    // morning. So once the day is ahead of its share, only what is new is looked at.
    if (!ctx.asked && aheadOfTheDay(budget)) {
      order = seatsFirst(waiting.filter((r) => !r.older), seatsOf(cfg));
      rows = order.slice(0, seatsOf(cfg));
      if (rows.length === 0) return { outcome: 'skipped', summary: `nothing new; ${queue.older} older ones wait, to leave some of today's allowance for later${filedBit}`, details: { budget, filed } };
    }

    const older = rows.filter((r) => r.older).length;
    await guard.begin();
    await startedSomething();
    const live = await openLook({ kind: 'mail', items: rows.map((r) => ({ id: r.item.id, score: r.rank.score, points: r.rank.points, older: r.older })), groups: [] }, now);
    let result;
    try {
      result = await runThink({
        now,
        maxRounds: ROUNDS_BY_DEPTH[budget.plan.depth],
        drain: { items: rows.map((r) => ({ id: r.item.id, text: itemText(r.item), critical: r.critical })), older },
        onStep: live.step,
        onCheck: live.checking,
      });
    } catch (err) {
      return { outcome: 'error', summary: errMsg(err), details: turn };
    } finally {
      await live.close();
    }
    const quota = await guard.end();

    // A model that never answered looked at nothing: the rows stay queued.
    // One that answered badly did look, and asking again would loop on it.
    const looked = !(result.error && result.rounds === 0);
    const noted = new Map<string, string>();
    if (looked) {
      for (const d of result.drained ?? []) {
        await markConsidered(d.itemIds, 'note', now, d.thoughtId);
        d.itemIds.forEach((id) => noted.set(id, d.thoughtId));
      }
      await markConsidered(rows.map((r) => r.item.id).filter((id) => !noted.has(id)), 'nothing', now);
      // The newest was looked at, and spoke for them.
      const spokenFor = rows.flatMap((r) => more(r.item.id));
      if (spokenFor.length) await markConsidered(spokenFor, 'aggregate', now);
    }
    const held = new Set((result.checks ?? []).filter((c) => c.went === 'held').map((c) => c.id));
    const look: Look = {
      kind: 'mail',
      waiting: queue.rows.length,
      missed: order.slice(rows.length).reduce<number | null>((m, r) => Math.max(m ?? 0, r.rank.score), null),
      items: rows.map(({ item, rank, older }) => ({
        id: item.id, score: rank.score, points: rank.points, older, ...(more(item.id).length ? { more: more(item.id).length } : {}), came: !looked ? 'unread' : !noted.has(item.id) ? 'passed' : held.has(noted.get(item.id)!) ? 'held' : 'note',
        ...(noted.has(item.id) ? { noteId: noted.get(item.id) } : {}), ...(!noted.has(item.id) && result.passed[item.id] ? { why: result.passed[item.id] } : {}),
      })),
      groups: [],
      steps: result.steps,
      refused: result.rejected,
      checks: result.checks ?? [],
    };
    const toGo = queue.older - (looked ? older : 0);

    const n = result.notes;
    // All three are in the look.
    const { steps: _steps, passed: _passed, checks: _checks, ...rest } = result;
    const urgent = rows.filter((r) => r.critical).length;
    const bits = [
      `${rows.length} item${rows.length === 1 ? '' : 's'}${urgent ? ` (${urgent} time-critical)` : ''}`,
      ...(queue.older ? [`${older} from the back catalogue, ${toGo} to go`] : []),
      ...(filed ? [`${filed} filed without a look`] : []),
      `${result.toolCalls} tool call${result.toolCalls === 1 ? '' : 's'}${result.toolFailures ? ` (${result.toolFailures} failed)` : ''}`,
      `${n.proposed} note${n.proposed === 1 ? '' : 's'} (${n.created} new${n.merged ? `, ${n.merged} merged` : ''}${n.suppressed ? `, ${n.suppressed} held` : ''})`,
      ...checkWords(result.checks),
      ...(result.notified ? [`${result.notified} sent`] : []),
      ...(result.acted ? [`${result.acted} done by itself`] : []),
      ...(result.quiet ? [`${result.quiet} kept for the Mail room`] : []),
      ...(result.untold ? [`${result.untold} done but NOT told (push failed)`] : []),
      // The fabrication meter. Always reported — a quiet audit is a claim.
      `audit dropped ${result.rejected.length}`,
      ...(looked ? [] : ['rows left queued']),
    ];
    if (result.error) bits.push(`error: ${result.error}`);

    return {
      outcome: result.error && n.proposed === 0 ? 'error' : 'ok',
      summary: bits.join(' · '),
      details: {
        // Load-bearing: budget.ts reads this key back to enforce the caps.
        quota,
        depth: budget.plan.depth,
        model: model.modelId,
        ...rest,
        items: rows.length,
        filed,
        ...turn,
        // Drawn by /jkai/daydreams/working.
        look,
      },
    };
  },
};
