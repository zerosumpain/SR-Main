/**
 * Give a run something: the site's one box, and the share sheet's "add to
 * research". `{ text }` is read as the site reads it (addresses, or else a
 * question for the next round); `{ urls, driveFileIds }` are pages and files.
 * The owner's alone, as on the page: the page's own handlers decide.
 */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withNativeAccess } from '$lib/server/native-handler';
import { readInput } from '$lib/components/research/run/logic';
import { asWeb, bodyOf, reshape } from '$lib/research/phone.server';
import { POST as askWeb } from '../../../../research/[id]/ask/+server';
import { POST as linksWeb } from '../../../../research/[id]/links/+server';

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : []);

export const POST: RequestHandler = withNativeAccess('research', async (event) => {
  const body = await bodyOf(event.request);
  const typed = readInput(typeof body.text === 'string' ? body.text : '');
  const urls = [...strings(body.urls), ...typed.urls];
  const driveFileIds = [...strings(body.driveFileIds), ...typed.driveFileIds];

  if (urls.length || driveFileIds.length) {
    return reshape(await asWeb(linksWeb, event, { urls, driveFileIds }), (r: { added: number; already: number; rejected: number; started: boolean }) => ({
      ok: true,
      as: 'links',
      added: r.added,
      already: r.already,
      rejected: r.rejected,
      started: r.started,
      message: `${r.added} added to read${r.already ? `, ${r.already} already here` : ''}${r.started ? '. It has started another round' : ''}.`,
    }));
  }
  if (!typed.question) return json({ error: 'No web address or question to add.' }, { status: 400 });
  return reshape(await asWeb(askWeb, event, { question: typed.question }), (r: { started: boolean }) => ({
    ok: true,
    as: 'question',
    added: 1,
    already: 0,
    rejected: 0,
    started: r.started,
    message: r.started ? 'Added. It has started another round.' : 'Added. It will look into this next.',
  }));
});
