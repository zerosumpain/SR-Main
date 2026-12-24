// The weekly advisory check: what the estate runs, matched against the feeds
// that say what is known to be broken in it.
//
// Why it exists: on 2026-12-12 a by-hand review found production Umami two
// releases behind a critical SQL injection, Postgres three minors behind ~20
// CVEs, Caddy seven patch releases behind the auth-gate it fronts, and every
// extracted app carrying advisories its own CI had never been asked about
// (SR-Main's nightly audit covers SR-Main's npm graph and nothing else).
// Nothing had said so. This says so, once a week, on the phone and WhatsApp,
// with the detail at /admin/access/security?tab=advisories.

export const RUNS_COLLECTION = 'security-advisory-runs';
export const SYSTEM_ACTOR = 'system';
export const RUN_PERMS = {
  read: ['owner', 'system'],
  write: ['system', 'owner'],
  delete: ['owner', 'system'],
};
export const SETTINGS_ENABLED_KEY = 'security.advisories.enabled';
export const NOTIFY_CATEGORY = 'security';

/** Monday-ish: a 7-day cadence whose window opens at 06:00 London, after the
 *  hosts' 05:15 UTC inventory timers have run. */
export const SCHEDULE_WINDOW = { start: '06:00', end: '07:00', tz: 'Europe/London' } as const;

export type Severity = 'critical' | 'high' | 'moderate' | 'low' | 'unknown';
export const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'moderate', 'low', 'unknown'];

/**
 * Something with a version that a feed can be asked about.
 *
 * `where` is what a person reads ("SR-Drive · npm", "strangeserv · app-db");
 * `scope` is what an acceptance can be narrowed to (the repo or host name).
 */
export interface Subject {
  source: 'npm' | 'go' | 'pypi' | 'node' | 'postgres' | 'github-repo' | 'release' | 'apt';
  scope: string;
  where: string;
  name: string;
  version: string;
  /** npm only: reachable only through devDependencies (build/test tooling). */
  dev?: boolean;
  /** github-repo / release: the owner/repo the feed is read from. */
  repo?: string;
  /** apt: the pending security packages. */
  packages?: string[];
}

export interface Finding {
  /** Stable identity across runs, so "new since last week" means something. */
  key: string;
  /** GHSA/CVE/GO id, or a synthetic `behind:` / `apt-security:` id. */
  id: string;
  kind: 'advisory' | 'behind' | 'os';
  severity: Severity;
  scope: string;
  where: string;
  name: string;
  version: string;
  dev: boolean;
  summary: string;
  fixedIn: string | null;
  url: string;
  /** Present when a reviewed acceptance covers it: shown, never counted. */
  accepted?: { reason: string; reviewed: string };
}

export interface Coverage {
  source: string;
  ok: boolean;
  detail: string;
}

export interface AdvisoryRun {
  id: string;
  trigger: 'schedule' | 'manual';
  startedAt: string;
  finishedAt: string | null;
  status: 'ok' | 'partial' | 'failed';
  findings: Finding[];
  coverage: Coverage[];
  /** Open (unaccepted) keys that were not open in the previous run. */
  newKeys: string[];
  /** Keys open in the previous run that are gone now. */
  resolvedKeys: string[];
  counts: Record<Severity, number>;
  subjects: number;
  error?: string;
}

/** What the inventory collector writes (~/bin/inventory-collect.mjs). */
export interface HostInventory {
  inventory: 1;
  host: string;
  at: string;
  os: { id: string | null; versionId: string | null; codename: string | null; pretty: string | null } | null;
  kernel: string;
  tools: Partial<Record<'node' | 'docker' | 'containerd' | 'tailscale' | 'cloudflared' | 'caddy' | 'postgres', string>>;
  apt: { pending: { name: string; from: string | null; to: string; security: boolean }[]; rebootRequired: boolean } | null;
  containers:
    | {
        name: string;
        image: string;
        project: string | null;
        imageId?: string;
        tags?: string[];
        digest?: string | null;
        env?: Record<string, string>;
        labels?: Record<string, string>;
      }[]
    | null;
}

export function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
