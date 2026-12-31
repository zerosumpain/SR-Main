/**
 * GitHub repositories and issues. Uses the site's token when there is one, for
 * the higher rate limit, and works without it.
 */
import { githubToken } from '$lib/github/issues';
import type { SourceAdapter, SourceSearchOptions } from './adapter';
import { fetchJson, unreadable } from './http';
import { clamp, day, isoDate, plain, tidy, webUrl } from './text';

interface Repo { html_url?: string; full_name?: string; description?: string | null; pushed_at?: string; stargazers_count?: number; language?: string | null; license?: { spdx_id?: string } | null; owner?: { login?: string } }
interface Issue { html_url?: string; title?: string; body?: string | null; updated_at?: string; state?: string; repository_url?: string; user?: { login?: string } }

export function parseRepos(body: { items?: Repo[] }, o: { limit: number }) {
  if (!Array.isArray(body?.items)) throw unreadable('GitHub');
  return tidy(
    body.items.map((r) => {
      const facts = [r.language, typeof r.stargazers_count === 'number' ? `${r.stargazers_count} stars` : null].filter(Boolean).join(', ');
      return {
        url: webUrl(r.html_url) ?? '',
        title: plain(r.full_name, 200) ?? '',
        publisher: 'GitHub',
        author: plain(r.owner?.login, 80),
        publishedAt: isoDate(r.pushed_at),
        kind: 'repo' as const,
        summary: plain([r.description, facts].filter(Boolean).join(' · ')),
        licence: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : undefined,
      };
    }),
    // `since` is already in the query.
    { limit: o.limit },
  );
}

export function parseIssues(body: { items?: Issue[] }, o: { limit: number }) {
  if (!Array.isArray(body?.items)) throw unreadable('GitHub');
  return tidy(
    body.items.map((i) => {
      const repo = i.repository_url?.split('/repos/')[1];
      const title = plain(i.title, 240);
      return {
        url: webUrl(i.html_url) ?? '',
        title: title ? `${title}${repo ? ` (${repo}, ${i.state ?? 'issue'})` : ''}` : '',
        publisher: 'GitHub',
        author: plain(i.user?.login, 80),
        publishedAt: isoDate(i.updated_at),
        summary: plain(i.body),
      };
    }),
    { limit: o.limit },
  );
}

async function ask<T>(path: string, q: string, o: SourceSearchOptions): Promise<T> {
  const token = githubToken();
  const p = new URLSearchParams({ q, per_page: String(clamp(o.limit)) });
  return fetchJson<T>(`https://api.github.com/search/${path}?${p}`, {
    label: 'GitHub',
    // Ten searches a minute without a token, thirty with one.
    minGapMs: token ? 2_100 : 6_500,
    signal: o.signal,
    headers: { accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    onlyHost: 'api.github.com',
  });
}

export const github: SourceAdapter = {
  id: 'github',
  label: 'GitHub repositories',
  paid: false,
  minGapMs: 2_100,
  async search(q, o) {
    return parseRepos(await ask('repositories', o.since ? `${q} pushed:>=${day(o.since)}` : q, o), o);
  },
};

export const githubIssues: SourceAdapter = {
  id: 'github-issues',
  label: 'GitHub issues',
  paid: false,
  minGapMs: 2_100,
  async search(q, o) {
    return parseIssues(await ask('issues', `${q} is:issue${o.since ? ` updated:>=${day(o.since)}` : ''}`, o), o);
  },
};
