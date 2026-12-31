/**
 * Asking Linework for a drawing of what was found (its side is
 * src/routes/api/v1/draw there). It lives and is finished in Linework, which
 * may first ask the owner to choose between ideas. Nothing that came from the
 * owner's files is ever sent.
 */
import { ExtractedAppError, postToExtracted } from '$lib/server/extracted-app';

export class LineworkError extends Error {}

export async function drawIt(o: { ask: string; facts: string[]; labels: string[]; shape: string; motion: string; care: string }): Promise<{ run: string; href: string }> {
  let out: { run?: unknown };
  try {
    out = await postToExtracted<{ run?: unknown }>('linework', '/projects/linework/api/v1/draw', o, { timeoutMs: 30_000 });
  } catch (err) {
    // It answered and said no. Anything else may still have started, so it is not called a refusal.
    if (err instanceof ExtractedAppError && /returned 4\d\d/.test(err.message)) {
      throw new LineworkError(/returned 404/.test(err.message) ? 'Linework is not taking drawings from here yet.' : `Linework would not take it: ${err.detail ?? 'no reason was given'}`);
    }
    throw err;
  }
  if (typeof out.run !== 'string' || !/^[\w-]{1,64}$/.test(out.run)) throw new LineworkError('Linework did not say where the drawing is.');
  return { run: out.run, href: `/projects/linework/runs/${out.run}` };
}
