import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { findSharedSession, researchShareCookieName } from '$lib/deepdive/share';
import { noteShareOpenFrom } from '$lib/shares/opens';

export const load: PageServerLoad = async (event) => {
  const { params } = event;
  // Compared by hash; a pre-2026-10-02 plaintext link is upgraded on first use.
  const session = await findSharedSession(params.token);
  if (!session) throw error(404, 'Not found');
  event.setHeaders({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' });
  // Public since 11 Dec 2026: a signed-out holder's browser reads the run's
  // desk through /api/deepdive/<id>/{data,stream,clusters,report}, which accept
  // this cookie (checked by hash every time; revoking the link ends it). Scoped
  // to that one run's API path and httpOnly, so no page script can read it.
  event.cookies.set(researchShareCookieName(session.id), params.token, {
    path: `/api/deepdive/${session.id}`,
    httpOnly: true,
    sameSite: 'lax',
    secure: event.url.protocol === 'https:',
    maxAge: 60 * 60 * 24 * 30,
  });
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
