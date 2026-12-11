import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { findSharedSession } from '$lib/deepdive/share';
import { noteShareOpenFrom } from '$lib/shares/opens';

export const load: PageServerLoad = async (event) => {
  const { params } = event;
  // Compared by hash; a pre-2026-10-02 plaintext link is upgraded on first use.
  const session = await findSharedSession(params.token);
  if (!session) throw error(404, 'Not found');
  // The owner's share ledger: a page open, not a client-side reload of its data.
  if (!event.isDataRequest) {
    noteShareOpenFrom('research', session.id, event, env.AUTH_SECRET ?? '', { token: params.token });
  }

  return {
    readonly: true as const,
    session: {
      id: session.id,
      topic: session.topic,
      status: session.status,
      createdAt: session.createdAt.toISOString(),
      completedAt: session.completedAt?.toISOString() ?? null,
    },
  };
};
