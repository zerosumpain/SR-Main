// src/lib/brain/moved.ts
//
// Where the old daydream pages went when jkai took them in. PURE and
// client-safe. All of it waits on one setting, so it can be turned on and off
// without a release.

import { HUB_BASE, isLegacyLink, legacyTabTarget, type HubTab } from '$lib/daydream/hub';

/** `app_settings` key, a boolean. Absent is off. */
export const MOVED_KEY = 'jkai.moved';

const under = (path: string, root: string): boolean => path === root || path.startsWith(`${root}/`);

/** Where this address lives now, or null when it stays. */
export function movedTo(url: URL): string | null {
  const path = url.pathname.replace(/\/+$/, '');
  if (under(path, `${HUB_BASE}/working`)) return '/jkai/factory';
  if (path !== HUB_BASE) return null;
  if (isLegacyLink(url)) {
    const target = legacyTabTarget(url);
    return movedTo(new URL(target, url)) ?? target;
  }
  const q = url.searchParams;
  if (q.get('commission')) return null;
  const note = q.get('note');
  if (note) return `/jkai/thoughts/${encodeURIComponent(note)}`;
  return q.has('roundup') ? '/jkai/roundup' : '/jkai';
}

/** The schedule is where his habits, the hours of each look and its pace are set: the Factory links to it. */
const STAYING = ['mail', 'watches', 'briefing', 'impact', 'schedule'];

/** The rail once moved: the way back to jkai, then the rooms that stay. */
export function movedTabs(tabs: readonly HubTab[]): Array<HubTab | { id: 'jkai'; label: string; href: string }> {
  return [{ id: 'jkai', label: 'Back to jkai', href: '/jkai' }, ...tabs.filter((t) => STAYING.includes(t.id))];
}
