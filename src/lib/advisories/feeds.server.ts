// The network half: reading what runs, and asking the feeds about it.
//
// Every reader returns a Coverage line as well as its results. A source that
// could not be read is a STATE the weekly message reports ("could not check
// porkserv"), never a silent empty list — an empty list from a dead feed and
// an empty list from a clean estate look identical, and only one of them is
// good news.
import { TAILNET } from '$lib/estate/endpoints';
import { githubToken } from '$lib/github/issues';
import { acceptanceFor } from './accepted';
import { compareVersions, inRange, nextAbove } from './versions';
import { errMsg, type Coverage, type Finding, type HostInventory, type Severity, type Subject } from './types';

const UA = 'strangeramblings-advisories';

async function getJson<T>(url: string, opts: { headers?: Record<string, string>; timeoutMs?: number; method?: string; body?: string } = {}): Promise<T> {
  const res = await fetch(url, {
    method: opts.method ?? 'GET',
    body: opts.body,
    headers: { 'User-Agent': UA, Accept: 'application/json', ...(opts.headers ?? {}) },
    signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`.trim());
  return (await res.json()) as T;
}

function ghHeaders(raw = false): Record<string, string> {
  const token = githubToken();
  return {
    Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

/** Bounded parallelism — OSV detail lookups run to a hundred or more ids. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

export function finding(s: Subject, f: Omit<Finding, 'key' | 'scope' | 'where' | 'name' | 'version' | 'dev'>, aliases: string[] = []): Finding {
  const accepted = acceptanceFor(f.id, aliases, s.scope, s.version);
  return {
    // Version is in the key: moving to a fixed release resolves the finding.
    // `where` is not: container names churn with every candidate/primary swap.
    key: `${s.scope}|${s.source}|${s.name}@${s.version}|${f.id}`,
    scope: s.scope,
    where: s.where,
    name: s.name,
    version: s.version,
    dev: s.dev ?? false,
    ...f,
    ...(accepted ? { accepted: { reason: accepted.reason, reviewed: accepted.reviewed } } : {}),
  };
}

// ── what runs ────────────────────────────────────────────────────────────────

/** The three boxes. The VPS reads its own tailnet address, which is where its
 *  agent binds (VITALS_HOST); homeserv and porkserv are two hops away. */
export const INVENTORY_HOSTS: { host: string; url: string }[] = [
  { host: 'strangeserv', url: `http://${TAILNET.vps}:9101/inventory` },
  { host: 'porkserv', url: `http://${TAILNET.porkserv}:9101/inventory` },
  { host: 'homeserv', url: `http://${TAILNET.homeserv}:9101/inventory` },
];

/** An inventory older than this means the collector's timer has stopped. */
const STALE_INVENTORY_MS = 3 * 24 * 60 * 60 * 1000;

export async function readInventories(now = Date.now()): Promise<{ inventories: { host: string; inv: HostInventory }[]; coverage: Coverage[] }> {
  const inventories: { host: string; inv: HostInventory }[] = [];
  const coverage: Coverage[] = [];
  await Promise.all(
    INVENTORY_HOSTS.map(async ({ host, url }) => {
      try {
        const inv = await getJson<HostInventory>(url, { timeoutMs: 8000 });
        if (inv?.inventory !== 1) throw new Error('not an inventory');
        const age = now - Date.parse(inv.at);
        inventories.push({ host, inv });
        const stale = age > STALE_INVENTORY_MS;
        coverage.push({
          source: `${host} inventory`,
          ok: !stale,
          detail: stale
            ? `last taken ${Math.round(age / 86_400_000)} days ago — is sr-inventory.timer running?`
            : `${inv.containers?.length ?? 0} containers, taken ${new Date(inv.at).toISOString().slice(0, 16).replace('T', ' ')}Z`,
        });
      } catch (err) {
        coverage.push({ source: `${host} inventory`, ok: false, detail: errMsg(err) });
      }
    }),
  );
  return { inventories, coverage };
}

/** Repositories whose npm graphs ship. SR-Infra's registry is the source of
 *  truth; the fallback is what it said on 2026-12-12, so a registry outage
 *  narrows nothing silently (coverage says it fell back). */
const FALLBACK_REPOS = [
  'zerosumpain/SR-Main', 'zerosumpain/SR-Drive', 'zerosumpain/SR-Health', 'zerosumpain/SR-Policy-Engine',
  'zerosumpain/SR-DfE-Data-Strategy', 'zerosumpain/SR-Data-Standard-Designer', 'zerosumpain/local-plan-navigator',
  'zerosumpain/SR-Jkai-Core', 'zerosumpain/SR-Workflows', 'zerosumpain/SR-DataSpine', 'zerosumpain/SR-Spine',
  'zerosumpain/supply-chain-monitor', 'zerosumpain/SR-Hex', 'zerosumpain/wildmind', 'zerosumpain/casebook', 'zerosumpain/SR-Linework',
];
/** Not apps, but their images run in production (every gateway is SR-Infra's). */
const EXTRA_REPOS = ['zerosumpain/SR-Infra'];

export async function listRepos(): Promise<{ repos: string[]; coverage: Coverage }> {
  try {
    type App = { repo?: string; status?: string };
    const reg = await getJson<{ apps?: App[] | Record<string, App> }>(
      'https://api.github.com/repos/zerosumpain/SR-Infra/contents/registry/apps.json',
      { headers: ghHeaders(true) },
    );
    // `apps` is an object keyed by app id, not an array (the first live trial
    // fell back to the built-in list on exactly this). Accept either.
    const apps: App[] = Array.isArray(reg.apps) ? reg.apps : Object.values(reg.apps ?? {});
    const repos = apps.filter((a) => a.repo && a.status !== 'retired').map((a) => a.repo as string);
    if (!repos.length) throw new Error('registry lists no apps');
    return { repos: [...new Set([...repos, ...EXTRA_REPOS])], coverage: { source: 'app registry', ok: true, detail: `${repos.length} apps` } };
  } catch (err) {
    return {
      repos: [...FALLBACK_REPOS, ...EXTRA_REPOS],
      coverage: { source: 'app registry', ok: false, detail: `${errMsg(err)} — used the built-in list` },
    };
  }
}

/** A repo with no package-lock.json (SR-Hex) is reported, not failed. */
export async function fetchLockfile(repo: string): Promise<{ lock: { packages?: Record<string, { version?: string; dev?: boolean; link?: boolean }> } | null; coverage: Coverage }> {
  const name = repo.split('/')[1];
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/contents/package-lock.json`, {
      headers: { 'User-Agent': UA, ...ghHeaders(true) },
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 404) return { lock: null, coverage: { source: `${name} npm`, ok: true, detail: 'no package-lock.json on the default branch' } };
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`.trim());
    const lock = await res.json();
    return { lock, coverage: { source: `${name} npm`, ok: true, detail: `${Object.keys(lock.packages ?? {}).length} lockfile entries` } };
  } catch (err) {
    return { lock: null, coverage: { source: `${name} npm`, ok: false, detail: errMsg(err) } };
  }
}

// ── OSV: npm, Go, PyPI ───────────────────────────────────────────────────────

interface OsvVuln {
  id: string;
  aliases?: string[];
  summary?: string;
  details?: string;
  withdrawn?: string;
  database_specific?: { severity?: string };
  affected?: { package?: { name?: string; ecosystem?: string }; ranges?: { events?: Record<string, string>[] }[] }[];
}

const OSV_ECOSYSTEM: Partial<Record<Subject['source'], string>> = { npm: 'npm', go: 'Go', pypi: 'PyPI' };

function osvSeverity(v: OsvVuln): Severity {
  const s = (v.database_specific?.severity ?? '').toLowerCase();
  if (s === 'critical' || s === 'high' || s === 'low') return s;
  if (s === 'moderate' || s === 'medium') return 'moderate';
  return 'unknown';
}

function osvFixedIn(v: OsvVuln, s: Subject): string | null {
  const fixed: string[] = [];
  for (const a of v.affected ?? []) {
    if (a.package?.name !== s.name) continue;
    for (const r of a.ranges ?? []) for (const e of r.events ?? []) if (e.fixed) fixed.push(e.fixed);
  }
  return nextAbove(s.version, fixed);
}

export async function osvFindings(subjects: Subject[]): Promise<{ findings: Finding[]; coverage: Coverage }> {
  const asked = subjects.filter((s) => OSV_ECOSYSTEM[s.source]);
  try {
    // 1. Which vulnerability ids touch which subject (1,000 queries a batch).
    const idsBySubject: string[][] = [];
    for (let i = 0; i < asked.length; i += 1000) {
      const chunk = asked.slice(i, i + 1000);
      const res = await getJson<{ results: { vulns?: { id: string }[]; next_page_token?: string }[] }>('https://api.osv.dev/v1/querybatch', {
        method: 'POST',
        body: JSON.stringify({ queries: chunk.map((s) => ({ package: { ecosystem: OSV_ECOSYSTEM[s.source], name: s.name }, version: s.version })) }),
        headers: { 'Content-Type': 'application/json' },
        timeoutMs: 60_000,
      });
      for (const r of res.results) idsBySubject.push((r.vulns ?? []).map((v) => v.id));
    }

    // 2. The detail of each distinct id, once.
    const unique = [...new Set(idsBySubject.flat())];
    const details = new Map<string, OsvVuln>();
    await mapLimit(unique, 8, async (id) => {
      try {
        details.set(id, await getJson<OsvVuln>(`https://api.osv.dev/v1/vulns/${encodeURIComponent(id)}`));
      } catch {
        details.set(id, { id, summary: 'details could not be fetched from OSV' });
      }
    });

    // 3. One finding per advisory per subject. GHSA ids first, then any
    //    GO-/PYSEC- entry that is only an alias of one already kept.
    const findings: Finding[] = [];
    asked.forEach((s, i) => {
      const vulns = idsBySubject[i]
        .map((id) => details.get(id) as OsvVuln)
        .filter((v) => v && !v.withdrawn)
        .sort((a, b) => Number(!a.id.startsWith('GHSA-')) - Number(!b.id.startsWith('GHSA-')));
      const covered = new Set<string>();
      for (const v of vulns) {
        if (covered.has(v.id)) continue;
        covered.add(v.id);
        (v.aliases ?? []).forEach((a) => covered.add(a));
        findings.push(
          finding(
            s,
            {
              id: v.id,
              kind: 'advisory',
              severity: osvSeverity(v),
              summary: (v.summary || v.details || v.id).split('\n')[0].slice(0, 240),
              fixedIn: osvFixedIn(v, s),
              url: v.id.startsWith('GHSA-') ? `https://github.com/advisories/${v.id}` : `https://osv.dev/vulnerability/${v.id}`,
            },
            v.aliases ?? [],
          ),
        );
      }
    });
    return { findings, coverage: { source: 'OSV (npm, Go, PyPI)', ok: true, detail: `${asked.length} packages, ${unique.length} advisories` } };
  } catch (err) {
    return { findings: [], coverage: { source: 'OSV (npm, Go, PyPI)', ok: false, detail: errMsg(err) } };
  }
}

// ── Node.js ──────────────────────────────────────────────────────────────────

export async function nodeFindings(subjects: Subject[]): Promise<{ findings: Finding[]; coverage: Coverage }> {
  const asked = subjects.filter((s) => s.source === 'node');
  if (!asked.length) return { findings: [], coverage: { source: 'Node.js releases', ok: true, detail: 'nothing to check' } };
  try {
    const index = await getJson<{ version: string; date: string; security: boolean }[]>('https://nodejs.org/dist/index.json');
    const findings: Finding[] = [];
    for (const s of asked) {
      const major = s.version.split('.')[0];
      const line = index.filter((r) => r.version.slice(1).split('.')[0] === major);
      const newer = line.filter((r) => (compareVersions(r.version, s.version) ?? 0) > 0);
      const security = newer.filter((r) => r.security);
      if (!security.length) continue;
      const latest = line[0]?.version.slice(1) ?? null;
      findings.push(
        finding(s, {
          // The newest security release is in the id on purpose: a NEW
          // security release is news, even if an older one was already open.
          id: `node-security-${security[0].version.slice(1)}`,
          kind: 'advisory',
          severity: 'high',
          summary: `${security.length} Node security release${security.length === 1 ? '' : 's'} since ${s.version}: ${security.map((r) => `${r.version} (${r.date})`).join(', ')}`,
          fixedIn: latest,
          url: 'https://nodejs.org/en/blog/vulnerability',
        }),
      );
    }
    return { findings, coverage: { source: 'Node.js releases', ok: true, detail: `${asked.length} runtimes` } };
  } catch (err) {
    return { findings: [], coverage: { source: 'Node.js releases', ok: false, detail: errMsg(err) } };
  }
}

// ── PostgreSQL ───────────────────────────────────────────────────────────────

export interface PgCve {
  cve: string;
  fixed: string[];
  score: number | null;
  summary: string;
}

/** postgresql.org/support/security/ is an HTML table: CVE · affected majors ·
 *  fixed-in versions · component and CVSS · description. No JSON exists. */
export function parsePgSecurityPage(html: string): PgCve[] {
  const strip = (s: string) =>
    s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
  const out: PgCve[] = [];
  for (const row of html.match(/<tr[\s\S]*?<\/tr>/g) ?? []) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => strip(m[1]));
    if (cells.length < 5) continue;
    const cve = /CVE-\d{4}-\d+/.exec(cells[0])?.[0];
    if (!cve) continue;
    const fixed = cells[2].match(/\d+\.\d+/g) ?? [];
    const score = /(\d+(?:\.\d+)?)\s*AV:/.exec(cells[3])?.[1];
    out.push({ cve, fixed, score: score ? Number(score) : null, summary: cells[4].replace(/\s*more details\s*$/i, '') });
  }
  return out;
}

export function cvssSeverity(score: number | null): Severity {
  if (score === null) return 'unknown';
  if (score >= 9) return 'critical';
  if (score >= 7) return 'high';
  if (score >= 4) return 'moderate';
  return 'low';
}

/** CVEs fixed in a later minor of the subject's own major. */
export function pgCvesFor(version: string, cves: PgCve[]): (PgCve & { fixedIn: string })[] {
  const major = version.split('.')[0];
  const out: (PgCve & { fixedIn: string })[] = [];
  for (const c of cves) {
    const mine = c.fixed.find((f) => f.split('.')[0] === major);
    if (mine && (compareVersions(version, mine) ?? 0) < 0) out.push({ ...c, fixedIn: mine });
  }
  return out;
}

export async function postgresFindings(subjects: Subject[], today = new Date()): Promise<{ findings: Finding[]; coverage: Coverage }> {
  const asked = subjects.filter((s) => s.source === 'postgres');
  if (!asked.length) return { findings: [], coverage: { source: 'PostgreSQL security', ok: true, detail: 'nothing to check' } };
  try {
    const [versions, html] = await Promise.all([
      getJson<{ major: string; latestMinor: string; eolDate?: string }[]>('https://www.postgresql.org/versions.json'),
      fetch('https://www.postgresql.org/support/security/', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20_000) }).then((r) => {
        if (!r.ok) throw new Error(`security page ${r.status}`);
        return r.text();
      }),
    ]);
    const cves = parsePgSecurityPage(html);
    const findings: Finding[] = [];
    for (const s of asked) {
      const major = s.version.split('.')[0];
      const info = versions.find((v) => v.major === major);
      if (info?.eolDate && new Date(info.eolDate) < today) {
        findings.push(finding(s, { id: `postgres-${major}-eol`, kind: 'behind', severity: 'high', summary: `PostgreSQL ${major} reached end of life on ${info.eolDate}; it gets no more security fixes.`, fixedIn: null, url: 'https://www.postgresql.org/support/versioning/' }));
      }
      const mine = pgCvesFor(s.version, cves);
      for (const c of mine) {
        findings.push(finding(s, { id: c.cve, kind: 'advisory', severity: cvssSeverity(c.score), summary: c.summary.slice(0, 240), fixedIn: c.fixedIn, url: `https://www.postgresql.org/support/security/${c.cve}/` }));
      }
      // The page parse found nothing but the version is behind: say so rather
      // than trusting a parser that may have silently stopped matching.
      const latest = info ? `${major}.${info.latestMinor}` : null;
      if (!mine.length && latest && (compareVersions(s.version, latest) ?? 0) < 0) {
        findings.push(finding(s, { id: `behind:postgres@${latest}`, kind: 'behind', severity: 'moderate', summary: `PostgreSQL ${s.version} is behind ${latest}. Minor releases usually carry security fixes; none were matched on the security page.`, fixedIn: latest, url: 'https://www.postgresql.org/support/security/' }));
      }
    }
    return { findings, coverage: { source: 'PostgreSQL security', ok: cves.length > 0, detail: cves.length ? `${cves.length} CVEs on the page, ${asked.length} servers` : 'security page parsed to nothing — has its layout changed?' } };
  } catch (err) {
    return { findings: [], coverage: { source: 'PostgreSQL security', ok: false, detail: errMsg(err) } };
  }
}

// ── GitHub repository advisories (Umami) ─────────────────────────────────────

interface RepoAdvisory {
  ghsa_id: string;
  cve_id: string | null;
  severity: string | null;
  summary: string;
  html_url: string;
  vulnerabilities?: { vulnerable_version_range?: string | null; patched_versions?: string | null }[];
}

export function repoAdvisoryFindings(s: Subject, advisories: RepoAdvisory[]): Finding[] {
  const out: Finding[] = [];
  for (const a of advisories) {
    const ranges = (a.vulnerabilities ?? []).map((v) => v.vulnerable_version_range ?? null);
    const verdicts = ranges.map((r) => inRange(s.version, r));
    if (verdicts.length && verdicts.every((v) => v === false)) continue;
    const unreadable = !verdicts.length || verdicts.every((v) => v !== true);
    const sev = (a.severity ?? '').toLowerCase();
    const patched = (a.vulnerabilities ?? []).map((v) => v.patched_versions).filter((p): p is string => !!p);
    out.push(
      finding(
        s,
        {
          id: a.ghsa_id,
          kind: 'advisory',
          severity: (['critical', 'high', 'moderate', 'low'].includes(sev) ? sev : sev === 'medium' ? 'moderate' : 'unknown') as Severity,
          summary: unreadable ? `${a.summary} (affected range "${ranges.join('; ')}" could not be read — check by hand)` : a.summary,
          fixedIn: patched.length ? nextAbove(s.version, patched.flatMap((p) => p.split(',').map((x) => x.replace(/[^\d.]/g, '')))) ?? patched[0] : null,
          url: a.html_url,
        },
        a.cve_id ? [a.cve_id] : [],
      ),
    );
  }
  return out;
}

export async function githubRepoFindings(subjects: Subject[]): Promise<{ findings: Finding[]; coverage: Coverage[] }> {
  const asked = subjects.filter((s) => s.source === 'github-repo' && s.repo);
  const findings: Finding[] = [];
  const coverage: Coverage[] = [];
  for (const repo of [...new Set(asked.map((s) => s.repo as string))]) {
    try {
      const advisories = await getJson<RepoAdvisory[]>(`https://api.github.com/repos/${repo}/security-advisories?state=published&per_page=100`, { headers: ghHeaders() });
      for (const s of asked.filter((x) => x.repo === repo)) findings.push(...repoAdvisoryFindings(s, advisories));
      coverage.push({ source: `${repo} advisories`, ok: true, detail: `${advisories.length} published` });
    } catch (err) {
      coverage.push({ source: `${repo} advisories`, ok: false, detail: errMsg(err) });
    }
  }
  return { findings, coverage };
}

// ── "behind the latest release" for tools with no advisory feed ──────────────

export async function releaseFindings(subjects: Subject[], now = Date.now()): Promise<{ findings: Finding[]; coverage: Coverage[] }> {
  const asked = subjects.filter((s) => s.source === 'release' && s.repo);
  const findings: Finding[] = [];
  const coverage: Coverage[] = [];
  for (const repo of [...new Set(asked.map((s) => s.repo as string))]) {
    try {
      const rel = await getJson<{ tag_name: string; published_at: string }>(`https://api.github.com/repos/${repo}/releases/latest`, { headers: ghHeaders() });
      const latest = rel.tag_name.replace(/^v/, '');
      for (const s of asked.filter((x) => x.repo === repo)) {
        if ((compareVersions(s.version, latest) ?? 0) >= 0) continue;
        const days = Math.round((now - Date.parse(rel.published_at)) / 86_400_000);
        findings.push(
          finding(s, {
            id: `behind:${s.name}@${latest}`,
            kind: 'behind',
            severity: 'low',
            summary: `${s.name} ${s.version} is behind ${latest} (released ${rel.published_at.slice(0, 10)}, ${days} days ago). ${s.name} publishes no advisory feed this can read, so this is version drift, not a known vulnerability.`,
            fixedIn: latest,
            url: `https://github.com/${repo}/releases`,
          }),
        );
      }
      coverage.push({ source: `${repo} releases`, ok: true, detail: `latest ${latest}` });
    } catch (err) {
      coverage.push({ source: `${repo} releases`, ok: false, detail: errMsg(err) });
    }
  }
  return { findings, coverage };
}

// ── OS security updates ──────────────────────────────────────────────────────

export function aptFindings(subjects: Subject[]): Finding[] {
  return subjects
    .filter((s) => s.source === 'apt')
    .map((s) =>
      finding(s, {
        id: 'apt-security',
        kind: 'os',
        severity: 'moderate',
        summary: `${s.version} pending update${s.version === '1' ? '' : 's'} from the distribution's security repository: ${(s.packages ?? []).slice(0, 8).join('; ')}${(s.packages?.length ?? 0) > 8 ? '; …' : ''}`,
        fixedIn: null,
        url: 'https://www.debian.org/security/',
      }),
    );
}
