// Owner-gated actions on the daydream ledger.
//
// NOT in PUBLIC_PATHS, and must never be: only `/api/daydream/observe` is
// listed there, as an exact path, precisely so this sibling stays behind the
// Auth.js gate. Everything here writes the owner's judgements: verdicts on
// think notes, his rulings on their claims, and the on/off switch. (The engine rooms' actions went with them,
// P4 of the 2026-09-25 simplification; an answer to an idea for the site is
// `/api/pull-requests/idea`.)

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { recordFeedback, unmuteKind } from '$lib/daydream/thought-store';
import { errMsg } from '$lib/daydream/types';

/**
 * One endpoint, an `action` discriminator, because every one of these is the
 * same shape: the owner ruling on something the engine produced. Splitting them
 * across five routes would multiply the surface without adding a distinction.
 */
export const POST: RequestHandler = async ({ request }) => {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'body must be JSON' }, { status: 400 });
  }

  const action = typeof body.action === 'string' ? body.action : '';
  const str = (k: string) => (typeof body[k] === 'string' ? (body[k] as string).trim() : '');

  try {
    switch (action) {
      case 'feedback': {
        const id = str('id');
        const verdict = str('verdict');
        if (!id) return json({ error: 'id is required' }, { status: 400 });
        if (verdict !== 'useful' && verdict !== 'not_useful' && verdict !== 'never_kind') {
          return json({ error: 'verdict must be useful, not_useful or never_kind' }, { status: 400 });
        }
        const res = await recordFeedback(id, verdict, str('note') || undefined);
        // Worth knowing, and it needs something the site cannot do yet: the
        // gap goes on the build list (`act/solution.server.ts`). Soft.
        let filed: string | null = null;
        if (verdict === 'useful') {
          const { fileGapOnAccept } = await import('$lib/daydream/act/solution.server');
          const { backlogPorts } = await import('$lib/site-review/backlog-ports.server');
          filed = (await fileGapOnAccept(id, backlogPorts).catch(() => ({ filed: null }))).filed;
        }
        return json({ ok: true, ...res, filed });
      }

      case 'reason': {
        // His one-tap reason (`reasons.ts`). "Not now" files the note with no
        // verdict; the others set or confirm one through the verdict writer.
        const { isReason } = await import('$lib/daydream/reasons');
        const thoughtId = str('thoughtId');
        const reason = str('reason');
        if (!thoughtId) return json({ error: 'thoughtId is required' }, { status: 400 });
        if (!isReason(reason)) return json({ error: 'reason must be already_knew, not_my_thing, not_now or did_it' }, { status: 400 });
        const { recordReason } = await import('$lib/daydream/reasons.server');
        const res = await recordReason(thoughtId, reason);
        return json({ ok: true, ...res });
      }

      case 'add_note': {
        // Free text, because the closed feedback vocabulary carries a verdict
        // and never a reason, and the reason is the half worth having.
        const thoughtId = typeof body.thoughtId === 'string' ? body.thoughtId : '';
        const text = typeof body.text === 'string' ? body.text : '';
        if (!thoughtId) return json({ error: 'thoughtId is required' }, { status: 400 });
        if (!text.trim()) return json({ error: 'a note needs some words' }, { status: 400 });

        const { addNote } = await import('$lib/daydream/notes');
        try {
          const result = await addNote(thoughtId, text);
          return json({ ok: true, ...result });
        } catch (err) {
          return json(
            { error: err instanceof Error ? err.message : 'could not save that note' },
            { status: 400 },
          );
        }
      }

      case 'file_stale': {
        // "File it" on a note flagged past its date, or every flagged note at
        // once (`all: true`). The server re-reads which notes are flagged.
        const { fileStale } = await import('$lib/daydream/think/notes.server');
        const thoughtId = str('thoughtId');
        if (body.all !== true && !thoughtId) return json({ error: 'thoughtId or all is required' }, { status: 400 });
        const filed = await fileStale(body.all === true ? 'all' : [thoughtId]);
        return json({ ok: true, filed });
      }

      case 'keep_current': {
        const { keepCurrent } = await import('$lib/daydream/think/notes.server');
        const thoughtId = str('thoughtId');
        if (!thoughtId) return json({ error: 'thoughtId is required' }, { status: 400 });
        const until = await keepCurrent(thoughtId);
        if (!until) return json({ error: 'no such note' }, { status: 404 });
        return json({ ok: true, until });
      }

      case 'owner_verdict': {
        // "This is wrong, because …" — or "it was right after all". A ruling
        // on the CLAIM, not the kind: feedback is untouched. His reason
        // becomes the lesson the think loop reads (`owner-verdict.ts`).
        const { parseOwnerVerdict, recordOwnerVerdict } = await import('$lib/daydream/owner-verdict');
        const parsed = parseOwnerVerdict(body);
        if (!parsed.ok) return json({ error: parsed.error }, { status: 400 });
        const result = await recordOwnerVerdict(parsed.thoughtId, parsed.verdict, parsed.why);
        return json({ ok: true, ...result });
      }

      case 'do_it':
      case 'undo_it':
      case 'send_it': {
        // "Do it for me": carry the note's step out now — the tap is the
        // consent (`act/act.server.ts`). Reversible, private kinds only.
        const thoughtId = str('thoughtId');
        if (!thoughtId) return json({ error: 'thoughtId is required' }, { status: 400 });
        const { doIt, undoIt, sendIt } = await import('$lib/daydream/act/act.server');
        // `send_it` is the guided kind's second tap: a draft he has read.
        const result = action === 'do_it' ? await doIt(thoughtId) : action === 'send_it' ? await sendIt(thoughtId) : await undoIt(thoughtId);
        // A refusal is an answer, not a fault: 200 with the reason to show.
        return json(result);
      }

      case 'follow': {
        // Taking a note further (`act/follow.ts`): research, the backlog, a
        // prototype, a watch, a message he sends, a Home Assistant refresh.
        // `op` names the tap; each is the owner's own, on his own note.
        const thoughtId = str('thoughtId');
        const op = str('op');
        if (!thoughtId) return json({ error: 'thoughtId is required' }, { status: 400 });
        const { isFollowOp, runFollow } = await import('$lib/daydream/act/follow.server');
        if (!isFollowOp(op)) return json({ error: `unknown follow-up: ${op || '(none)'}` }, { status: 400 });
        const { backlogPorts } = await import('$lib/site-review/backlog-ports.server');
        return json(await runFollow(thoughtId, op, { description: body.description, entities: body.entities }, backlogPorts));
      }

      case 'solve':
      case 'unsolve': {
        // The note's solution, one press (`act/solution.server.ts`); the
        // second press takes back what can be taken back.
        const thoughtId = str('thoughtId');
        if (!thoughtId) return json({ error: 'thoughtId is required' }, { status: 400 });
        const { runSolution, undoSolution } = await import('$lib/daydream/act/solution.server');
        if (action === 'unsolve') return json(await undoSolution(thoughtId));
        const { backlogPorts } = await import('$lib/site-review/backlog-ports.server');
        return json(await runSolution(thoughtId, backlogPorts));
      }

      case 'stop_tracker': {
        const id = str('trackerId');
        if (!id) return json({ error: 'trackerId is required' }, { status: 400 });
        const { stopTracker } = await import('$lib/daydream/act/track.server');
        return json({ ok: await stopTracker(id) });
      }

      case 'act_calendar': {
        // The one-time choice of where "Do it for me" writes.
        const { chooseCalendar } = await import('$lib/daydream/act/act.server');
        const name = str('calendar');
        if (!name) return json({ error: 'calendar is required' }, { status: 400 });
        const result = await chooseCalendar(name);
        return json(result, { status: result.ok ? 200 : 400 });
      }

      case 'set_autonomy': {
        // His own setting on the ladder: does jkai carry this kind of step out
        // by itself, or wait for a tap. A kind HE sets to ask is never moved
        // forward by the ladder.
        const { AUTO_KINDS } = await import('$lib/daydream/act/autonomy');
        const { setLevel } = await import('$lib/daydream/act/autonomy.server');
        const kind = AUTO_KINDS.find((k) => k === str('kind'));
        const level = str('level');
        if (!kind) return json({ error: 'kind is not one that can act by itself' }, { status: 400 });
        if (level !== 'ask' && level !== 'do') return json({ error: 'level must be ask or do' }, { status: 400 });
        await setLevel(kind, level, new Date());
        return json({ ok: true, kind, level });
      }

      case 'set_enabled': {
        // The kill switch, finally a control rather than a banner naming a
        // settings key. Boolean set explicitly both ways — setSetting(k, null)
        // cannot unset, and "unset means enabled" is the engine's convention.
        const { setSetting } = await import('$lib/server/models/settings');
        const { SETTINGS_ENABLED_KEY } = await import('$lib/daydream/types');
        const enabled = body.enabled === true;
        await setSetting(SETTINGS_ENABLED_KEY, enabled);
        return json({ ok: true, enabled });
      }

      // Thinking a note through (`proposals/`): ask for it, call it off, hand a step to jkai, and how many a day.
      case 'think_through': {
        const { askFor } = await import('$lib/daydream/proposals/proposals.server');
        const no = await askFor(str('thoughtId'));
        return no ? json({ error: no }, { status: 404 }) : json({ ok: true });
      }

      case 'stop_thinking': {
        const { callOff } = await import('$lib/daydream/proposals/proposals.server');
        await callOff(str('thoughtId'));
        return json({ ok: true });
      }

      case 'take_step': {
        const { takeStep } = await import('$lib/daydream/proposals/proposals.server');
        const no = await takeStep(str('thoughtId'), Number(body.step));
        return no ? json({ error: no }, { status: 404 }) : json({ ok: true });
      }

      case 'set_proposals': {
        const { PROPOSALS_MAX, readPerDay } = await import('$lib/daydream/proposals/proposal');
        const perDay = readPerDay(body.perDay);
        if (perDay === null) return json({ error: `A whole number from 0 to ${PROPOSALS_MAX}.` }, { status: 400 });
        const { setPerDay } = await import('$lib/daydream/proposals/proposals.server');
        await setPerDay(perDay);
        return json({ ok: true, perDay });
      }

      case 'set_pace': {
        const { readPace } = await import('$lib/daydream/pace');
        const seconds = readPace(body.seconds);
        if (!seconds) return json({ error: 'seconds must be one of the slider\'s stops' }, { status: 400 });
        const { setPace } = await import('$lib/daydream/pace.server');
        await setPace(seconds);
        return json({ ok: true, seconds });
      }

      // The Schedule page (`schedule.ts`, `habits/`).
      case 'set_look': {
        const { isLookName, readHours } = await import('$lib/daydream/schedule');
        if (!isLookName(body.name)) return json({ error: 'There is no such look.' }, { status: 400 });
        const hours = readHours(body.start, body.end);
        if (typeof hours === 'string') return json({ error: hours }, { status: 400 });
        const { setLook } = await import('$lib/daydream/schedule.server');
        return (await setLook(body.name, { on: body.on === true, ...hours })) ? json({ ok: true }) : json({ error: 'That look has not run on this site yet.' }, { status: 404 });
      }

      case 'save_habit': {
        const { HABITS_MAX, readHabit } = await import('$lib/daydream/habits/habits');
        const habit = readHabit(body.habit);
        if (typeof habit === 'string') return json({ error: habit }, { status: 400 });
        const { loadHabits, saveHabit } = await import('$lib/daydream/habits/habits.server');
        const { habits } = await loadHabits();
        if (habits.length >= HABITS_MAX && !habits.some((h) => h.id === habit.id)) return json({ error: `That is ${HABITS_MAX} habits already. Delete one first.` }, { status: 400 });
        await saveHabit(habit);
        return json({ ok: true });
      }

      case 'drop_habit': {
        const { dropHabit } = await import('$lib/daydream/habits/habits.server');
        await dropHabit(str('id'));
        return json({ ok: true });
      }

      case 'ask_habit': {
        // Left for the worker to pick up: it is where looks run.
        const { askFor, loadHabits } = await import('$lib/daydream/habits/habits.server');
        const id = str('id');
        if (!(await loadHabits()).habits.some((h) => h.id === id && h.when.kind !== 'heading')) return json({ error: 'There is no such habit.' }, { status: 400 });
        await askFor(id);
        return json({ ok: true });
      }

      case 'unmute_kind': {
        const kind = str('kind');
        if (!kind) return json({ error: 'kind is required' }, { status: 400 });
        // An absolute mute has to be reversible, or a mis-tap is permanent and
        // the only recourse is editing app_settings by hand.
        await unmuteKind(kind);
        return json({ ok: true });
      }

      default:
        return json({ error: `unknown action: ${action || '(none)'}` }, { status: 400 });
    }
  } catch (err) {
    console.error(`[daydream] action ${action} failed:`, errMsg(err));
    return json({ error: errMsg(err) }, { status: 400 });
  }
};
