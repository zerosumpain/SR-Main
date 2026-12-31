import { getSetting } from '$lib/server/models/settings';
import { isUserActive } from '$lib/heartbeat/idle';
import { listChatJobs } from '$lib/jkai/chat/activity';
import { quotaGuard, type Depth } from '$lib/daydream/budget';
import { resolveDaydreamModel } from '$lib/daydream/model';
import { runThink, MAX_ROUNDS } from '$lib/daydream/think/run';
import { SETTINGS_ENABLED_KEY, errMsg } from '$lib/daydream/types';
import { questionLabel } from '$lib/daydream/think/notes';
import { openSlot, questionAt, slotAt } from '$lib/daydream/think/questions';
import { questionMs } from '$lib/daydream/pace.server';
import { lastThinkAt } from '$lib/daydream/think/notes.server';
import { activeNow, dueAmbition } from '$lib/brain/ambitions.server';
import { lookAt } from '$lib/brain/look.server';
import { checkWords } from '$lib/daydream/looks';
import type { ActivityHandler } from '../types';
import { startedSomething } from '$lib/context/activity';

const NAME = 'daydream-think';

interface ThinkConfig {
  /** Skip a run if the owner messaged inside this window — the same
   *  spare-cycles contract ponder and the composer keep. */
  idleWindowMinutes?: number;
}

const DEFAULTS: Required<ThinkConfig> = { idleWindowMinutes: 20 };

/** Tool rounds by budget depth. A round is a model call, so a thin budget buys
 *  a shorter investigation rather than no investigation. */
const ROUNDS_BY_DEPTH: Record<Depth, number> = { minimal: 3, standard: 5, deep: MAX_ROUNDS };

/**
 * The think loop — one question, investigated with tools, 0–2 cited notes.
 *
 * Once every slot of waking time (four hours unless he changes the pace), at the first quiet moment in it, the
 * clock picks a channel × outcome pair (`think/questions.ts`), the model investigates it with ONE of two
 * read-only tool sets (`think/tools.ts`), and whatever survives the citation
 * audit goes to the owner through `notifyOwner`. It never proposes a change to
 * the site: that is `daydream-site-review`. With an ambition on, four slots in five
 * look at one instead.
 *
 * Spends the same Codex caps as ponder and the composer — which is why it is in
 * `SPENDING_ACTIONS` and why `details.quota` below is load-bearing.
 */
export const daydreamThink: ActivityHandler = {
  name: NAME,
  description:
    'The think loop: on spare cycles, one question (channel × outcome, rotated evenly by the clock) is investigated with a read-only tool set — private data or the web, never both — and at most two cited notes are written. Code audits every citation; new notes reach the owner through the daydream notification category. Spends against the Codex caps.',
  defaultCadenceSeconds: 45 * 60,
  defaultEnabled: true,
  defaultActiveHours: { start: '07:00', end: '23:00', tz: 'Europe/London' },
  defaultConfig: DEFAULTS as unknown as Record<string, unknown>,

  async run(ctx) {
    const cfg = { ...DEFAULTS, ...(ctx.config as ThinkConfig) };
    const now = new Date(ctx.now);

    const enabled = await getSetting<boolean>(SETTINGS_ENABLED_KEY);
    if (enabled === false) {
      return { outcome: 'skipped', summary: 'daydreaming disabled' };
    }

    // Trackers that ended get their result now (`act/track.server.ts`) — no
    // model call, and before the spare-cycle gates, so a busy evening does
    // not hold a result back.
    try {
      const { reportFinishedTrackers } = await import('$lib/daydream/act/track.server');
      await reportFinishedTrackers(now);
    } catch (err) {
      console.error(`[daydream] tracker results not sent: ${errMsg(err)}`);
    }

    // Open loops are chased, and Sunday's digest sent, here for the same
    // reason (`act/loops.server.ts`): no model call, and a chase held back by
    // a busy evening can miss the date it was for.
    let chased = 0;
    try {
      const { chaseOpenLoops, sendWeeklyDigest } = await import('$lib/daydream/act/loops.server');
      chased = (await chaseOpenLoops(now)).chased;
      await sendWeeklyDigest(now, async (since) => (await import('$lib/site-review/queue.server')).siteNews(since));
    } catch (err) {
      console.error(`[daydream] open loops not chased: ${errMsg(err)}`);
    }
    const chasedBit = chased ? ` · ${chased} chased` : '';

    // One question a slot, and the slot is as long as the pace he set makes it
    // (`pace.ts`). The activity itself wakes more often, for the work above and
    // to find a quiet moment inside the slot.
    const [last, slotMs] = await Promise.all([lastThinkAt(), questionMs()]);
    if (last && slotAt(last, slotMs) === slotAt(now, slotMs)) {
      const next = new Date((slotAt(now, slotMs) + 1) * slotMs).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
      return { outcome: 'skipped', summary: `this slot's question is done — next from ${next}${chasedBit}` };
    }

    // Spare cycles means spare — ponder's two gates, unchanged.
    const running = (await listChatJobs()).filter((j) => j.status === 'running');
    if (running.length > 0) {
      return { outcome: 'skipped', summary: `${running.length} job(s) in flight — not spare${chasedBit}` };
    }
    if (await isUserActive(cfg.idleWindowMinutes * 60_000)) {
      return { outcome: 'skipped', summary: `owner active in the last few minutes${chasedBit}` };
    }

    const model = await resolveDaydreamModel();
    const guard = quotaGuard({ action: NAME, isCodexModel: model.provider === 'codex', now });
    const verdict = await guard.check();
    const budget = verdict.status;
    if (!verdict.allowed) {
      return { outcome: 'skipped', summary: `budget: ${verdict.reason}`, details: { budget } };
    }

    // With an ambition on, four slots in five are for looking at one (`$lib/brain`) and the
    // fifth stays an open question, told by the slot's number. One with none due is left
    // empty, which saves the allowance. With none said, every slot asks its question.
    if (!openSlot(slotAt(now, slotMs)) && (await activeNow()).length) {
      try {
        const due = await dueAmbition(now);
        if (!due) return { outcome: 'skipped', summary: `this slot is kept for an ambition, and none is due${chasedBit}` };
        await guard.begin();
        // Shown on /jkai/daydreams/working while it runs, without saying which.
        const { openLook } = await import('$lib/daydream/looks.server');
        let shown: ReturnType<typeof openLook> | undefined;
        let looked: Awaited<ReturnType<typeof lookAt>>;
        try {
          looked = await lookAt(due, now, { onStart: () => (shown = openLook({ kind: 'question', items: [], groups: [], question: 'One of your ambitions' }, now)) });
        } finally {
          await (await shown)?.close();
        }
        const quota = await guard.end();
        if (!looked.looked) return { outcome: 'skipped', summary: `${looked.said}${chasedBit}`, details: { quota } };
        return { outcome: 'ok', summary: `an ambition: ${looked.said}${chasedBit}`, details: { quota, depth: budget.plan.depth, ambition: due.id, weighed: looked.weighed } };
      } catch (err) {
        return { outcome: 'error', summary: errMsg(err) };
      }
    }

    await guard.begin();
    await startedSomething();
    // Shown on /jkai/daydreams/working while it runs.
    const { openLook } = await import('$lib/daydream/looks.server');
    const asked = questionAt(now, slotMs);
    const live = await openLook({ kind: 'question', items: [], groups: [], question: questionLabel(asked.channel, asked.outcome) ?? undefined }, now);
    let result;
    try {
      result = await runThink({ now, slotMs, maxRounds: ROUNDS_BY_DEPTH[budget.plan.depth], onStep: live.step, onCheck: live.checking });
    } catch (err) {
      return { outcome: 'error', summary: errMsg(err) };
    } finally {
      await live.close();
    }
    const quota = await guard.end();
    // A research cycle with no interest due asks nothing and spends nothing.
    if (result.skipped) return { outcome: 'skipped', summary: `${result.channel} × ${result.outcome} · ${result.skipped}`, details: { quota, ...result } };

    const n = result.notes;
    const bits = [
      // The question leads, so a week of pulses shows the rotation turning.
      `${result.channel} × ${result.outcome}`,
      `${result.toolCalls} tool call${result.toolCalls === 1 ? '' : 's'}${result.toolFailures ? ` (${result.toolFailures} failed)` : ''}`,
      // `merged` always shown: its absence is how ponder's repetition went
      // unseen for a month.
      `${n.proposed} note${n.proposed === 1 ? '' : 's'} (${n.created} new${n.merged ? `, ${n.merged} merged` : ''}${n.updated ? `, ${n.updated} refreshed` : ''}${n.suppressed ? `, ${n.suppressed} held` : ''}${n.muted ? `, ${n.muted} muted` : ''})`,
      ...(result.subjects?.folded || result.subjects?.revised
        ? [`subjects: ${result.subjects.folded} repeat${result.subjects.folded === 1 ? '' : 's'} folded, ${result.subjects.revised} revised`]
        : []),
      ...(checkWords(result.checks)),
      ...(result.focus ? [`on: ${result.focus.slice(0, 60)}`] : []),
      ...(result.notified ? [`${result.notified} sent`] : []),
      ...(result.acted ? [`${result.acted} done by itself`] : []),
      ...(result.quiet ? [`${result.quiet} kept for the digest`] : []),
      ...(result.untold ? [`${result.untold} done but NOT told (push failed)`] : []),
      ...(chased ? [`${chased} chased`] : []),
      // The fabrication meter. Always reported — a quiet audit is a claim.
      `audit dropped ${result.rejected.length}`,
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
        ...result,
      },
    };
  },
};
