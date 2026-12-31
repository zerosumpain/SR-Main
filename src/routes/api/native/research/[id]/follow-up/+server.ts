/**
 * "Look into this". The owner's long run takes the question in its next round;
 * any other gets a short run of its own that follows on, as the page does it
 * (`lookInto`), with the same daily cap and private-file rule.
 */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { requireResearchSession } from '$lib/deepdive/session-access.server';
import { asWeb, bodyOf, reshape } from '$lib/research/phone.server';
import { POST as startWeb } from '$lib/research/handlers/runs.server';
import { POST as askWeb } from '$lib/research/handlers/ask.server';

export const POST: RequestHandler = withNativeAccess('research', async (event) => {
  const { session, access } = await requireResearchSession(event, event.params.id, 'read');
  const { question } = await bodyOf(event.request);
  const asked = typeof question === 'string' ? question.trim() : '';
  if (!asked) return json({ error: 'A question is needed.' }, { status: 400 });

  if (session.engine === 'steps' && access.level === 'owner') {
    return reshape(await asWeb(askWeb, event, { question: asked }), (r: { started: boolean }) => ({
      ok: true,
      runId: session.id,
      newRun: false,
      message: r.started ? 'Added. It has started another round.' : 'Added. It will look into this next.',
    }));
  }
  const response = await asWeb(startWeb, event, {
    topic: asked,
    depth: 'brief',
    parentSessionId: session.id,
    seedContext: { type: 'gap', parentTopic: session.topic, parentGoals: session.goals, gapDescription: asked },
  });
  return reshape(response, (r: { id: string }) => ({ ok: true, runId: r.id, newRun: true, message: 'A short run has been started on that.' }));
});
