import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import ReleasesHub from './ReleasesHub.svelte';
import CostDesk from './CostDesk.svelte';
import RepositoriesDesk from './RepositoriesDesk.svelte';
import { parseConsoleFilters, weeklyCadence } from '$lib/releases/console';
import { groupReleaseWork } from './work-groups';
import { buildSpendBand } from '$lib/releases/spend';
import type { OwnerReleasesData, PublicReleasesData } from './types';

// /releases serves two documents at one URL, and the anonymous one is the
// reason this file exists. Release summaries are machine-written prose about a
// codebase, so they quote the data that provoked the change — that is how a
// personal phone number reached the public internet on 2026-07-29, faithfully
// reported out of the commit body that carried it as a test case.
//
// The loader is what keeps the owner payload away from an anonymous reader.
// This asserts the second belt: that the TEMPLATE cannot put a sha, a file
// path, a commit body or a summariser control on the page when it was handed a
// public payload — `{#if owner}` is not a boundary, so nothing here may depend
// on one.

const SHA = 'deadbeefcafe1234';
const SECRET_PATH = 'src/lib/server/secrets/vault.ts';
const COMMIT_BODY = 'normalise the JID for the number that kept failing';
const footprint = {
  lines: 456789,
  files: 2345,
  categories: {
    code: { lines: 456789, files: 2345 },
    documentation: { lines: 120000, files: 200 },
    tests: { lines: 90000, files: 600 },
  },
  repositories: [],
  measuredAt: '2026-09-07T09:00:00Z',
  snapshotAt: '2026-09-07T09:00:00Z',
};

function publicData(over: Partial<PublicReleasesData> = {}): PublicReleasesData {
  return {
    mode: 'public',
    today: '2026-09-25',
    source: { code: 456789, documentation: 120000, tests: 90000, repositories: 1 },
    now: '2026-09-25T12:00:00.000Z',
    latest: { title: 'Deck editor chart room', version: '2026.07.11.4', deployedAt: '2026-07-11T23:37:00.000Z', repo: null },
    totals: {
      releases: 1004,
      commits: 2338,
      files: 7249,
      insertions: 690507,
      deletions: 106424,
      shipped: 357,
      firstDeploy: '2026-03-19T09:00:00.000Z',
      lastDeploy: '2026-07-29T13:52:00.000Z',
      days: 133,
    },
    cadence: [{ week: '2026-W30', deploys: 9, shipped: 14, insertions: 120, deletions: 34 }],
    kindMix: [{ kind: 'feature', count: 1 }],
    kindOptions: ['feature', 'fix', 'improvement', 'content'],
    items: [
      {
        kind: 'feature',
        title: 'Deck editor chart room',
        summary: 'Adds a chart editor to the deck builder.',
        surfaces: ['/decks'],
        version: '2026.07.11.4',
        deployedAt: '2026-07-11T23:37:00.000Z',
      },
    ],
    linkable: ['/decks'],
    filters: { kind: 'all', q: '', from: '', to: '' },
    ...over,
  };
}

function ownerData(over: Partial<OwnerReleasesData> = {}): OwnerReleasesData {
  return {
    mode: 'owner',
    today: '2026-09-25',
    source: { code: 456789, documentation: 120000, tests: 90000, repositories: 1 },
    now: '2026-09-25T12:00:00.000Z',
    latest: { title: 'Deck editor chart room', version: '2026.07.11.4', deployedAt: '2026-07-11T23:37:00.000Z', repo: null },
    filters: { repo: 'all', kind: 'all', impact: 'all', via: 'all', q: '', from: '', to: '', page: 0 },
    totals: {
      releases: 418,
      commits: 2338,
      files: 7249,
      insertions: 690507,
      deletions: 106424,
      pending: 0,
      failed: 11,
      minDate: '2026-03-19',
      maxDate: '2026-07-29',
    },
    vias: [{ via: 'github-actions', count: 400 }],
    repos: [{ repo: 'zerosumpain/SR-Main', count: 400 }, { repo: 'zerosumpain/SR-Drive', count: 72 }],
    kindDist: [{ kind: 'feature', count: 308 }],
    cadence: [{ week: '2026-W30', deploys: 9, shipped: 14, insertions: 120, deletions: 34 }],
    items: [
      {
        id: 1,
        repo: 'zerosumpain/SR-Main',
        version: '2026.07.29.6',
        sha: SHA,
        shortSha: SHA.slice(0, 8),
        prevSha: null,
        via: 'github-actions',
        deployedAt: new Date('2026-07-29T13:52:00.000Z'),
        title: 'Connector health monitoring',
        summary: 'Adds a daily alert.',
        summaryStatus: 'ok',
        summaryError: null,
        summaryModel: 'deepseek/deepseek-v4-flash',
        kinds: ['feature'],
        stats: { commits: 1, files: 10, insertions: 950, deletions: 5, prs: [] },
        commits: [
          {
            sha: SHA,
            short: SHA.slice(0, 8),
            author: 'John',
            date: '2026-07-29T13:52:00.000Z',
            subject: 'fix jid normalisation',
            body: COMMIT_BODY,
            pr: 61,
          },
        ],
        files: [{ path: SECRET_PATH, status: 'M', insertions: 4, deletions: 1 }],
        items: [
          {
            id: 9,
            kind: 'feature',
            impact: 'user-facing',
            title: 'Connector health',
            summary: 'A daily alert.',
            confidence: 'high',
            includes: ['a daily alert'],
            excludes: [],
            surfaces: ['/admin/connections'],
            files: [SECRET_PATH],
            commits: [SHA.slice(0, 8)],
          },
        ],
        itemCount: 1,
        corrected: false,
      },
    ],
    days: { '2026-07-29': { deploys: 31, insertions: 5000, deletions: 700 } },
    hasMore: true,
    sessions: {
      sessions: [
        {
          id: 'sess-1',
          title: 'Fold the changelog into the release log',
          project: 'strange-rambling-svelte',
          startedAt: new Date('2026-07-29T09:00:00Z'),
          endedAt: new Date('2026-07-29T15:00:00Z'),
          messageCount: 214,
          toolCallCount: 96,
          estCostUsd: 18.42,
          costKnown: true,
          pullRequests: [761],
          stages: [
            { stage: 'request', ordinal: 0, title: 'The ask', costUsd: 2.1 },
            { stage: 'result', ordinal: 1, title: 'Band D', costUsd: 12.3 },
          ],
          releaseIds: [1],
        },
      ],
      byRelease: { 1: ['sess-1'] },
      unlinkedInWindow: 3,
      sessionsWithoutPrs: 41,
    },
    ideas: {},
    ...over,
  };
}

/* What /releases/cost is handed. */
const spendBand = buildSpendBand(
  [
    {
      id: 'sess-1',
      title: 'Fold the changelog into the release log',
      project: 'strange-rambling-svelte',
      startedAt: '2026-07-29T09:00:00Z',
      costUsd: 18.42,
      costKnown: true,
      prs: [761],
      touched: [],
      tokens: { input: 10, cacheRead: 990 },
      breakdown: [{ model: 'claude-opus-5-5', source: 'subagent', costUsd: 4.2 }],
      stages: [{ stage: 'result', costUsd: 18.42 }],
      messageCount: 214,
    },
  ],
  [{ id: 1, deployedAt: '2026-07-29T13:52:00Z', prs: [761], files: [{ path: 'src/routes/releases/+page.svelte', insertions: 40, deletions: 2 }], items: ['Connector health'] }],
);

const costHtml = () => render(CostDesk, { props: { spend: spendBand, from: '', to: '', today: '2026-09-25' } }).body;

const html = (data: OwnerReleasesData | PublicReleasesData) =>
  render(ReleasesHub, { props: { data } }).body;

describe('the public document', () => {
  const body = html(publicData());

  it('renders the record itself', () => {
    expect(body).toContain('Deck editor chart room');
    expect(body).toContain('Adds a chart editor to the deck builder.');
    // The two unfiltered release-level figures plus the one filtered item count.
    expect(body).toContain('1,004');
    expect(body).toContain('357');
  });

  it('links only the surfaces the reader can open', () => {
    const item = { ...publicData().items[0], surfaces: ['/decks', '/jkai/canvas/[slug]', '/jkai/daydreams'] };
    const out = html(publicData({ items: [item], linkable: ['/decks'] }));
    expect(out).toContain('href="/decks"');
    expect(out).not.toContain('href="/jkai/canvas/[slug]"');
    expect(out).not.toContain('href="/jkai/daydreams"');
    expect(out).toContain('/jkai/daydreams');
  });

  it('carries the console furniture an anonymous reader is allowed', () => {
    expect(body).toContain('Search the releases');
    expect(body).toContain('All kinds');
    expect(body).toContain('A stack a week');
    expect(body).toContain('Last 30 days');
  });

  it('offers only the kinds its corpus can actually return', () => {
    // `infra` items are removed wholesale by the public filter, so offering
    // the option would be offering a guaranteed empty result.
    expect(body).toContain('>Feature</option>');
    expect(body).not.toContain('>Infra</option>');
    expect(body).not.toContain('>Chore</option>');
  });

  it('offers no owner control', () => {
    for (const control of [
      'Regenerate summary',
      'Full diff detail',
      'Show commit list',
      'All sources',
      'User-facing',
      'Summarise',
      'Retry',
      'All repositories',
      '/releases/cost',
      '/releases/repositories',
      '/releases/pulls',
    ]) {
      expect(body).not.toContain(control);
    }
  });

  it('carries no session, prompt or per-stage cost', () => {
    // Session data is owner-only STRUCTURALLY: the loader fetches it inside the owner
    // branch, so PublicReleasesData has no `sessions` member at all and the
    // anonymous render cannot ship the bytes even by mistake. This asserts the
    // rendered output too, because the type is only half the guarantee.
    const body = html(publicData());
    expect(body).not.toContain('The work behind it');
    expect(body).not.toContain('What the work');
    expect(body).not.toContain('Cost of a feature');
    expect(body).not.toContain('Feature ledger');
    expect(body).not.toContain('£');
    expect(body).not.toContain('$');
    expect(body).not.toContain('sess-1');
    expect(body).not.toMatch(/pull\/\d+/);
    expect(body.toLowerCase()).not.toContain('pull request');
  });

  it('leaks no sha, file path or commit prose', () => {
    expect(body).not.toContain(SHA);
    expect(body).not.toContain(SHA.slice(0, 8));
    expect(body).not.toContain(SECRET_PATH);
    expect(body).not.toContain(COMMIT_BODY);
  });
});

describe('the owner document', () => {
  const body = html(ownerData());

  it('renders the version log and the owner-only filters', () => {
    expect(body).toContain('2026.07.29.6');
    expect(body).toContain('Connector health monitoring');
    expect(body).toContain('Fold the changelog into the release log');
    expect(body).toContain('£14.55');
    expect(body).toContain('1 commit');
    // The day says what the whole day came to, not what this page holds of it.
    expect(body).toContain('31 releases');
    expect(body).toContain('All sources');
    expect(body).toContain('User-facing');
    expect(body).toContain('Older →');
    expect(body).toContain('Last 30 days');
    for (const room of ['cost', 'repositories', 'work']) expect(body).toContain(`href="/releases/${room}"`);
  });

  it('holds the evidence back until a release is opened', () => {
    // Entries render collapsed, so a 25-release page does not ship 25 releases'
    // worth of commit prose and file lists to the browser on first paint.
    expect(body).not.toContain('Regenerate summary');
    expect(body).not.toContain('fix jid normalisation');
    expect(body).not.toContain(COMMIT_BODY);
    expect(body).not.toContain(SECRET_PATH);
  });

  it('surfaces the summariser queue when something failed', () => {
    expect(body).toContain('Retry 11 failed');
  });

  it('says nothing about a queue that is empty', () => {
    const clean = html(ownerData({ totals: { ...ownerData().totals, pending: 0, failed: 0 } }));
    expect(clean).not.toContain('Retry');
    expect(clean).not.toContain('Summarise all');
  });

  it('leaves the money to its own page', () => {
    expect(body).not.toContain('Feature ledger');
    const cost = costHtml();
    expect(cost).toContain('What it cost');
    expect(cost).toContain('Cost of a feature');
    expect(cost).toContain('Feature ledger');
    expect(cost).toContain('Shipped (/releases)');
    expect(cost).toContain('£3.32');
    // A week narrows this page, not the log.
    expect(cost).toMatch(/href="\/releases\/cost\?from=/);
  });

  it('is not indexable copy — it names the full read', () => {
    expect(body).toContain('full read');
  });
});

describe('the repositories page', () => {
  const size = (lines: number) => ({ lines, files: 1 });
  const repo = (id: string, name: string, over = {}) => ({
    id, name, url: `https://github.com/zerosumpain/${name}`, role: 'Service', revision: 'abcdef1234567890',
    updatedAt: '2026-04-12T10:00:00Z', measuredAt: '2026-09-07T09:00:00Z', source: 'snapshot',
    code: size(1000), documentation: size(10), tests: size(100), ...over,
  });
  const spendRow = (id: string, project: string, costUsd: number) => ({
    id, title: id, project, startedAt: '2026-07-29T09:00:00Z', costUsd, costKnown: true, prs: [],
    touched: [], tokens: {}, breakdown: [], stages: [], messageCount: 20,
  });
  const spend = buildSpendBand(
    [spendRow('a', 'strange-rambling-svelte', 100), spendRow('b', 'sr-health', 40), spendRow('c', 'infrastructure', 7)],
    [],
  ).byRepository;
  const page = (...repositories: ReturnType<typeof repo>[]) =>
    render(RepositoriesDesk, {
      props: { footprint: { ...footprint, repositories } as never, spend, released: ['zerosumpain/SR-Main'] },
    }).body;

  it('gives each repository its size, spend and last change, and the rest one line', () => {
    const out = page(repo('main', 'SR-Main'), repo('health', 'SR-Health'));
    expect(out).toContain('datetime="2026-04-12T10:00:00Z"');
    // SR-Main's sessions are filed under the site's project slug.
    expect(out).toMatch(/SR-Main<\/a>[\s\S]*?£79/);
    expect(out).toContain('was spent outside these repositories');
    expect(out).toContain('Servers &amp; ops');
  });

  it('links to the log only where the log has something', () => {
    const out = page(repo('main', 'SR-Main'), repo('health', 'SR-Health'));
    expect(out).toContain('/releases?repo=zerosumpain%2FSR-Main#release-log');
    expect(out).not.toContain('repo=zerosumpain%2FSR-Health');
  });

  it('offers to archive everything except SR-Main', () => {
    const out = page(repo('main', 'SR-Main'), repo('smashamole', 'smashamole'));
    expect(out).toContain('Archive smashamole on GitHub');
    expect(out).not.toContain('Archive SR-Main on GitHub');
  });

  it('links a repository to where it runs, only when that is a web address', () => {
    const out = page(
      repo('policy-lab', 'Policy-Lab', { liveUrl: 'https://policy-lab.strangeramblings.com/' }),
      repo('odd', 'Odd', { liveUrl: 'javascript:alert(1)' }),
      repo('none', 'Nowhere'),
    );
    expect(out).toContain('href="https://policy-lab.strangeramblings.com/"');
    expect(out).toContain('Open Policy-Lab live');
    expect(out).not.toContain('javascript:');
    expect(out).not.toContain('Open Nowhere live');
  });
});

describe('visual time filter', () => {
  it('normalises invalid and reversed UTC dates', () => {
    expect(parseConsoleFilters(new URL('https://example.test/releases?from=2026-09-31&to=bad')).from).toBe('');
    expect(parseConsoleFilters(new URL('https://example.test/releases?from=2026-09-25&to=2026-08-01')))
      .toMatchObject({ from: '2026-08-01', to: '2026-09-25' });
  });

  it('preserves other filters in the links it makes', () => {
    const body = html(ownerData({ filters: { ...ownerData().filters, q: 'dashboard', from: '2026-07-01', to: '2026-07-31' } }));
    expect(body).toContain('q=dashboard');
    expect(body).toContain('2026-07-31');
  });
});

describe('session to release grouping', () => {
  it('keeps a shared PR and its commits together without duplicating a release', () => {
    const data = ownerData();
    const first = data.items[0];
    const second = { ...first, id: 2, version: '2026.07.29.7', commits: [
      { ...first.commits[0], sha: 'second-sha', short: 'second', subject: 'follow-up fix' },
    ] };
    const other = { ...first, id: 3, version: '2026.07.28.1', commits: [] };
    const session = data.sessions.sessions[0];
    const shared = { ...session, id: 'sess-2', title: 'Follow-up session', releaseIds: [2] };
    const groups = groupReleaseWork([first, second, other], {
      ...data.sessions,
      sessions: [{ ...session, releaseIds: [1, 2] }, shared],
      byRelease: { 1: ['sess-1'], 2: ['sess-1', 'sess-2'] },
    });

    expect(groups.map((group) => group.releases.map((release) => release.id))).toEqual([[1, 2], [3]]);
    expect(groups[0].sessions.map((item) => item.id)).toEqual(['sess-1', 'sess-2']);
    expect(groups[0].commitCount).toBe(2);
    expect(groups[1].sessions).toEqual([]);
  });
});

describe('counts read as English', () => {
  it('says entry, not entries, when a filter lands on one', () => {
    const one = html(publicData({ items: [publicData().items[0]] }));
    expect(one).toContain('1 entry matched');
    expect(one).not.toContain('1 entries');
    expect(one).toContain('1 change');
    expect(one).not.toContain('1 changes');
  });

  it('still pluralises everything else', () => {
    const many = html(publicData());
    expect(many).toContain('1,004 releases');
    expect(html(ownerData())).toContain('418 releases matched');
  });
});

describe('weeklyCadence', () => {
  it('rolls the public per-day series into ISO weeks', () => {
    // 2026-07-27 is a Monday; 2026-08-02 the Sunday that closes the same week.
    const weeks = weeklyCadence([
      { date: '2026-07-27', count: 2, shipped: 5, insertions: 12, deletions: 3 },
      { date: '2026-07-29', count: 6, shipped: 9, insertions: 20, deletions: 7 },
      { date: '2026-08-02', count: 1, shipped: 1, insertions: 2, deletions: 1 },
      { date: '2026-08-03', count: 4, shipped: 2, insertions: 5, deletions: 8 },
    ]);
    expect(weeks).toEqual([
      { week: '2026-W31', deploys: 9, shipped: 15, insertions: 34, deletions: 11 },
      { week: '2026-W32', deploys: 4, shipped: 2, insertions: 5, deletions: 8 },
    ]);
  });

  it('shows empty weeks as zero rather than joining distant releases', () => {
    const weeks = weeklyCadence([
      { date: '2026-07-27', count: 1, shipped: 1, insertions: 10, deletions: 2 },
      { date: '2026-08-10', count: 1, shipped: 1, insertions: 4, deletions: 7 },
    ]);
    expect(weeks.map((week) => week.deploys)).toEqual([1, 0, 1]);
    expect(weeks[1]).toMatchObject({ insertions: 0, deletions: 0 });
  });

  it('keeps only the most recent weeks, oldest first', () => {
    const days = Array.from({ length: 400 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
      count: 1,
      shipped: 1,
    }));
    const weeks = weeklyCadence(days, 40);
    expect(weeks).toHaveLength(40);
    expect(weeks[0].week < weeks[39].week).toBe(true);
  });
});

 it('shows how much source there is to both audiences', () => {
   for (const data of [publicData(), ownerData()]) {
     const body = html(data);
     expect(body).toContain('Lines of code now');
     expect(body).toContain('456,789');
     expect(body).toContain('690,507');
   }
 });

 it('reads a repository filter and refuses anything not shaped like owner/name', () => {
   expect(parseConsoleFilters(new URL('https://example.test/releases?repo=zerosumpain/SR-Drive')).repo).toBe('zerosumpain/SR-Drive');
   expect(parseConsoleFilters(new URL('https://example.test/releases')).repo).toBe('all');
   expect(parseConsoleFilters(new URL("https://example.test/releases?repo=x'%20or%201=1")).repo).toBe('all');
 });

 it('offers the owner a repository picker and tags releases from other repositories', () => {
   const base = ownerData();
   const drive = { ...base.items[0], id: 9, repo: 'zerosumpain/SR-Drive', version: '2026.07.29.9' };
   const owner = html(ownerData({ items: [base.items[0], drive] }));
   expect(owner).toContain('All repositories');
   expect(owner).toContain('SR-Drive (72)');
   expect(owner).toMatch(/class="repo[^>]*>SR-Drive</);
   expect(html(publicData())).not.toContain('All repositories');
 });
