// Advisories that were read, judged not to apply here, and written down.
//
// An accepted finding still appears on /admin/access/security?tab=advisories, greyed and with
// its reason. It is not counted as open and never notifies. That is the whole
// difference, and it is why this is a reviewed file and not a button: a
// "dismiss" click carries no reason, and next year nobody knows whether it was
// judged or just silenced.
//
// Narrow every entry with `scope` (a repo or host name) unless the reason
// genuinely holds everywhere. "SR-Main has no remote functions" says nothing
// about SR-Drive. Each entry names the day it was checked; a review older than
// the code it describes is the thing to distrust first.

import { compareVersions } from './versions';

export interface Acceptance {
  id: string;
  /** A repo ("SR-Main") or host ("strangeserv"); omitted = everywhere. */
  scope?: string;
  /** Holds only from this version up: for a fix the advisory never recorded. */
  from?: string;
  reason: string;
  reviewed: string;
}

// The extracted Kit 2 apps, each read on 2026-12-26 at its default branch. None
// has a *.remote.* file or the remoteFunctions flag, a prerendered page, or a
// catch-all route. An app that gains one of those must leave this list; so must
// all of them once they are on Kit 3, where the entries do nothing.
const KIT2_APPS = [
  'SR-Curriculum',
  'SR-Data-Standard-Designer',
  'SR-DataSpine',
  'SR-DfE-Data-Strategy',
  'SR-Drive',
  'SR-Flipper',
  'SR-Health',
  'SR-Jkai-Core',
  'SR-Policy-Engine',
  'SR-Spend',
  'SR-Spine',
  'SR-Workflows',
  'casebook',
];

const kit2 = (id: string, reason: string): Acceptance[] =>
  KIT2_APPS.map((scope) => ({ id, scope, reason, reviewed: '2026-12-26' }));

export const ACCEPTED: Acceptance[] = [
  // cross-spawn — all three are Windows-only (cmd.exe quoting / batch files).
  { id: 'GHSA-ghv9-86vm-4v8m', reason: 'Windows-only command injection; nothing in the estate runs on Windows.', reviewed: '2026-12-12' },
  { id: 'GHSA-m6qr-m48x-3xhh', reason: 'Windows-only argument injection; nothing in the estate runs on Windows.', reviewed: '2026-12-12' },
  { id: 'GHSA-w3gc-668g-rf8f', reason: 'Windows-only command injection; nothing in the estate runs on Windows.', reviewed: '2026-12-12' },

  // Umami: fixed upstream, but the advisory still says "patched: none" and
  // "current (≥ 2.3.1, latest)", so every version matches it for ever.
  {
    id: 'GHSA-3xx8-742v-m4mq',
    from: '3.2.0',
    reason:
      'Fixed in Umami 3.2.0, though the advisory still lists no fix: a tracking token now has its own type and is refused as a share token. The published attack was run against both: it reads the data on 3.1.0 and gets a 401 on 3.5.1.',
    reviewed: '2026-12-27',
  },

  // SvelteKit advisories fixed only in 3.x. Each needs a feature SR-Main does
  // not use; the other Kit apps are covered by KIT2_APPS below.
  { id: 'GHSA-pfhg-q3qv-9q6r', scope: 'SR-Main', reason: 'Needs a catch-all route with use:enhance; SR-Main has none, and //evil.com/x is a 404.', reviewed: '2026-12-12' },
  { id: 'GHSA-27mw-82g8-phjj', scope: 'SR-Main', reason: 'Needs a prerendered page setting cache-control from untrusted input; SR-Main prerenders nothing.', reviewed: '2026-12-12' },
  { id: 'GHSA-3r8g-jcqq-3p5j', scope: 'SR-Main', reason: 'Remote-functions form parsing; SR-Main uses no remote functions.', reviewed: '2026-12-12' },
  { id: 'GHSA-6cf5-gc4q-fm3x', scope: 'SR-Main', reason: 'Remote-functions query.batch; SR-Main uses no remote functions.', reviewed: '2026-12-12' },
  { id: 'GHSA-pxg6-pf52-xh8x', scope: 'SR-Main', reason: 'cookie <0.7 via Kit 2.x; cookie names, paths and domains are never taken from input.', reviewed: '2026-12-12' },

  // The same Kit advisories in the other apps. Kit looks the remote function up
  // and answers 404/405 before it parses a body, so with none defined the
  // parser is unreachable. cookie <0.7 is NOT accepted here: not checked.
  ...kit2('GHSA-3r8g-jcqq-3p5j', 'Remote-functions form parsing; this app has no remote functions, and Kit rejects the request before parsing it.'),
  ...kit2('GHSA-6cf5-gc4q-fm3x', 'Remote-functions query.batch; this app has no remote functions.'),
  ...kit2('GHSA-pfhg-q3qv-9q6r', 'Needs a route that matches a path starting with //; this app has no catch-all route.'),
  ...kit2('GHSA-27mw-82g8-phjj', 'Needs a prerendered page setting cache-control from untrusted input; this app prerenders nothing.'),
];

export function acceptanceFor(id: string, aliases: string[], scope: string, version?: string, list: Acceptance[] = ACCEPTED): Acceptance | null {
  const ids = new Set([id, ...aliases]);
  // An unreadable version does not get the benefit of the doubt.
  const recent = (a: Acceptance) => !a.from || (compareVersions(version ?? '', a.from) ?? -1) >= 0;
  return list.find((a) => ids.has(a.id) && (!a.scope || a.scope === scope) && recent(a)) ?? null;
}
