// jkai's read of the weekly advisory check: what is open, new and cleared, as
// the Advisories tab shows it. It never starts a check; that stays on the page.
// John asked for it in chat on 2026-12-27, after jkai told him nothing could
// check his advisories. Owner-only: it says which versions run where.
//
// In the `estate` toolset, beside the host and connection tools. Registered
// from here (src/hooks.server.ts imports this module at boot).

import { register } from '$lib/tools/registry-internal';
import { refuseUnlessOwner } from '$lib/tools/tools/owner-only';
import { groupFindings, shortWhere, type FindingGroup } from './report';
import { isScanRunning, listAdvisoryRuns } from './scan.server';
import { SEVERITY_ORDER, errMsg } from './types';

const ADVISORIES_URL = '/admin/access/security?tab=advisories';
const ADVISORIES_SHOWN = 40;

/** One thing to upgrade, as a reply needs it. PURE. */
export function advisoryRow(g: FindingGroup) {
  return {
    severity: g.severity,
    name: g.name,
    version: g.version,
    where: shortWhere(g.where),
    ...(g.dev ? { buildToolOnly: true } : {}),
    fixedIn: g.fixedIn,
    advisories: g.open.length,
    ...(g.fresh.length ? { newSinceLastCheck: g.fresh.length } : {}),
    what: g.open[0].summary.slice(0, 240),
    link: g.open[0].url,
  };
}

/** "SR-Main|npm|vite@7.3.6|GHSA-…" → "vite 7.3.6 (SR-Main)", once per thing. PURE. */
export function resolvedNames(keys: string[]): string[] {
  return [...new Set(keys.map((k) => {
    const [scope, , thing = ''] = k.split('|');
    const at = thing.lastIndexOf('@');
    return `${thing.slice(0, at)} ${thing.slice(at + 1)} (${scope})`;
  }))];
}

register({
  name: 'security_advisories',
  description:
    'The security advisories open against what John\'s sites and servers run, from the last weekly check (the Advisories tab of /admin/access/security): when it ran, how many are open by severity, each thing to upgrade with where it runs and the version that fixes it, what is new and what has been cleared since the check before. For "are the security advisories sorted", "any vulnerabilities", "what needs patching". It reads the stored check, so say when that ran: anything fixed since shows only after the next one, which he can start on the page. Read-only.',
  parameters: {
    type: 'object',
    properties: {
      severity: { type: 'string', enum: [...SEVERITY_ORDER], description: 'Optional: only things at this severity.' },
      where: { type: 'string', description: 'Optional: only one repository or host, by name.' },
    },
    required: [],
  },
  category: 'Estate',
  toolset: 'estate',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('security_advisories', ctx);
    if (refused) return refused;
    try {
      const runs = await listAdvisoryRuns(12);
      // A failed run carries no findings: reading it as "nothing open" would be a lie.
      const run = runs.find((r) => r.status !== 'failed');
      const lastFailed = runs[0]?.status === 'failed' ? { at: runs[0].startedAt, error: (runs[0].error ?? 'gave no reason').slice(0, 200) } : null;
      if (!run) return { success: true, data: { checkedAt: null, message: lastFailed ? 'No check has finished yet, so what is open is not known.' : 'The check has never run here.', ...(lastFailed ? { lastCheckFailed: lastFailed } : {}), url: ADVISORIES_URL } };
      const groups = groupFindings(run.findings, run.newKeys);
      const open = groups.filter((g) => g.open.length);
      const where = typeof args.where === 'string' ? args.where.trim().toLowerCase() : '';
      const wanted = open
        .filter((g) => !args.severity || g.severity === args.severity)
        .filter((g) => !where || g.scope.toLowerCase().includes(where) || g.where.toLowerCase().includes(where))
        .sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity));
      const cleared = resolvedNames(run.resolvedKeys);
      const unread = run.coverage.filter((c) => !c.ok).map((c) => `${c.source}: ${c.detail}`.slice(0, 160));
      return {
        success: true,
        data: {
          checkedAt: run.startedAt,
          ...(isScanRunning() ? { runningNow: true } : {}),
          ...(lastFailed ? { lastCheckFailed: lastFailed } : {}),
          counts: run.counts,
          matching: wanted.length,
          open: wanted.slice(0, ADVISORIES_SHOWN).map(advisoryRow),
          ...(wanted.length > ADVISORIES_SHOWN ? { notShown: wanted.length - ADVISORIES_SHOWN } : {}),
          clearedSinceLastCheck: { count: cleared.length, names: cleared.slice(0, 20) },
          reviewedAndAccepted: groups.length - open.length,
          ...(unread.length ? { couldNotCheck: unread } : {}),
          url: ADVISORIES_URL,
        },
      };
    } catch (err) {
      return { success: false, error: `security_advisories failed: ${errMsg(err)}`.slice(0, 300) };
    }
  },
});
