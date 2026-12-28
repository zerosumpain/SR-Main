// src/lib/site-review/backlog-ports.server.ts
//
// The improvement backlog as daydream's follow-ups need it (`BacklogPorts` in
// `$lib/daydream/act/follow.server`). It lives here because this module may
// import the backlog, daydream and the Claude Code queue, and none of them
// imports it: anywhere lower closes a module cycle. Both the web card's route and the
// phone's route hand these ports in.

import type { BacklogPorts } from '$lib/daydream/act/follow.server';
import { getBacklogItem, intakeIdeas, listBacklog, updateBacklogItem } from '$lib/selfimprove/backlog';
import { slugifyIdea } from '$lib/selfimprove/types';

export function backlogPorts(): BacklogPorts {
  return {
    async intake(idea) {
      const res = await intakeIdeas([{ title: idea.title, detail: idea.detail, kind: 'feature', priority: 3, source: 'think', ref: idea.ref }]);
      const slug = res.added[0] ?? res.merged[0]?.into;
      if (slug) return { slug };
      return { reason: res.outcomes[0] === 'capped' ? 'The backlog has taken its limit of new ideas for the last 24 hours. Try again tomorrow.' : 'The backlog could not be read just now.' };
    },
    async item(slug) {
      const it = await getBacklogItem(slug);
      return it ? { slug: it.slug, title: it.title, detail: it.detail ?? '', kind: it.kind, priority: it.priority, status: it.status } : null;
    },
    async groom(item) {
      // The one groomer: the same brief, and the same check, the board's
      // "Groom" button produces.
      const { groomBacklogItem } = await import('$lib/jkai/development-brief.server');
      const all = await listBacklog();
      const stored = all.find((i) => i.slug === item.slug);
      const result = await groomBacklogItem({ slug: item.slug, title: item.title, detail: item.detail, kind: item.kind, priority: item.priority }, all, stored?.grooming?.lint);
      return result.grooming as unknown as Record<string, unknown>;
    },
    async accept(item, grooming) {
      await updateBacklogItem(item.slug, { title: item.title, detail: item.detail, kind: item.kind, priority: item.priority, grooming });
    },
    async queue(idea) {
      const { queueIdea } = await import('./queue.server');
      return queueIdea(idea);
    },
    async sketch({ title, text }) {
      const { askFor } = await import('./queue.server');
      const page = `/projects/${slugifyIdea(title.replace(/^Prototype: /, '')).slice(0, 40).replace(/-+$/, '')}/`;
      const res = await askFor({ title, text, from: 'from a daydream', at: { repo: 'SR-Main', page }, start: true });
      return res.ok ? { slug: res.slug } : { reason: res.reason };
    },
  };
}
