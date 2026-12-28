import { describe, it, expect } from 'vitest';
import { compareVersions, inRange, nextAbove } from './versions';
import { subjectsFromInventory, subjectsFromLockfile, cleanVersion } from './subjects';
import { composeMessage, countBySeverity, diffRuns, groupFindings } from './report';
import { acceptanceFor } from './accepted';
import { finding, parsePgSecurityPage, pgCvesFor, repoAdvisoryFindings, cvssSeverity } from './feeds.server';
import type { Finding, HostInventory, Subject } from './types';

describe('version arithmetic', () => {
  it('compares the way the feeds mean it', () => {
    expect(compareVersions('2.11.2', 'v2.11.9')).toBe(-1);
    expect(compareVersions('16.16', '16.13')).toBe(1);
    expect(compareVersions('22.24.0', '22.24')).toBe(0);
    expect(compareVersions('nightly', '1.0')).toBeNull();
  });

  it('reads the range strings maintainers actually write', () => {
    // Umami's two, verbatim from the 2026-12-12 review.
    expect(inRange('3.4.1', '<= 3.5.0')).toBe(true);
    expect(inRange('3.5.1', '<= 3.5.0')).toBe(false);
    // Caddy's compound and v-prefixed forms.
    expect(inRange('2.11.2', '>= 2.4.6, <= 2.11.7')).toBe(true);
    expect(inRange('2.11.9', '>= 2.4.6, <= 2.11.7')).toBe(false);
    expect(inRange('2.11.2', '< v2.11.5')).toBe(true);
  });

  it('refuses to guess at prose, so the caller reports it instead of dropping it', () => {
    expect(inRange('3.5.1', 'current (≥ 2.3.1, latest)')).toBeNull();
    expect(inRange('1.0.0', '')).toBeNull();
  });

  it('picks the nearest fixed release above the running one', () => {
    expect(nextAbove('8.21.3', ['5.2.8', '6.2.7', '7.5.14', '8.23.0'])).toBe('8.23.0');
    expect(nextAbove('9.0.0', ['8.23.0'])).toBeNull();
  });
});

const inv = (over: Partial<HostInventory>): HostInventory => ({
  inventory: 1,
  host: 'strangeserv',
  at: '2026-12-12T08:11:11Z',
  os: { id: 'debian', versionId: '13', codename: 'trixie', pretty: 'Debian GNU/Linux 13 (trixie)' },
  kernel: '6.12',
  tools: {},
  apt: { pending: [], rebootRequired: false },
  containers: [],
  ...over,
});

describe('what an inventory becomes', () => {
  it('folds containers on one base image into one subject naming all of them', () => {
    const subjects = subjectsFromInventory(
      'strangeserv',
      inv({
        tools: { node: '22.24.0', cloudflared: '2025.11.1' },
        containers: [
          { name: 'sr-drive-web-primary-1', image: 'sr-drive:1', project: null, imageId: 'a', env: { NODE_VERSION: '22.23.2' } },
          { name: 'sr-spine-web-primary-1', image: 'sr-spine:1', project: null, imageId: 'b', env: { NODE_VERSION: '22.23.2' } },
          { name: 'strange-rambling-app-db-1', image: 'pgvector/pgvector:0.8.7-pg16-bookworm', project: null, imageId: 'c', env: { PG_VERSION: '16.16-1.pgdg12+1' } },
          { name: 'strange-rambling-umami-1', image: 'ghcr.io/umami-software/umami:3.5.1@sha256:3a7d', project: null, imageId: 'd', env: {} },
          { name: 'strange-rambling-caddy-1', image: 'caddy:2.11.9-alpine', project: null, imageId: 'e', env: { CADDY_VERSION: 'v2.11.9' } },
        ],
      }),
    );
    const node = subjects.filter((s) => s.source === 'node');
    expect(node.map((s) => s.version).sort()).toEqual(['22.23.2', '22.24.0']);
    expect(node.find((s) => s.version === '22.23.2')?.where).toBe('strangeserv · sr-drive-web-primary-1, sr-spine-web-primary-1');
    expect(subjects.find((s) => s.source === 'postgres')?.version).toBe('16.16');
    expect(subjects.find((s) => s.name === 'umami')).toMatchObject({ source: 'github-repo', version: '3.5.1', repo: 'umami-software/umami' });
    expect(subjects.find((s) => s.name === 'github.com/caddyserver/caddy/v2')?.version).toBe('2.11.9');
    expect(subjects.find((s) => s.name === 'cloudflared')).toMatchObject({ source: 'release', version: '2025.11.1' });
  });

  it('reports only security-origin apt updates', () => {
    const subjects = subjectsFromInventory(
      'homeserv',
      inv({
        apt: {
          pending: [
            { name: 'openssl', from: '3.0.13-0ubuntu3.6', to: '3.0.13-0ubuntu3.7', security: true },
            { name: 'docker-ce', from: '29.2.1', to: '29.10.2', security: false },
          ],
          rebootRequired: false,
        },
      }),
    );
    const apt = subjects.filter((s) => s.source === 'apt');
    expect(apt).toHaveLength(1);
    expect(apt[0].packages).toEqual(['openssl 3.0.13-0ubuntu3.6 → 3.0.13-0ubuntu3.7']);
  });

  it('cleans distribution suffixes off versions', () => {
    expect(cleanVersion('16.13-1.pgdg12+1')).toBe('16.13');
    expect(cleanVersion('v22.23.2')).toBe('22.23.2');
  });
});

describe('what a lockfile becomes', () => {
  it('counts a package as build tooling only when every copy of it is dev', () => {
    const subjects = subjectsFromLockfile('SR-Main', {
      packages: {
        '': { version: '0.0.1' },
        'node_modules/vite': { version: '7.3.8', dev: true },
        'node_modules/ws': { version: '8.23.2' },
        'node_modules/a/node_modules/ws': { version: '8.23.2', dev: true },
        'node_modules/linked': { version: '1.0.0', link: true },
      },
    });
    expect(subjects.find((s) => s.name === 'vite')?.dev).toBe(true);
    expect(subjects.find((s) => s.name === 'ws')?.dev).toBe(false);
    expect(subjects.find((s) => s.name === 'linked')).toBeUndefined();
  });

  it('treats SvelteKit and devalue as shipped, though declared as dev', () => {
    const subjects = subjectsFromLockfile('SR-Main', {
      packages: { 'node_modules/@sveltejs/kit': { version: '2.70.4', dev: true }, 'node_modules/devalue': { version: '5.9.4', dev: true } },
    });
    expect(subjects.every((s) => s.dev === false)).toBe(true);
  });
});

const subject: Subject = { source: 'npm', scope: 'SR-Main', where: 'SR-Main · npm', name: '@sveltejs/kit', version: '2.70.4' };

describe('acceptances', () => {
  it('apply only inside their scope', () => {
    expect(acceptanceFor('GHSA-3r8g-jcqq-3p5j', [], 'SR-Main')).not.toBeNull();
    expect(acceptanceFor('GHSA-3r8g-jcqq-3p5j', [], 'an-app-nobody-reviewed')).toBeNull();
    // cookie was judged for SR-Main only.
    expect(acceptanceFor('GHSA-pxg6-pf52-xh8x', [], 'SR-Drive')).toBeNull();
  });

  it('hold only from the version that carries the fix', () => {
    for (const host of ['strangeserv', 'porkserv']) expect(acceptanceFor('GHSA-3xx8-742v-m4mq', [], host, '3.5.1')?.reason).toMatch(/3\.2\.0/);
    expect(acceptanceFor('GHSA-3xx8-742v-m4mq', [], 'porkserv', '3.1.0')).toBeNull();
    expect(acceptanceFor('GHSA-3xx8-742v-m4mq', [], 'porkserv', 'latest')).toBeNull();
    expect(acceptanceFor('GHSA-3xx8-742v-m4mq', [], 'porkserv')).toBeNull();
  });

  it('match on an alias as well as the id', () => {
    expect(acceptanceFor('CVE-0000-1', ['GHSA-ghv9-86vm-4v8m'], 'SR-Drive')).not.toBeNull();
  });

  it('keep an accepted finding visible but out of the counts', () => {
    const f = finding(subject, { id: 'GHSA-3r8g-jcqq-3p5j', kind: 'advisory', severity: 'high', summary: 'x', fixedIn: null, url: '' });
    expect(f.accepted?.reason).toMatch(/remote functions/);
    expect(countBySeverity([f]).high).toBe(0);
  });
});

const f = (key: string, severity: Finding['severity'], extra: Partial<Finding> = {}): Finding => ({
  key,
  id: key,
  kind: 'advisory',
  severity,
  scope: 'SR-Main',
  where: 'SR-Main · npm',
  name: 'pkg',
  version: '1.0.0',
  dev: false,
  summary: 'something',
  fixedIn: '1.0.1',
  url: '',
  ...extra,
});

describe('the weekly diff and message', () => {
  it('calls everything new on the first run, and only the difference after', () => {
    expect(diffRuns([f('a', 'high')], null).newKeys).toEqual(['a']);
    expect(diffRuns([f('a', 'high'), f('b', 'low')], [f('a', 'high'), f('c', 'low')])).toEqual({ newKeys: ['b'], resolvedKeys: ['c'] });
  });

  it('alerts on a new critical/high in running code, and only then', () => {
    const findings = [f('x|npm|a@1|A', 'critical', { name: 'a' }), f('x|npm|b@1|B', 'moderate', { name: 'b' })];
    const base = { findings, resolvedKeys: [], coverage: [] };
    expect(composeMessage({ ...base, newKeys: ['x|npm|a@1|A'] }).severity).toBe('alert');
    expect(composeMessage({ ...base, newKeys: ['x|npm|b@1|B'] }).severity).toBe('info');
    const build = [f('x|npm|a@1|A', 'critical', { dev: true })];
    expect(composeMessage({ findings: build, newKeys: ['x|npm|a@1|A'], resolvedKeys: [], coverage: [] }).severity).toBe('info');
  });

  it('says when a source could not be read, rather than reporting a clean estate', () => {
    const msg = composeMessage({ findings: [], newKeys: [], resolvedKeys: [], coverage: [{ source: 'porkserv inventory', ok: false, detail: 'timeout' }] });
    expect(msg.severity).toBe('warn');
    expect(msg.body).toMatch(/Could not check: porkserv inventory \(timeout\)/);
  });
});

describe('grouping advisories into things to upgrade', () => {
  // One Postgres three minors behind is twenty CVE rows that all say "16.16".
  const pg = (id: string, severity: Finding['severity'], fixedIn: string, extra: Partial<Finding> = {}) =>
    f(`strangeserv|postgres|postgres@16.13|${id}`, severity, { id, name: 'postgres', version: '16.13', scope: 'strangeserv', fixedIn, ...extra });

  it('makes one row per thing, coloured by its worst open advisory, fixed by the highest fix', () => {
    const groups = groupFindings([pg('CVE-1', 'moderate', '16.14'), pg('CVE-2', 'high', '16.16'), pg('CVE-3', 'critical', '16.15', { accepted: { reason: 'r', reviewed: 'd' } })], []);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ key: 'strangeserv|postgres|postgres@16.13', severity: 'high', fixedIn: '16.16' });
    expect(groups[0].open).toHaveLength(2);
    expect(groups[0].accepted).toHaveLength(1);
  });

  it('counts things to upgrade, not advisories', () => {
    expect(countBySeverity([pg('CVE-1', 'high', '16.16'), pg('CVE-2', 'high', '16.16'), f('x|npm|ws@8|G', 'high', { name: 'ws' })]).high).toBe(2);
  });

  it('names only the NEW advisories of a group in the message', () => {
    const findings = [pg('CVE-1', 'low', '16.16'), pg('CVE-2', 'high', '16.16')];
    const msg = composeMessage({ findings, newKeys: ['strangeserv|postgres|postgres@16.13|CVE-2'], resolvedKeys: [], coverage: [] });
    expect(msg.severity).toBe('alert');
    expect(msg.body).toMatch(/• high — postgres 16.13 in .*→ 16.16/);
  });
});

describe('feed parsing', () => {
  it('reads the PostgreSQL security table and keeps only fixes in our own major', () => {
    const html = `<table><tr><td><a>CVE-2026-120151</a> Announcement</td><td>18, 17, 16, 15</td><td>18.7, 17.12, 16.16, 15.20</td><td>core server 8.8 AV:N/AC:L</td><td>plpgsql record-field type confusion executes arbitrary code more details</td></tr>
      <tr><td>CVE-2026-1</td><td>18</td><td>18.7</td><td>core server 5.0 AV:N</td><td>only 18</td></tr></table>`;
    const cves = parsePgSecurityPage(html);
    expect(cves).toHaveLength(2);
    expect(cves[0]).toMatchObject({ cve: 'CVE-2026-120151', score: 8.8, summary: 'plpgsql record-field type confusion executes arbitrary code' });
    expect(pgCvesFor('16.13', cves).map((c) => [c.cve, c.fixedIn])).toEqual([['CVE-2026-120151', '16.16']]);
    expect(pgCvesFor('16.16', cves)).toEqual([]);
    expect(cvssSeverity(8.8)).toBe('high');
  });

  it('turns repository advisories into findings, unreadable ranges included', () => {
    const umami: Subject = { source: 'github-repo', scope: 'strangeserv', where: 'strangeserv · strange-rambling-umami-1', name: 'umami', version: '3.4.1', repo: 'umami-software/umami' };
    const out = repoAdvisoryFindings(umami, [
      { ghsa_id: 'GHSA-4c59-5rxv-66rp', cve_id: null, severity: 'critical', summary: 'SQL injection', html_url: 'u', vulnerabilities: [{ vulnerable_version_range: '<= 3.5.0', patched_versions: '3.5.1' }] },
      { ghsa_id: 'GHSA-8www-cffh-4q98', cve_id: null, severity: 'critical', summary: 'old', html_url: 'u', vulnerabilities: [{ vulnerable_version_range: '< 2.3.0', patched_versions: '2.3.1' }] },
      { ghsa_id: 'GHSA-3xx8-742v-m4mq', cve_id: null, severity: 'high', summary: 'share token', html_url: 'u', vulnerabilities: [{ vulnerable_version_range: 'current (≥ 2.3.1, latest)', patched_versions: null }] },
    ]);
    expect(out.map((x) => x.id)).toEqual(['GHSA-4c59-5rxv-66rp', 'GHSA-3xx8-742v-m4mq']);
    expect(out[0]).toMatchObject({ severity: 'critical', fixedIn: '3.5.1' });
    expect(out[1].summary).toMatch(/could not be read/);
    expect(out[1].accepted).toBeDefined();
  });
});
