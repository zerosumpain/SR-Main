// The run-level arithmetic: what is open, what is new since last week, and the
// message that says so. Pure, so the wording and the diff are testable.
//
// Findings are stored one per ADVISORY (acceptances and "new" work at that
// grain), but read one per THING TO UPGRADE. The first live trial
// (2026-12-12) produced 653 advisory rows, 161 of them Postgres CVEs: a server
// three minors behind is twenty rows that all say "go to 16.16". Grouped, the
// same run is a list a person can work down.
import { SEVERITY_ORDER, type AdvisoryRun, type Finding, type Severity } from './types';

export const isOpen = (f: Finding) => !f.accepted;
const rank = (s: Severity) => SEVERITY_ORDER.indexOf(s);
const worst = (fs: Finding[]): Severity => fs.reduce<Severity>((w, f) => (rank(f.severity) < rank(w) ? f.severity : w), 'unknown');

export interface FindingGroup {
  /** `scope|source|name@version` — the advisory key without its id. */
  key: string;
  scope: string;
  where: string;
  name: string;
  version: string;
  dev: boolean;
  kind: Finding['kind'];
  /** Worst OPEN advisory; a fully accepted group keeps its worst accepted. */
  severity: Severity;
  open: Finding[];
  accepted: Finding[];
  /** Open advisories new since the previous run. */
  fresh: Finding[];
  /** The version that clears every open advisory, when the feeds say. */
  fixedIn: string | null;
}

export const groupKeyOf = (f: Finding) => f.key.slice(0, f.key.lastIndexOf('|'));

function maxVersion(vs: string[]): string | null {
  const parse = (v: string) => (/^\d+(\.\d+)*/.exec(v.replace(/^v/, ''))?.[0] ?? '').split('.').map(Number);
  let best: string | null = null;
  for (const v of vs) {
    if (!best) {
      best = v;
      continue;
    }
    const a = parse(v);
    const b = parse(best);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if ((a[i] ?? 0) !== (b[i] ?? 0)) {
        if ((a[i] ?? 0) > (b[i] ?? 0)) best = v;
        break;
      }
    }
  }
  return best;
}

export function groupFindings(findings: Finding[], newKeys: string[]): FindingGroup[] {
  const fresh = new Set(newKeys);
  const groups = new Map<string, FindingGroup>();
  for (const f of findings) {
    const key = groupKeyOf(f);
    let g = groups.get(key);
    if (!g) {
      g = { key, scope: f.scope, where: f.where, name: f.name, version: f.version, dev: f.dev, kind: f.kind, severity: 'unknown', open: [], accepted: [], fresh: [], fixedIn: null };
      groups.set(key, g);
    }
    if (isOpen(f)) g.open.push(f);
    else g.accepted.push(f);
    if (isOpen(f) && fresh.has(f.key)) g.fresh.push(f);
  }
  for (const g of groups.values()) {
    const bySev = (a: Finding, b: Finding) => rank(a.severity) - rank(b.severity);
    g.open.sort(bySev);
    g.accepted.sort(bySev);
    g.fresh.sort(bySev);
    g.severity = worst(g.open.length ? g.open : g.accepted);
    g.fixedIn = maxVersion(g.open.map((f) => f.fixedIn).filter((v): v is string => !!v));
    // An advisory that is a kind of its own (behind / os) colours the group
    // only when it is the whole group.
    if (g.open.some((f) => f.kind === 'advisory')) g.kind = 'advisory';
  }
  return sortGroups([...groups.values()]);
}

export function sortGroups(groups: FindingGroup[]): FindingGroup[] {
  return [...groups].sort(
    (a, b) =>
      Number(!a.open.length) - Number(!b.open.length) ||
      Number(a.dev) - Number(b.dev) ||
      rank(a.severity) - rank(b.severity) ||
      b.open.length - a.open.length ||
      a.scope.localeCompare(b.scope) ||
      a.name.localeCompare(b.name),
  );
}

/** Stored order: per-advisory rows grouped as they will be read. */
export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort(
    (a, b) =>
      Number(!!a.accepted) - Number(!!b.accepted) ||
      Number(a.dev) - Number(b.dev) ||
      rank(a.severity) - rank(b.severity) ||
      a.scope.localeCompare(b.scope) ||
      a.name.localeCompare(b.name),
  );
}

/** Open groups by severity: "how many things need upgrading, how badly". */
export function countBySeverity(findings: Finding[]): Record<Severity, number> {
  const counts = Object.fromEntries(SEVERITY_ORDER.map((s) => [s, 0])) as Record<Severity, number>;
  for (const g of groupFindings(findings, [])) if (g.open.length) counts[g.severity]++;
  return counts;
}

/** New = open now and not open last time. A first run has no "last time", so
 *  everything open is new — the first message is the full picture. */
export function diffRuns(current: Finding[], previous: Finding[] | null): { newKeys: string[]; resolvedKeys: string[] } {
  const now = new Set(current.filter(isOpen).map((f) => f.key));
  const before = new Set((previous ?? []).filter(isOpen).map((f) => f.key));
  return {
    newKeys: [...now].filter((k) => !before.has(k)),
    resolvedKeys: [...before].filter((k) => !now.has(k)),
  };
}

const urgent = (s: Severity) => s === 'critical' || s === 'high';

/** "porkserv · a, b, c, d, e" → "porkserv · 5 containers" — a WhatsApp line
 *  is not the place for twelve container names; the page has them all. */
export function shortWhere(where: string): string {
  const dot = where.indexOf(' · ');
  if (dot === -1) return where;
  const names = where.slice(dot + 3).split(', ');
  return names.length > 3 ? `${where.slice(0, dot)} · ${names.length} containers` : where;
}

export function describeGroup(g: FindingGroup, only: Finding[] = g.open): string {
  const first = only[0];
  const more = only.length > 1 ? ` (+${only.length - 1} more)` : '';
  const fix = g.fixedIn ? ` → ${g.fixedIn}` : '';
  return `${g.name} ${g.version} in ${shortWhere(g.where)}: ${first ? first.summary : 'nothing open'}${more}${fix}`;
}

/**
 * The weekly message. Always sent — a weekly check that only speaks when
 * something is wrong is indistinguishable from one that has stopped running.
 * `alert` when something critical or high in running code is NEW (that is the
 * thing to act on this week); `warn` when a source could not be read (the
 * picture is partial); otherwise `info`.
 */
export function composeMessage(run: Pick<AdvisoryRun, 'findings' | 'newKeys' | 'resolvedKeys' | 'coverage'>): {
  title: string;
  body: string;
  severity: 'info' | 'warn' | 'alert';
} {
  const groups = groupFindings(run.findings, run.newKeys).filter((g) => g.open.length);
  const running = groups.filter((g) => !g.dev);
  const fresh = groups.filter((g) => g.fresh.length);
  const freshUrgent = fresh.filter((g) => !g.dev && urgent(worst(g.fresh)));
  const failed = run.coverage.filter((c) => !c.ok);

  const bySev = (gs: FindingGroup[]) =>
    SEVERITY_ORDER.map((s) => [s, gs.filter((g) => g.severity === s).length] as const)
      .filter(([, n]) => n)
      .map(([s, n]) => `${n} ${s === 'unknown' ? 'unrated' : s}`)
      .join(', ');

  const title = freshUrgent.length
    ? `${freshUrgent.length} thing${freshUrgent.length === 1 ? '' : 's'} with a new critical/high advisory`
    : groups.length
      ? `Weekly advisories: nothing new that is urgent · ${running.length} to upgrade`
      : 'Weekly advisories: nothing open';

  const lines: string[] = [];
  lines.push(
    running.length
      ? `To upgrade in running code: ${running.length} (${bySev(running)}). Build tooling: ${groups.length - running.length}.`
      : groups.length
        ? `Nothing open in running code. Build tooling: ${groups.length}.`
        : 'No open advisories.',
  );
  const freshRunning = fresh.filter((g) => !g.dev);
  if (freshRunning.length) {
    lines.push('', `New since last week (${freshRunning.length}):`);
    for (const g of freshRunning.slice(0, 6)) lines.push(`• ${worst(g.fresh)} — ${describeGroup(g, g.fresh)}`);
    if (freshRunning.length > 6) lines.push(`• …and ${freshRunning.length - 6} more`);
  }
  const resolvedGroups = new Set(run.resolvedKeys.map((k) => k.slice(0, k.lastIndexOf('|')))).size;
  if (resolvedGroups) lines.push('', `Upgraded or gone since last week: ${resolvedGroups}.`);
  if (failed.length) {
    lines.push('', `Could not check: ${failed.map((f) => `${f.source} (${f.detail})`).join('; ')}. The picture above is partial.`);
  }

  return {
    title,
    body: lines.join('\n'),
    severity: freshUrgent.length ? 'alert' : failed.length ? 'warn' : 'info',
  };
}
