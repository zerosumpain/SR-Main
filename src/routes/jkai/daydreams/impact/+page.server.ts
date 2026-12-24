import type { PageServerLoad } from './$types';
import { ASK_ONLY, EMPTY_AUTONOMY, ladderView } from '$lib/daydream/act/autonomy';
import { loadAutonomy } from '$lib/daydream/act/autonomy.server';
import { ideaSlug } from '$lib/daydream/idea-href';
import { loadImpact } from '$lib/daydream/impact.server';
import { ledToSomething } from '$lib/daydream/outcomes';
import { loadOutcomes } from '$lib/daydream/outcomes.server';
import { plainError } from '$lib/daydream/plain-error';
import type { RegisterEntry } from '$lib/daydream/register';
import { errMsg } from '$lib/daydream/types';
import { isOwnerRequest } from '$lib/server/owner';

/** A build's progress lives on the backlog, which `$lib/daydream` may not import: look each one up here. */
async function followBuilds(entries: RegisterEntry[]): Promise<void> {
  const wanted = entries.filter((e) => e.ref && ideaSlug(e.href));
  if (!wanted.length) return;
  try {
    const { listBacklog } = await import('$lib/selfimprove/backlog');
    const items = new Map((await listBacklog()).map((i) => [i.slug, i]));
    for (const e of wanted) {
      const it = items.get(e.ref!);
      if (!it) continue;
      const accepted = !!(it.grooming as { acceptedAt?: unknown } | undefined)?.acceptedAt;
      e.result = it.status === 'open' ? (accepted ? 'In the queue for Claude Code.' : 'Waiting for your yes.') : it.status === 'shipped' ? 'It is live.' : 'You said no.';
    }
  } catch (err) {
    console.error('[daydream] outcomes: backlog not read:', errMsg(err));
  }
}

// What came of it: everything a note led to, then whether daydream is worth
// having. Owner-gated by hooks like the rest of /jkai, except for a member
// holding jkai · daydreams: they get the aggregates and nothing else. Every
// other read here carries note titles, so for a member it is never made.
export const load: PageServerLoad = async (event) => {
  const now = new Date();
  const member = !(await isOwnerRequest(event));
  if (member) {
    try {
      return { member, impact: (await loadImpact(now)).impact, owner: null, loadError: null as string | null };
    } catch (err) {
      console.error('[daydream] impact failed:', errMsg(err));
      return { member, impact: null, owner: null, loadError: 'The figures could not be read.' };
    }
  }
  // The ladder is read apart: one failing must not blank the other.
  const state = await loadAutonomy().catch((err) => {
    console.error('[daydream] autonomy not read:', errMsg(err));
    return EMPTY_AUTONOMY;
  });
  try {
    const { impact, list, trackers } = await loadOutcomes(now, followBuilds);
    return {
      member,
      impact,
      owner: {
        list,
        trackers,
        led: ledToSomething(list, now, impact.windowDays),
        ladder: ladderView(state, now),
        askOnly: ASK_ONLY,
      },
      loadError: null as string | null,
    };
  } catch (err) {
    console.error('[daydream] outcomes failed:', errMsg(err));
    return { member, impact: null, owner: null, loadError: plainError(err) };
  }
};
