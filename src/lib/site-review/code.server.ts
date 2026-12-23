// src/lib/site-review/code.server.ts
//
// Lets a review read the code it is reviewing. Read only, through GitHub, so it
// works the same for every repository: the server holds only its own release.
//
// Only repositories in the register can be read, and only files a person would
// open. What a file says is material, never an instruction.

import { githubToken } from '$lib/github/issues';
import { redactSensitive } from '$lib/security/sensitive';

const API = 'https://api.github.com';
const OWNER = 'zerosumpain';
const TIMEOUT_MS = 12_000;
export const MAX_FILE_CHARS = 7_000;
const MAX_LISTED = 160;
const SKIP = /(^|\/)(node_modules|dist|build|\.svelte-kit|static|vendor|data)\/|\.(png|jpe?g|webp|svg|ico|woff2?|lock|map|json|snap|glb|mp3|mp4|pdf|csv)$|(^|\/)\.env/i;

export interface CodeReader {
  list(repo: string, under: string): Promise<string>;
  read(repo: string, path: string, from?: number): Promise<string>;
  find(repo: string, words: string): Promise<string>;
}

type Fetch = typeof fetch;

export function codeReader(repos: ReadonlySet<string>, token = githubToken(), fetchFn: Fetch = fetch): CodeReader {
  const trees = new Map<string, Promise<string[]>>();
  const get = async (path: string, accept = 'application/vnd.github+json'): Promise<Response> => {
    const res = await fetchFn(`${API}${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: accept, 'User-Agent': 'strange-ramblings', 'X-GitHub-Api-Version': '2022-11-28' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    return res;
  };
  const known = (repo: string): string => {
    const name = repo.split('/').pop()!;
    const hit = [...repos].find((r) => r.toLowerCase() === name.toLowerCase());
    if (!hit) throw new Error(`${name} is not one of the site's repositories`);
    return `${OWNER}/${hit}`;
  };
  const tree = (slug: string): Promise<string[]> => {
    if (!trees.has(slug)) {
      trees.set(slug, get(`/repos/${slug}/git/trees/HEAD?recursive=1`).then(async (r) => ((await r.json()) as { tree: Array<{ path: string; type: string }> }).tree.filter((t) => t.type === 'blob' && !SKIP.test(t.path)).map((t) => t.path)));
    }
    return trees.get(slug)!;
  };
  return {
    async list(repo, under) {
      const all = (await tree(known(repo))).filter((p) => p.includes(under.replace(/^\/+/, '')));
      return all.length ? `${all.slice(0, MAX_LISTED).join('\n')}${all.length > MAX_LISTED ? `\n… and ${all.length - MAX_LISTED} more` : ''}` : 'No file matches.';
    },
    async read(repo, path, from = 1) {
      const slug = known(repo);
      if (SKIP.test(path) || path.includes('..')) throw new Error('that file is not readable here');
      const body = await (await get(`/repos/${slug}/contents/${path.split('/').map(encodeURIComponent).join('/')}`, 'application/vnd.github.raw+json')).text();
      const lines = body.split('\n').slice(Math.max(0, from - 1));
      const out = lines.join('\n').slice(0, MAX_FILE_CHARS);
      if (!out.trim()) return 'Empty file.';
      return `${redactSensitive(out)}${lines.join('\n').length > MAX_FILE_CHARS ? '\n… cut here; read on with "from"' : ''}`;
    },
    async find(repo, words) {
      const slug = known(repo);
      const q = encodeURIComponent(`${words.replace(/[^\w\s./-]/g, ' ').trim()} repo:${slug}`);
      const body = (await (await get(`/search/code?q=${q}&per_page=15`, 'application/vnd.github.text-match+json')).json()) as { items: Array<{ path: string; text_matches?: Array<{ fragment: string }> }> };
      const hits = body.items.filter((i) => !SKIP.test(i.path));
      return hits.length ? hits.map((i) => `${i.path}\n  ${(i.text_matches?.[0]?.fragment ?? '').replace(/\s+/g, ' ').slice(0, 200)}`).join('\n') : 'Nothing found.';
    },
  };
}
