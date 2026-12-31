// His answers to a plan: do it (the whole plan, or the exact words of the one
// step it stopped for), not now, stop, change it, and his words to its question.
// Owner only, from his own browser: the press is the permission.
import { json } from '@sveltejs/kit';
import { requireOwnerAction } from '$lib/server/owner-action';
import { answerStep, approvePlan, approveStep, declinePlan, loadPlan, PlanError, stopPlan, GONE } from '$lib/brain/plans.server';
import { changeAsk } from '$lib/today/waiting';
import type { RequestHandler } from './$types';

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const bad = () => json({ error: 'That is not something this takes.' }, { status: 400 });

export const POST: RequestHandler = async (event) => {
  await requireOwnerAction(event);
  const body = ((await event.request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const [op, id, version, step] = [text(body.op), text(body.id), text(body.version), text(body.step)];
  if (!id) return bad();
  const press = { by: 'session' as const };
  try {
    switch (op) {
      case 'do':
        if (!version) return bad();
        return json({ ok: true, plan: step ? await approveStep(id, version, step, press) : await approvePlan(id, version, press) });
      case 'notnow':
        if (!version) return bad();
        return json({ ok: true, plan: await declinePlan(id, version) });
      case 'stop':
        return json({ ok: true, plan: await stopPlan(id) });
      case 'answer':
        if (!step) return bad();
        return json({ ok: true, plan: await answerStep(id, step, text(body.text)) });
      case 'change': {
        const plan = await loadPlan(id);
        if (!plan) return json({ error: GONE }, { status: 404 });
        return json({ ok: true, plan, ask: changeAsk(plan, text(body.text)) });
      }
      default:
        return bad();
    }
  } catch (err) {
    if (err instanceof PlanError) return json({ error: err.message }, { status: err.status });
    console.error('[brain] plan:', err instanceof Error ? err.message : err);
    return json({ error: 'It could not be saved.' }, { status: 500 });
  }
};
