/**
 * Pages and files, fetched once and shared by every run.
 *
 * Reading goes down a ladder, cheapest and politest first: the stored text if it
 * is fresh enough, the page itself (conditionally), an archived copy when it is
 * gone or refused, then the paid reader and the home browser. A refusal page is
 * recorded as blocked, never kept as though it were the page.
 */
import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { db, type DbExecutor } from '$lib/db';
import {
  fileEmbeddings,
  researchDocuments,
  researchSessions,
  researchWatches,
  sources,
  workflowFiles,
  type ResearchDocument,
} from '$lib/db/schema';
import { currentStepSpend } from '$lib/context/research-step';
import { readableFromHtml } from '$lib/deepdive/extract-local';
import { extract as tavilyExtract } from '$lib/deepdive/tavily';
import { CRAWLER_USER_AGENT, guardedPublicFetch } from '$lib/server/safe-fetch';
import { assertPublicUrl } from '$lib/server/ssrf-guard';
import { holdHost, robotsVerdict, waitTurn } from './robots.server';
import { documentKey, publisherOf } from './url';
import type { Candidate } from './types';

export const MAX_TEXT = 400_000;
const MAX_BYTES = 15 * 1024 * 1024;
const FRESH_MS = 24 * 60 * 60_000;
/** Less than this from a web page is a shell waiting for scripts, not the page. */
const THIN = 200;

const when = (value: string | null | undefined): Date | null => {
  const t = value ? Date.parse(value) : NaN;
  // A date in the future or before the web is a mistake in the page.
  return Number.isFinite(t) && t > 0 && t < Date.now() + 2 * FRESH_MS ? new Date(t) : null;
};

export async function ensureDocument(c: Candidate, exec: DbExecutor = db): Promise<ResearchDocument> {
  const key = c.url.startsWith('drive:') ? c.url : documentKey(c.url);
  const drive = key.startsWith('drive:');
  await exec
    .insert(researchDocuments)
    .values({
      key,
      url: c.url,
      title: c.title?.trim() || null,
      publisher: drive ? (c.publisher ?? null) : publisherOf(c.url, c.publisher) || null,
      kind: drive ? 'file' : (c.kind ?? (/\.pdf($|\?)/i.test(c.url) ? 'pdf' : 'page')),
      author: c.author ?? null,
      publishedAt: when(c.publishedAt),
      licence: c.licence ?? null,
    })
    .onConflictDoNothing();
  const [row] = await exec.select().from(researchDocuments).where(eq(researchDocuments.key, key)).limit(1);
  return row;
}

export async function addSource(
  o: { sessionId: string; candidate: Candidate; addedBy: string; leadId?: string },
  exec: DbExecutor = db,
): Promise<{ sourceId: string; documentId: string; isNew: boolean }> {
  return exec.transaction(async (tx) => {
    // The run's row is the lock that makes citation numbers come one at a time.
    const [run] = await tx.select({ id: researchSessions.id }).from(researchSessions).where(eq(researchSessions.id, o.sessionId)).for('update');
    if (!run) throw new Error('That research run no longer exists.');
    const document = await ensureDocument(o.candidate, tx);
    const [had] = await tx
      .select({ id: sources.id })
      .from(sources)
      .where(and(eq(sources.sessionId, o.sessionId), eq(sources.documentId, document.id)))
      .limit(1);
    if (had) return { sourceId: had.id, documentId: document.id, isNew: false };
    const [{ next }] = await tx
      .select({ next: sql<number>`coalesce(max(${sources.number}), 0)::int + 1` })
      .from(sources)
      .where(eq(sources.sessionId, o.sessionId));
    const [row] = await tx
      .insert(sources)
      .values({
        sessionId: o.sessionId,
        url: document.url,
        title: document.title ?? (o.candidate.title || null),
        snippet: o.candidate.summary?.slice(0, 1000) ?? null,
        domain: document.publisher,
        // Classic runs' column; step runs are ordered by number.
        phase: 1,
        documentId: document.id,
        number: next,
        addedBy: o.addedBy,
        leadId: o.leadId ?? null,
      })
      .returning({ id: sources.id });
    return { sourceId: row.id, documentId: document.id, isNew: true };
  });
}

// ---- Fetching ---------------------------------------------------------------

export interface FetchedPage {
  state: 'ok' | 'unchanged' | 'blocked' | 'gone' | 'failed';
  text?: string;
  title?: string | null;
  author?: string | null;
  publishedAt?: Date | null;
  kind?: string;
  etag?: string | null;
  lastModified?: string | null;
  via?: 'local' | 'pdf' | 'archive' | 'tavily' | 'browser' | 'drive';
  error?: string;
  /** The site was busy or out of reach: worth another try before long. */
  passing?: boolean;
}

const REFUSAL_TITLE = /^\W*(just a moment|attention required|access denied|are you (a )?(human|robot)|verify(ing)? (that )?you are|403 forbidden|before you continue|security check|pardon our interruption)/i;
const ERROR_TITLE = /^\W*(404\b|page not found|not found|error\b|sign ?in|log ?in|subscribe to (continue|read)|cookie (consent|settings|policy)|privacy consent|service unavailable)/i;
const REFUSAL_BODY = /(enable (javascript|cookies) (and cookies )?to (continue|proceed)|verify(ing)? (that )?you are (a )?human|complete the captcha|unusual traffic from your|(please )?(sign|log) ?in to (continue|view|read)|subscribe to (continue reading|read the full)|accept (all )?cookies to (continue|proceed)|the page you (requested|are looking for) (could not be|was not|cannot be) found|you have been blocked|request unsuccessful)/i;
const SIGN_IN_PATH = /\/(log-?in|sign-?in|signin|consent|captcha|sso)([/?.]|$)/i;

/** A challenge, consent, sign-in or error page wearing a 200. */
export function looksRefused(title: string | null | undefined, text: string, url: string, askedFor = url): boolean {
  const t = (title ?? '').trim();
  // Long text is an article, even one about captchas.
  if (text.length >= 2500) return false;
  if (REFUSAL_TITLE.test(t) || REFUSAL_BODY.test(text)) return true;
  if (t.length < 60 && ERROR_TITLE.test(t)) return true;
  // Sent somewhere to sign in or agree that was not what we asked for.
  return SIGN_IN_PATH.test(new URL(url).pathname) && !SIGN_IN_PATH.test(new URL(askedFor).pathname);
}

const unescape = (s: string) =>
  s.replace(/&(amp|quot|#39|apos|lt|gt);/g, (_, e: string) => ({ amp: '&', quot: '"', '#39': "'", apos: "'", lt: '<', gt: '>' })[e]!).trim();

function metaContent(html: string, names: string): string | null {
  for (const [tag] of html.matchAll(/<meta\b[^>]{0,800}>/gi)) {
    if (!new RegExp(`(?:name|property|itemprop)\\s*=\\s*["'](?:${names})["']`, 'i').test(tag)) continue;
    const value = /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    if (value) return unescape(value[1] ?? value[2]) || null;
  }
  return null;
}

/** Author and date, when the page states them. */
export function pageMetadata(html: string): { author: string | null; publishedAt: Date | null } {
  const head = html.slice(0, 500_000);
  const published = metaContent(head, 'article:published_time|datePublished|citation_publication_date|date|dc\\.date(\\.issued)?|pubdate')
    ?? /"datePublished"\s*:\s*"([^"]{4,40})"/.exec(head)?.[1];
  let author = metaContent(head, 'author|citation_author|dc\\.creator|article:author')
    ?? /"author"\s*:\s*(?:\[\s*)?\{[^{}]{0,300}?"name"\s*:\s*"([^"]{2,120})"/.exec(head)?.[1]
    ?? null;
  if (author && /^https?:/i.test(author)) author = null;
  return { author: author?.slice(0, 200) ?? null, publishedAt: when(published) };
}

function decode(body: ArrayBuffer, contentType: string): string {
  const declared = /charset=["']?([\w-]+)/i.exec(contentType)?.[1]
    ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(new TextDecoder().decode(body.slice(0, 2048)))?.[1];
  try {
    return new TextDecoder(declared ?? 'utf-8').decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}

interface Response {
  status: number;
  headers: Headers;
  body: ArrayBuffer;
  finalUrl: string;
  truncated: boolean;
}

/** Turn a 2xx response into text, or say why not. */
async function parse(res: Response, askedFor: string): Promise<FetchedPage> {
  const type = (res.headers.get('content-type') ?? '').toLowerCase();
  const magic = new TextDecoder('latin1').decode(res.body.slice(0, 5));
  if (magic === '%PDF-' || type.includes('application/pdf')) {
    if (res.truncated) return { state: 'failed', error: 'The PDF is too large to read.' };
    try {
      const text = await pdfText(Buffer.from(res.body));
      return text ? { state: 'ok', text, kind: 'pdf', via: 'pdf' } : { state: 'failed', error: 'The PDF holds pictures of pages, with no text to read.' };
    } catch {
      return { state: 'failed', error: 'The PDF could not be read.' };
    }
  }
  if (type.includes('html')) {
    const html = decode(res.body, type);
    const article = await readableFromHtml(html, res.finalUrl);
    const rawTitle = article?.title || /<title[^>]*>([^<]{0,300})/i.exec(html)?.[1];
    const title = rawTitle ? unescape(rawTitle) : null;
    const text = article?.content ?? '';
    const bare = text || html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (looksRefused(title, bare, res.finalUrl, askedFor)) return { state: 'blocked', error: 'The site showed a sign-in, consent or error page instead.' };
    if (text.length < THIN) return { state: 'failed', error: 'There was no readable text on the page.' };
    return { state: 'ok', text, title, via: 'local', ...pageMetadata(html) };
  }
  if (!type || /^text\/|json|xml|csv|markdown/.test(type)) {
    const text = decode(res.body, type).trim();
    // A NUL byte means it was never text.
    if (text && !text.includes('\u0000')) return { state: 'ok', text, via: 'local' };
  }
  return { state: 'failed', error: 'We cannot read this kind of file.' };
}

async function direct(url: string, known: { etag?: string | null; lastModified?: string | null }, signal?: AbortSignal): Promise<FetchedPage & { refusedByRobots?: boolean }> {
  const refused = { state: 'blocked' as const, refusedByRobots: true, error: 'The site asks automated readers not to read this page.' };
  const later = { state: 'failed' as const, passing: true, error: 'The site could not tell us its rules just now.' };
  try {
    const verdict = await robotsVerdict(url, signal);
    if (verdict !== 'allowed') return verdict === 'wait' ? later : refused;
    await waitTurn(url, signal);
    const res = await guardedPublicFetch(url, {
      headers: {
        'User-Agent': CRAWLER_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/pdf,text/plain;q=0.9,*/*;q=0.5',
        'Accept-Language': 'en-GB,en;q=0.8',
        ...(known.etag ? { 'If-None-Match': known.etag } : {}),
        ...(known.lastModified ? { 'If-Modified-Since': known.lastModified } : {}),
      },
      timeoutMs: 20_000,
      maxBytes: MAX_BYTES,
      maxRedirects: 5,
      readBody: (status) => status >= 200 && status < 300,
      signal,
    });
    const { status } = res;
    if (status === 304) return { state: 'unchanged' };
    if (status === 404 || status === 410) return { state: 'gone', error: 'The page is no longer there.' };
    if (status === 429 || status === 503) {
      holdHost(url, res.headers.get('retry-after'));
      return { state: 'failed', passing: true, error: 'The site asked us to slow down.' };
    }
    if ([401, 402, 403, 451].includes(status)) return { state: 'blocked', error: `The site refused to show the page (${status}).` };
    if (status < 200 || status >= 300) return { state: 'failed', passing: status >= 500 || status === 408, error: `The site answered with an error (${status}).` };
    // A redirect to another site is that site's rules.
    if (new URL(res.finalUrl).origin !== new URL(url).origin && (await robotsVerdict(res.finalUrl, signal)) === 'disallowed') return refused;
    const page = await parse(res, url);
    return { ...page, etag: res.headers.get('etag'), lastModified: res.headers.get('last-modified') };
  } catch (err) {
    signal?.throwIfAborted();
    const message = err instanceof Error ? err.message : String(err);
    if (message.startsWith('ssrf_blocked')) return { ...refused, error: 'That address is not a public web page.' };
    return { state: 'failed', passing: true, error: 'The page could not be fetched.' };
  }
}

/** The Internet Archive's closest copy, read as the original bytes. */
async function fromArchive(url: string, signal?: AbortSignal): Promise<FetchedPage | null> {
  const get = async (target: string) => {
    await waitTurn(target, signal);
    return guardedPublicFetch(target, { headers: { 'User-Agent': CRAWLER_USER_AGENT }, timeoutMs: 20_000, maxBytes: MAX_BYTES, maxRedirects: 5, signal });
  };
  try {
    const found = await get(`https://archive.org/wayback/available?url=${encodeURIComponent(url)}`);
    if (!found.ok) return null;
    const closest = (JSON.parse(new TextDecoder().decode(found.body)) as { archived_snapshots?: { closest?: { available?: boolean; status?: string; timestamp?: string } } })
      .archived_snapshots?.closest;
    if (!closest?.available || closest.status !== '200' || !/^\d+$/.test(closest.timestamp ?? '')) return null;
    const res = await get(`https://web.archive.org/web/${closest.timestamp}id_/${url}`);
    if (!res.ok) return null;
    const page = await parse(res, res.finalUrl);
    return page.state === 'ok' ? { ...page, via: 'archive' } : null;
  } catch {
    signal?.throwIfAborted();
    return null;
  }
}

async function fromTavily(url: string, signal?: AbortSignal): Promise<FetchedPage | null> {
  const step = currentStepSpend();
  // No allowance left is not a fault: the page simply stays unread.
  if (step && !(await step.reservePaidSearch())) return null;
  try {
    const text = (await tavilyExtract([url], { purpose: 'research.read', signal })).results[0]?.raw_content?.trim() ?? '';
    return text.length >= THIN && !looksRefused(null, text, url) ? { state: 'ok', text, via: 'tavily' } : null;
  } catch {
    signal?.throwIfAborted();
    return null;
  }
}

/**
 * The browser on the home connection, where configured. Never for an address the
 * guard would refuse. SCRAPER_PUBLIC_ONLY=1 says that machine's scrape.py knows
 * `publicOnly`: an older one ignores it, and a page's scripts could then reach
 * the home network, so without it this way of reading is off.
 */
async function fromBrowser(url: string, signal?: AbortSignal): Promise<FetchedPage | null> {
  const service = process.env.SCRAPER_SERVICE_URL;
  if (!service || process.env.SCRAPER_PUBLIC_ONLY !== '1') return null;
  try {
    await assertPublicUrl(url);
    const timeout = AbortSignal.timeout(30_000);
    const res = await fetch(service, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.SCRAPER_SERVICE_TOKEN ? { Authorization: `Bearer ${process.env.SCRAPER_SERVICE_TOKEN}` } : {}),
      },
      body: JSON.stringify({ url, profile: 'default', waitFor: { type: 'networkidle' }, extract: 'text', publicOnly: true }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { success?: boolean; pages?: { url?: unknown; fields?: { text?: unknown } }[] };
    const page = data.pages?.[0];
    const text = String(page?.fields?.text ?? '').trim();
    if (!data.success || text.length < THIN || typeof page?.url !== 'string') return null;
    // The browser follows redirects itself, and it sits on the home network: what it ended on must be public too.
    await assertPublicUrl(page.url);
    return looksRefused(null, text, page.url, url) ? null : { state: 'ok', text, via: 'browser' };
  } catch {
    signal?.throwIfAborted();
    return null;
  }
}

/**
 * Fetch a web page without storing anything. `directOnly` is for watching a
 * page: an archived or second-hand copy says nothing about what it says today.
 */
export async function fetchPage(
  url: string,
  o: { signal?: AbortSignal; etag?: string | null; lastModified?: string | null; directOnly?: boolean; allowPaid?: boolean } = {},
): Promise<FetchedPage> {
  const page = await direct(url, o, o.signal);
  if (page.state === 'ok' || page.state === 'unchanged' || o.directOnly || page.refusedByRobots) return page;
  if (page.state === 'gone') return (await fromArchive(url, o.signal)) ?? page;
  const other =
    (page.state === 'blocked' ? await fromArchive(url, o.signal) : null)
    ?? (o.allowPaid ? await fromTavily(url, o.signal) : null)
    ?? (await fromBrowser(url, o.signal));
  return other ?? page;
}

/** The text of one of the owner's files, as the file index reads it. */
async function fromDrive(fileId: string): Promise<FetchedPage> {
  const [file] = await db
    .select()
    .from(workflowFiles)
    .where(and(eq(workflowFiles.id, fileId), eq(workflowFiles.principalId, 'owner')))
    .limit(1);
  if (!file) return { state: 'gone', error: 'The file is no longer in Drive.' };
  const chunks = await db
    .select({ text: fileEmbeddings.text, start: fileEmbeddings.charStart, end: fileEmbeddings.charEnd })
    .from(fileEmbeddings)
    .where(eq(fileEmbeddings.fileId, fileId))
    .orderBy(fileEmbeddings.chunkOrd);
  let text = '';
  let reached = 0;
  // Chunks overlap: take from each only what the last did not have.
  for (const c of chunks) {
    const start = c.start ?? reached;
    text += start > reached && text ? `\n${c.text}` : c.text.slice(Math.max(0, reached - start));
    reached = Math.max(reached, c.end ?? start + c.text.length);
  }
  if (!text.trim() && !/^(image|audio|video)\//.test(file.mimeType)) {
    // Not indexed yet. Pictures and sound are left to the indexer, which pays a model for them.
    const [{ readBuffer }, { fileToText }] = await Promise.all([import('$lib/file-store/storage'), import('$lib/file-index/content')]);
    const out = await fileToText(await readBuffer(file.diskPath), file.mimeType, file.name);
    if (out.status === 'text') text = out.content.text;
  }
  return text.trim()
    ? { state: 'ok', text: text.trim(), title: file.name.split('/').pop(), via: 'drive' }
    : { state: 'failed', error: 'There is no text to read in this file.' };
}

async function pdfText(buf: Buffer): Promise<string> {
  return (await import('./pdf.server')).pdfText(buf);
}

export const textHash = (text: string) => createHash('sha256').update(text).digest('hex');
/** Postgres refuses NUL in text. */
export const storable = (text: string) => text.replace(/\u0000/g, '').slice(0, MAX_TEXT);

export async function readDocument(
  id: string,
  o: { signal?: AbortSignal; maxAgeMs?: number; allowPaid?: boolean } = {},
): Promise<{ state: 'ok' | 'unchanged' | 'blocked' | 'gone' | 'failed'; document: ResearchDocument; changed: boolean; passing?: boolean }> {
  const [doc] = await db.select().from(researchDocuments).where(eq(researchDocuments.id, id)).limit(1);
  if (!doc) throw new Error('That page is no longer stored.');
  const stored = doc.fetchState === 'ok' && !!doc.text;
  if (stored) {
    const fresh = doc.fetchedAt && Date.now() - doc.fetchedAt.getTime() < (o.maxAgeMs ?? FRESH_MS);
    // A watched page's text is changed by its watch alone, or a change would be swallowed before it was reported.
    const watched = () =>
      db.select({ id: researchWatches.id }).from(researchWatches).where(and(eq(researchWatches.documentId, id), eq(researchWatches.status, 'on'))).limit(1);
    if (fresh || (await watched()).length) return { state: 'unchanged', document: doc, changed: false };
  }

  const page = doc.key.startsWith('drive:')
    ? await fromDrive(doc.key.slice('drive:'.length))
    : await fetchPage(doc.url, {
        signal: o.signal,
        allowPaid: o.allowPaid,
        // Only ask "has it changed" when there is something to fall back on.
        etag: doc.text ? doc.etag : null,
        lastModified: doc.text ? doc.lastModified : null,
      });
  o.signal?.throwIfAborted();

  const save = async (values: Partial<typeof researchDocuments.$inferInsert>) =>
    (await db.update(researchDocuments).set(values).where(eq(researchDocuments.id, id)).returning())[0];

  if (page.state === 'unchanged') {
    return { state: 'unchanged', document: await save({ fetchState: 'ok', fetchedAt: new Date(), fetchError: null }), changed: false };
  }
  if (page.state !== 'ok') {
    // A page read before keeps its text: a bad day on their side is not news.
    const keep = !!doc.text && page.state !== 'gone';
    const document = await save({ fetchError: page.error ?? null, ...(keep ? {} : { fetchState: page.state, fetchedAt: new Date() }) });
    return { state: page.state, document, changed: false, passing: page.passing };
  }

  const text = storable(page.text!);
  const hash = textHash(text);
  const changed = !!doc.contentHash && doc.contentHash !== hash;
  // An archived copy is older than what we may already hold.
  if (page.via === 'archive' && doc.text) {
    return { state: 'unchanged', document: await save({ fetchState: 'ok', fetchedAt: new Date() }), changed: false };
  }
  const document = await save({
    text,
    contentHash: hash,
    etag: page.etag ?? null,
    lastModified: page.lastModified ?? null,
    title: doc.title ?? page.title?.slice(0, 500) ?? null,
    author: page.author ?? doc.author,
    publishedAt: page.publishedAt ?? doc.publishedAt,
    ...(page.kind ? { kind: page.kind } : {}),
    fetchState: 'ok',
    fetchedBy: page.via,
    fetchedAt: new Date(),
    fetchError: null,
  });
  return { state: changed || !doc.contentHash ? 'ok' : 'unchanged', document, changed };
}
