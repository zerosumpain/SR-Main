/** Each source's reader against a small invented reply in the real shape, and the rules every request keeps. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AllowanceSpent } from '$lib/context/research-step';

const h = vi.hoisted(() => ({
  fetch: vi.fn(),
  search: vi.fn(),
  grounded: vi.fn(),
  setting: vi.fn(async (_key: string): Promise<unknown> => null),
  token: '',
}));
vi.mock('$lib/server/safe-fetch', () => ({ guardedPublicFetch: h.fetch }));
vi.mock('$lib/deepdive/web-search', () => ({ search: h.search }));
vi.mock('../llm.server', () => ({ askGrounded: h.grounded }));
vi.mock('$lib/server/models/settings', () => ({ getSetting: h.setting }));
vi.mock('$lib/github/issues', () => ({ githubToken: () => h.token }));

const { ADAPTERS, adapterFor } = await import('./registry');
const { resetSourcePacing, fetchText } = await import('./http');
const { resetFeedMemory } = await import('./feeds');
const { parseGovUk } = await import('./govuk');
const { parseLegislation } = await import('./legislation');
const { parseCaselaw } = await import('./caselaw');
const { parseDebates, parseBills, parseCommittees } = await import('./parliament');
const { parseOns } = await import('./ons');
const { parseDataGovUk } = await import('./datagovuk');
const { parseCrossref } = await import('./crossref');
const { parseArxiv, arxivQuery } = await import('./arxiv');
const { parseEuropePmc } = await import('./europepmc');
const { parseDoaj } = await import('./doaj');
const { parseRepos, parseIssues } = await import('./github');
const { parseStackExchange } = await import('./stackexchange');
const { parseHackerNews } = await import('./hackernews');
const { parseNpm } = await import('./npm');
const { parseWikipedia } = await import('./wikipedia');
const { parseCommons } = await import('./commons');
const { parseOpenverse } = await import('./openverse');
const { parseOpenLibrary } = await import('./openlibrary');
const { parseWayback, waybackTarget } = await import('./wayback');
const { parseGdelt } = await import('./gdelt');
const { parseFeedStories, matchStories } = await import('./feeds');
const { parseOpenAlex } = await import('./openalex');
const { parseFactChecks } = await import('./factcheck');

const all = { limit: 10 };
const reply = (body: unknown, status = 200, truncated = false) => ({
  status,
  ok: status >= 200 && status < 300,
  headers: new Headers(),
  body: new TextEncoder().encode(typeof body === 'string' ? body : JSON.stringify(body)).buffer,
  finalUrl: 'https://example.test/',
  truncated,
});

beforeEach(() => {
  h.fetch.mockReset();
  h.search.mockReset();
  h.grounded.mockReset();
  h.setting.mockReset();
  h.setting.mockResolvedValue(null);
  h.token = '';
  resetSourcePacing();
  resetFeedMemory();
});

describe('government and law', () => {
  it('GOV.UK: makes links absolute and drops what is older than asked', () => {
    const body = {
      results: [
        { title: 'Kettle rules', link: '/guidance/kettle-rules', description: 'How to boil.', public_timestamp: '2026-10-01T08:00:00Z', organisations: [{ title: 'Department of Kettles' }] },
        { title: 'Old', link: '/old', public_timestamp: '2019-01-01T00:00:00Z' },
      ],
    };
    expect(parseGovUk(body, { limit: 5, since: new Date('2025-01-01') })).toEqual([
      { url: 'https://www.gov.uk/guidance/kettle-rules', title: 'Kettle rules', publisher: 'Department of Kettles', publishedAt: '2026-10-01T08:00:00.000Z', summary: 'How to boil.', licence: 'Open Government Licence v3.0' },
    ]);
    expect(() => parseGovUk({}, all)).toThrow('could not be read');
  });

  it('legislation: takes the page link, not the self or data links', async () => {
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom" xmlns:ukm="http://www.legislation.gov.uk/namespaces/metadata"><entry>
      <title>The Kettle Regulations 1995</title>
      <link rel="self" href="http://www.legislation.gov.uk/id/uksi/1995/1"/>
      <link href="http://www.legislation.gov.uk/uksi/1995/1/made"/>
      <link rel="alternate" type="application/pdf" href="http://www.legislation.gov.uk/uksi/1995/1/made/data.pdf"/>
      <published>1995-03-29T00:00:00Z</published><summary>Boiling.</summary></entry></feed>`;
    expect(await parseLegislation(xml, all)).toEqual([
      { url: 'https://www.legislation.gov.uk/uksi/1995/1/made', title: 'The Kettle Regulations 1995', publisher: 'legislation.gov.uk', publishedAt: '1995-03-29T00:00:00.000Z', summary: 'Boiling.', licence: 'Open Government Licence v3.0' },
    ]);
  });

  it('case law: adds the citation and names the court', async () => {
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom" xmlns:tna="https://caselaw.nationalarchives.gov.uk"><entry><title>A v B</title>
      <link href="https://caselaw.nationalarchives.gov.uk/ewca/civ/2026/1" rel="alternate"/><published>2026-02-01T00:00:00+00:00</published>
      <author><name>Court of Appeal</name></author>
      <link href="https://caselaw.nationalarchives.gov.uk/ewca/civ/2026/1/data.xml" rel="alternate" type="application/akn+xml"/>
      <tna:identifier type="ukncn">[2026] EWCA Civ 1</tna:identifier></entry></feed>`;
    const [c] = await parseCaselaw(xml, all);
    expect(c).toMatchObject({ url: 'https://caselaw.nationalarchives.gov.uk/ewca/civ/2026/1', title: 'A v B [2026] EWCA Civ 1', publisher: 'Court of Appeal' });
  });

  it('refuses XML with a DOCTYPE', async () => {
    await expect(parseLegislation('<!DOCTYPE x [<!ENTITY a "b">]><feed/>', all)).rejects.toThrow('could not be read');
    await expect(parseArxiv('<!doctype feed><feed/>', all)).rejects.toThrow('could not be read');
  });

  it('Parliament: builds the public page for a debate, a bill and a publication', () => {
    expect(parseDebates({ Results: [{ Title: 'Kettles: Safety', House: 'Commons', SittingDate: '2026-10-14T00:00:00', DebateSection: 'Westminster Hall', DebateSectionExtId: 'AB-1' }] })[0].url)
      .toBe('https://hansard.parliament.uk/commons/2026-10-14/debates/AB-1/KettlesSafety');
    expect(parseBills({ items: [{ billId: 9, shortTitle: 'Kettle Bill', currentStage: { description: '2nd reading', house: 'Lords' } }] })[0])
      .toMatchObject({ url: 'https://bills.parliament.uk/bills/9', summary: 'Latest stage: 2nd reading, Lords.' });
    expect(parseCommittees({ items: [{ id: 3, description: 'Letter on kettles', committee: { name: 'Kettle Committee' } }] })[0])
      .toMatchObject({ url: 'https://committees.parliament.uk/publications/3/default/', publisher: 'Kettle Committee' });
  });

  it('Parliament: one of its three services failing still answers; all three failing does not', async () => {
    h.fetch.mockImplementation(async (url: string) =>
      url.includes('bills-api') ? reply({ items: [{ billId: 9, shortTitle: 'Kettle Bill' }] }) : reply('nope', 500),
    );
    expect((await adapterFor('parliament')!.search('kettles', all)).map((c) => c.title)).toEqual(['Kettle Bill']);
    h.fetch.mockResolvedValue(reply('nope', 500));
    await expect(adapterFor('parliament')!.search('kettles', all)).rejects.toThrow('did not answer (HTTP 500)');
  });

  it('ONS and data.gov.uk', () => {
    expect(parseOns({ items: [{ title: 'Kettle index', uri: '/economy/kettles', summary: 'Prices.', release_date: '2026-01-02T00:00:00.000Z', type: 'timeseries' }] }, all)[0])
      .toMatchObject({ url: 'https://www.ons.gov.uk/economy/kettles', kind: 'data', publisher: 'Office for National Statistics' });
    expect(parseDataGovUk({ success: true, result: { results: [{ id: 'i1', name: 'kettles', title: 'Kettles', notes: 'Where they are', metadata_modified: '2026-07-08T13:30:43', license_title: 'OGL', organization: { title: 'A Council' } }] } }, all)[0])
      .toEqual({ url: 'https://www.data.gov.uk/dataset/i1/kettles', title: 'Kettles', publisher: 'A Council', publishedAt: '2026-07-08T13:30:43.000Z', kind: 'data', summary: 'Where they are', licence: 'OGL' });
  });
});

describe('published research', () => {
  it('Crossref: a DOI address, a plain abstract and a date from parts', () => {
    const body = { message: { items: [{ DOI: '10.1/x', title: ['On kettles'], author: [{ given: 'A', family: 'Bee' }], abstract: '<jats:p>They boil.</jats:p>', 'container-title': ['Journal of Kettles'], published: { 'date-parts': [[2024, 3]] } }] } };
    expect(parseCrossref(body, all)[0]).toMatchObject({ url: 'https://doi.org/10.1/x', summary: 'They boil.', author: 'A Bee', publisher: 'Journal of Kettles', publishedAt: '2024-03-01T00:00:00.000Z', kind: 'paper' });
  });

  it('arXiv: requires every word, and reads an entry', async () => {
    expect(arxivQuery('graph of "neural" networks')).toBe('all:graph AND all:neural AND all:networks');
    expect(arxivQuery('kettles', new Date('2026-01-05'))).toBe('all:kettles AND submittedDate:[202601050000 TO 999912312359]');
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>x</id><title>Boiling
      water</title><published>2023-06-26T15:09:14Z</published><link href="http://arxiv.org/abs/2306.1v1" rel="alternate" type="text/html"/>
      <link href="http://arxiv.org/pdf/2306.1v1" rel="related" type="application/pdf"/><summary>It boils.</summary><author><name>A Bee</name></author></entry></feed>`;
    expect((await parseArxiv(xml, all))[0]).toMatchObject({ url: 'https://arxiv.org/abs/2306.1v1', title: 'Boiling water', author: 'A Bee', summary: 'It boils.' });
  });

  it('Europe PMC, DOAJ and OpenAlex', () => {
    expect(parseEuropePmc({ resultList: { result: [{ id: '1', source: 'MED', title: '&lt;i&gt;Tea&lt;/i&gt; and sleep.' }] } }, all)[0])
      .toMatchObject({ url: 'https://europepmc.org/article/MED/1', title: 'Tea and sleep.' });
    expect(parseDoaj({ results: [{ bibjson: { title: 'Tea', year: '2024', month: '2', link: [{ type: 'fulltext', url: 'https://doi.org/10.1/t' }], journal: { title: 'Tea Studies' } } }] }, all)[0])
      .toMatchObject({ url: 'https://doi.org/10.1/t', publishedAt: '2024-02-01T00:00:00.000Z', publisher: 'Tea Studies' });
    expect(parseOpenAlex({ results: [{ title: 'Tea', doi: 'https://doi.org/10.1/t', abstract_inverted_index: { hot: [1], Very: [0] } }] }, all)[0])
      .toMatchObject({ url: 'https://doi.org/10.1/t', summary: 'Very hot' });
  });

  it('OpenAlex says it is unavailable until a key is saved', async () => {
    const openalex = adapterFor('openalex')!;
    expect(await openalex.available!()).toBe(false);
    await expect(openalex.search('tea', all)).rejects.toThrow('no key is saved');
    expect(h.fetch).not.toHaveBeenCalled();
    h.setting.mockResolvedValue({ value: 'k' });
    h.fetch.mockResolvedValue(reply({ results: [] }));
    expect(await openalex.available!()).toBe(true);
    await openalex.search('tea', all);
    const [url, sent] = h.fetch.mock.calls[0];
    expect(sent.headers.authorization).toBe('Bearer k');
    expect(url).not.toContain('api_key');
  });

  it('published fact checks: one candidate a review, in the checker\'s own words', async () => {
    const body = { claims: [{ text: 'Tea is blue', claimant: 'A post', claimReview: [{ publisher: { name: 'Fact Shop' }, url: 'https://facts.test/tea', title: 'No, tea is not blue', reviewDate: '2026-01-02T00:00:00Z', textualRating: 'False' }] }] };
    expect(parseFactChecks(body, all)[0]).toMatchObject({ publisher: 'Fact Shop', summary: 'Claim: Tea is blue. Said by: A post. Rated: False' });
    expect(parseFactChecks({}, all)).toEqual([]);
    const f = adapterFor('factcheck')!;
    h.setting.mockResolvedValue(null);
    await expect(f.search('tea', all)).rejects.toThrow('no key is saved');
    h.setting.mockResolvedValue({ value: 'g' });
    h.fetch.mockResolvedValue(reply({}));
    await f.search('tea', all);
    const [url, sent] = h.fetch.mock.calls[0];
    expect(sent.headers['x-goog-api-key']).toBe('g');
    expect(new URL(url).searchParams.has('key')).toBe(false);
  });
});

describe('code', () => {
  it('GitHub repositories and issues', () => {
    expect(parseRepos({ items: [{ html_url: 'https://github.com/a/b', full_name: 'a/b', description: 'A kettle', stargazers_count: 4, language: 'Go', license: { spdx_id: 'MIT' }, owner: { login: 'a' } }] }, all)[0])
      .toEqual({ url: 'https://github.com/a/b', title: 'a/b', publisher: 'GitHub', author: 'a', kind: 'repo', summary: 'A kettle · Go, 4 stars', licence: 'MIT' });
    expect(parseIssues({ items: [{ html_url: 'https://github.com/a/b/issues/1', title: 'Leaks', state: 'open', repository_url: 'https://api.github.com/repos/a/b', body: 'It leaks.' }] }, all)[0].title)
      .toBe('Leaks (a/b, open)');
  });

  it('GitHub works without a token, and never carries one off api.github.com', async () => {
    h.fetch.mockResolvedValue(reply({ items: [] }));
    await adapterFor('github')!.search('kettle', all);
    expect(h.fetch.mock.calls[0][1].headers.authorization).toBeUndefined();
    resetSourcePacing();
    h.token = 't';
    await adapterFor('github')!.search('kettle', all);
    const options = h.fetch.mock.calls[1][1];
    expect(options.headers.authorization).toBe('Bearer t');
    expect(options.allowUrl(new URL('https://api.github.com/x'))).toBe(true);
    expect(options.allowUrl(new URL('https://elsewhere.example/x'))).toBe(false);
  });

  it('Stack Overflow, Hacker News and npm', () => {
    expect(parseStackExchange({ items: [{ link: 'https://stackoverflow.com/questions/1/x', title: 'Why &quot;x&quot;?', body: '<p>Because</p>', creation_date: 1700000000, content_license: 'CC BY-SA 4.0' }] }, all)[0])
      .toMatchObject({ title: 'Why "x"?', summary: 'Because', licence: 'CC BY-SA 4.0' });
    expect(parseHackerNews({ hits: [{ objectID: '7', title: 'Ask', url: null, points: 3, num_comments: 2 }] }, all)[0])
      .toMatchObject({ url: 'https://news.ycombinator.com/item?id=7', summary: 'On Hacker News: 3 points, 2 comments.' });
    expect(parseNpm({ objects: [{ package: { name: '@a/b', version: '1.0.0', license: 'MIT', date: '2026-01-01T00:00:00Z' } }] }, all)[0])
      .toMatchObject({ url: 'https://www.npmjs.com/package/@a/b', title: '@a/b 1.0.0', licence: 'MIT' });
  });
});

describe('reference, images and books', () => {
  it('Wikipedia keeps search order and says when the service refused', () => {
    const body = { batchcomplete: true, query: { pages: [{ index: 2, title: 'B', fullurl: 'https://en.wikipedia.org/wiki/B' }, { index: 1, title: 'A', fullurl: 'https://en.wikipedia.org/wiki/A', extract: 'First.' }] } };
    expect(parseWikipedia(body, all).map((c) => c.title)).toEqual(['A', 'B']);
    expect(parseWikipedia({ batchcomplete: true }, all)).toEqual([]);
    expect(() => parseWikipedia({ error: { code: 'cirrussearch-too-busy-error' } }, all)).toThrow('too busy');
  });

  it('images carry their licence and author', () => {
    expect(parseCommons({ query: { pages: [{ title: 'File:Lamp.jpg', imageinfo: [{ descriptionurl: 'https://commons.wikimedia.org/wiki/File:Lamp.jpg', extmetadata: { LicenseShortName: { value: 'CC BY 4.0' }, Artist: { value: '<a href="x">Ann</a>' } } }] }] } }, all)[0])
      .toMatchObject({ title: 'Lamp.jpg', author: 'Ann', licence: 'CC BY 4.0', kind: 'file' });
    expect(parseOpenverse({ results: [{ title: 'Lamp', foreign_landing_url: 'https://photos.example/1', creator: 'Ann', license: 'by-nc', license_version: '2.0' }] }, all)[0])
      .toMatchObject({ author: 'Ann', licence: 'CC BY-NC 2.0' });
  });

  it('Open Library', () => {
    expect(parseOpenLibrary({ docs: [{ key: '/works/OL1W', title: 'Kettles', author_name: ['A Bee'], first_publish_year: 1965 }] }, all)[0])
      .toEqual({ url: 'https://openlibrary.org/works/OL1W', title: 'Kettles', publisher: 'Open Library', author: 'A Bee', summary: 'First published 1965.' });
  });

  it('Wayback: only an address can be looked up; newest copy first', () => {
    expect(waybackTarget('how do kettles work')).toBeNull();
    expect(waybackTarget('example.com/page')).toBe('https://example.com/page');
    const rows = [['urlkey', 'timestamp', 'original'], ['k', '20200101000000', 'https://example.com/'], ['k', '20261229201936', 'https://example.com/']];
    expect(parseWayback(rows, all).map((c) => c.url)).toEqual([
      'https://web.archive.org/web/20261229201936/https://example.com/',
      'https://web.archive.org/web/20200101000000/https://example.com/',
    ]);
    expect(parseWayback([], all)).toEqual([]);
  });
});

describe('news', () => {
  it('GDELT reads its odd dates', () => {
    expect(parseGdelt({ articles: [{ url: 'https://n.example/a', title: 'A', seendate: '20261229T201500Z', domain: 'n.example' }] }, all)[0].publishedAt)
      .toBe('2026-12-29T20:15:00.000Z');
    expect(parseGdelt({}, all)).toEqual([]);
  });

  it('a feed story is matched on the words, and its text is not kept', async () => {
    const rss = `<rss><channel><item><title>New kettle rules</title><link>https://n.example/a</link><description>&lt;p&gt;Boiling safety&lt;/p&gt;</description></item>
      <item><title>Football</title><link>https://n.example/b</link></item></channel></rss>`;
    const stories = await parseFeedStories(rss, 'A Feed');
    expect(matchStories(stories, 'kettle safety', all)).toEqual([{ url: 'https://n.example/a', title: 'New kettle rules', publisher: 'A Feed' }]);
  });
});

describe('the web and the assisted search', () => {
  it('web is the only paid source, keeps no passage, and lets a spent allowance through', async () => {
    expect(ADAPTERS.filter((a) => a.paid).map((a) => a.id)).toEqual(['web']);
    h.search.mockResolvedValue({ results: [{ title: 'T', url: 'https://t.example/a', content: 'passage', score: 1 }] });
    expect(await adapterFor('web')!.search('q', { limit: 3 })).toEqual([{ url: 'https://t.example/a', title: 'T' }]);
    expect(h.search.mock.calls[0][1]).toMatchObject({ purpose: 'research.step', maxResults: 3 });
    h.search.mockRejectedValue(new AllowanceSpent('paid searches'));
    await expect(adapterFor('web')!.search('q', all)).rejects.toThrow(AllowanceSpent);
  });

  it('grounded returns the links and nothing of the answer', async () => {
    h.grounded.mockResolvedValue({ text: 'An answer', links: [{ url: 'https://t.example/a', title: '' }, { url: 'javascript:alert(1)', title: 'x' }] });
    expect(await adapterFor('grounded')!.search('q', all)).toEqual([{ url: 'https://t.example/a', title: 'https://t.example/a' }]);
  });

  it('has unique ids and knows none it was not given', () => {
    expect(new Set(ADAPTERS.map((a) => a.id)).size).toBe(ADAPTERS.length);
    expect(adapterFor('nothing')).toBeNull();
  });
});

describe('every request', () => {
  const ask = (url: string, o: Partial<Parameters<typeof fetchText>[1]> = {}) => fetchText(url, { label: 'The source', minGapMs: 3_000, ...o });

  it('leaves the gap between two requests to one host, not between hosts', async () => {
    vi.useFakeTimers();
    try {
      const at: number[] = [];
      h.fetch.mockImplementation(async () => (at.push(Date.now()), reply('x')));
      const both = Promise.all([ask('https://a.example/1'), ask('https://a.example/2'), ask('https://b.example/1')]);
      await vi.advanceTimersByTimeAsync(3_000);
      await both;
      expect(at.map((t) => t - at[0])).toEqual([0, 0, 3_000]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sets a timeout and a size cap, and fails in plain words', async () => {
    h.fetch.mockResolvedValue(reply('x'));
    await ask('https://a.example/', { minGapMs: 0 });
    expect(h.fetch.mock.calls[0][1]).toMatchObject({ timeoutMs: expect.any(Number), maxBytes: expect.any(Number) });
    h.fetch.mockResolvedValue(reply('x', 200, true));
    await expect(ask('https://a.example/', { minGapMs: 0 })).rejects.toThrow('The source sent more than we will read.');
    h.fetch.mockRejectedValue(new Error('ssrf_blocked: nope'));
    await expect(ask('https://a.example/', { minGapMs: 0 })).rejects.toThrow('The source could not be reached.');
    h.fetch.mockResolvedValue(reply('slow down', 429));
    await expect(ask('https://c.example/', { minGapMs: 0 })).rejects.toThrow('too often');
  });

  it('stops at once when the step is cancelled', async () => {
    const controller = new AbortController();
    h.fetch.mockImplementation(() => new Promise(() => {}));
    const pending = ask('https://a.example/', { signal: controller.signal });
    await new Promise((r) => setTimeout(r, 0));
    controller.abort();
    await expect(pending).rejects.toThrow(/abort/i);
  });
});
