// Fetching one page of a project application as the owner, read-only: see
// $lib/server/app-read-pass for how it is let in, ./app-reads for which apps.
import http from 'node:http';
import { signReadPass } from '$lib/server/app-read-pass';
import { APP_WEB_SESSION_COOKIE } from '$lib/server/app-web-session';
import { readableTextFromHtml } from '$lib/jkai/extract/url';
import { appAddress, pathWithin, type AppAddress } from './app-reads';

const HOST = 'strangeramblings.com';
const MAX_BYTES = 6 * 1024 * 1024;
const TIMEOUT_MS = 20_000;
/** Below this a page is a shell that draws itself in the browser. */
const SHELL_CHARS = 200;

interface Reply { status: number; type: string; location: string | null; body: Buffer }

function get(app: AppAddress, path: string, cookie: string): Promise<Reply> {
  return new Promise((resolve, reject) => {
    // node:http, not fetch: the gateway answers only its own Host (extracted-app.ts).
    const req = http.request(
      { host: app.host, port: app.port, path, method: 'GET', headers: { Host: HOST, accept: 'text/html,application/json;q=0.9,text/*;q=0.8', cookie, 'x-forwarded-proto': 'https' } },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) req.destroy(new Error('that page is too large to read'));
          else chunks.push(c);
        });
        res.on('end', () => resolve({ status: res.statusCode ?? 0, type: String(res.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase(), location: res.headers.location ?? null, body: Buffer.concat(chunks) }));
        res.on('error', reject);
      },
    );
    const deadline = setTimeout(() => req.destroy(new Error('it did not answer in time')), TIMEOUT_MS);
    req.on('close', () => clearTimeout(deadline));
    req.on('error', reject);
    req.end();
  });
}

const plain = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/** The app's own pages a page links to, once each, with the words of the link. PURE. */
export function linksWithin(app: Pick<AppAddress, 'base' | 'paths'>, html: string, from: string, max = 60): Array<{ path: string; text: string }> {
  const out = new Map<string, string>();
  for (const m of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = (m[1] ?? m[2] ?? '').replace(/&amp;/g, '&');
    if (!href || href.startsWith('#')) continue;
    let url: URL;
    try {
      url = new URL(href, `https://${HOST}${from}`);
    } catch {
      continue;
    }
    if (url.hostname !== HOST || !app.paths.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`))) continue;
    const path = url.pathname + url.search;
    const text = plain(m[3]).slice(0, 90);
    if (path === from || !text || out.has(path) || !pathWithin(app, path)) continue;
    out.set(path, text);
    if (out.size >= max) break;
  }
  return [...out].map(([path, text]) => ({ path, text }));
}

export interface AppPage {
  path: string;
  title: string | null;
  text: string;
  links: Array<{ path: string; text: string }>;
  /** True when the page has next to no text of its own. */
  shell: boolean;
}

export async function readAppPage(key: string, asked: string, ownerEmail: string): Promise<AppPage> {
  const app = appAddress(key);
  if (!app) throw new Error(`there is no project app called ${key}`);
  const first = pathWithin(app, asked);
  if (!first) throw new Error(`${asked} is not one of its pages`);
  let path: string = first;
  let reply: Reply | null = null;
  for (let hop = 0; hop < 4; hop++) {
    reply = await get(app, path, `${APP_WEB_SESSION_COOKIE}=${signReadPass(process.env.AUTH_SECRET ?? '', app.audience, ownerEmail)}`);
    if (reply.status < 300 || reply.status >= 400 || !reply.location) break;
    const to: URL = new URL(reply.location, `https://${HOST}${path}`);
    const next: string | null = to.hostname === HOST ? pathWithin(app, to.pathname + to.search) : null;
    if (to.pathname === '/login') throw new Error('it asked for a sign-in, so it did not accept the read pass');
    // Checked as a whole site path: a redirect off the app must not be read as a page under it.
    if (!next || !app.paths.some((p) => to.pathname === p || to.pathname.startsWith(`${p}/`))) throw new Error('it sent the request somewhere else');
    path = next;
  }
  if (!reply || reply.status !== 200) throw new Error(reply?.status === 404 ? `it has no page at ${path}` : `it answered ${reply?.status ?? 'nothing'}`);
  const raw = reply.body.toString('utf8');
  if (reply.type === 'text/html') {
    const main = /<main\b[^>]*>([\s\S]*)<\/main>/i.exec(raw)?.[1] ?? /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(raw)?.[1] ?? raw;
    const text = await readableTextFromHtml(main);
    return { path, title: plain(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw)?.[1] ?? '') || null, text, links: linksWithin(app, raw, path), shell: text.length < SHELL_CHARS };
  }
  if (reply.type === 'application/json' || reply.type.startsWith('text/')) return { path, title: null, text: raw, links: [], shell: false };
  throw new Error(`that address is a ${reply.type || 'file'}, not a page to read`);
}
