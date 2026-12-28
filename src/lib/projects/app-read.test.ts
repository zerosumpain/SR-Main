import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ port: 0 }));
vi.mock('$lib/server/access', () => ({ getOwnerEmails: () => ['owner@x.test'] }));
vi.mock('./app-reads', async (orig) => {
  const real = await orig<typeof import('./app-reads')>();
  return { ...real, appAddress: (k: string) => (real.appAddress(k) ? { ...real.appAddress(k)!, host: '127.0.0.1', port: at.port } : null) };
});
const real = await vi.importActual<typeof import('./app-reads')>('./app-reads');
const { tools } = await import('$lib/tools/registry-internal');
await import('$lib/tools/tools/project-read');
const { linksWithin } = await import('./app-read.server');
const { verifyReadPass, READ_PASS_AUDIENCES } = await import('$lib/server/app-read-pass');
const { MEMBER_FORBIDDEN_TOOLSETS } = await import('$lib/jkai/member-chat/policy');
const { MEMBER_SAFE_TOOLS } = await import('$lib/tools/invoke-contract');

const tool = tools.find((t) => t.name === 'project_read')!;
const run = (args: Record<string, unknown>, principalId = 'owner') => tool.handler(args, { emit: () => {}, principalId });
const asked: Array<{ method?: string; url?: string; host?: string; email: string | null }> = [];
let server: http.Server;

beforeAll(async () => {
  process.env.AUTH_SECRET ??= 's'.repeat(40);
  server = http.createServer((req, res) => {
    asked.push({ method: req.method, url: req.url, host: req.headers.host, email: verifyReadPass(process.env.AUTH_SECRET!, 'sr-casebook', /sr_app_session=([^;]+)/.exec(req.headers.cookie ?? '')?.[1]) });
    const html = (body: string) => (res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }), res.end(`<html><head><title>Packs &amp; decks</title></head><body><nav><a href="/projects/casebook/usage">Usage</a></nav>${body}</body></html>`));
    if (req.url === '/projects/casebook') return html(`<main><h1>Packs</h1><p>${'A pack about schools. '.repeat(20)}</p><a href="/projects/casebook/packs/one">One</a><a href="/admin">Admin</a></main>`);
    if (req.url === '/projects/casebook/old') return res.writeHead(303, { location: '/projects/casebook' }).end();
    if (req.url === '/projects/casebook/out') return res.writeHead(303, { location: '/login?callbackUrl=x' }).end();
    if (req.url === '/projects/casebook/away') return res.writeHead(303, { location: '/admin' }).end();
    if (req.url === '/projects/casebook/a.json') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ x: 'y'.repeat(30_000) }));
    if (req.url === '/projects/casebook/a.pdf') return res.writeHead(200, { 'content-type': 'application/pdf' }).end('%PDF');
    if (req.url === '/projects/casebook/shell') return html('<div id="app"></div>');
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  at.port = (server.address() as AddressInfo).port;
});
afterAll(() => void server.close());

describe('project_read', () => {
  it('is an owner read, out of every member\'s reach', async () => {
    expect(tool.effect).toBe('read');
    expect((MEMBER_FORBIDDEN_TOOLSETS as readonly string[]).includes('projects')).toBe(true);
    expect(MEMBER_SAFE_TOOLS.includes('project_read')).toBe(false);
    expect((await run({ project: 'casebook' }, 'u_member')).success).toBe(false);
    expect(asked).toHaveLength(0);
  });

  it('reads the front page with a pass, and offers the app\'s own links and no others', async () => {
    const r = await run({ project: 'casebook', path: '' });
    expect(r.data).toMatchObject({ title: 'Packs & decks', url: '/projects/casebook', text: expect.stringContaining('A pack about schools.') });
    expect((r.data as { links: Array<{ path: string }> }).links.map((l) => l.path)).toEqual(['/projects/casebook/usage', '/projects/casebook/packs/one']);
    expect(asked[0]).toEqual({ method: 'GET', url: '/projects/casebook', host: 'strangeramblings.com', email: 'owner@x.test' });
  });

  it('follows a redirect inside the app, and says so when it is sent out of it', async () => {
    expect((await run({ project: 'casebook', path: '/old' })).data).toMatchObject({ url: '/projects/casebook' });
    expect((await run({ project: 'casebook', path: '/out' })).error).toMatch(/sign-in/);
    expect((await run({ project: 'casebook', path: '/away' })).error).toMatch(/somewhere else/);
    expect((await run({ project: 'casebook', path: '/none' })).error).toMatch(/no page/);
    expect((await run({ project: 'casebook', path: '/a.pdf' })).error).toMatch(/not a page to read/);
  });

  it('reads JSON in parts, and names a page that is only a shell', async () => {
    const one = (await run({ project: 'casebook', path: '/a.json' })).data as { text: string; more: string };
    expect(one.more).toMatch(/offset 24000/);
    expect(((await run({ project: 'casebook', path: '/a.json', offset: 24_000 })).data as { text: string }).text.length).toBeLessThan(7000);
    expect((await run({ project: 'casebook', path: '/shell' })).data).toMatchObject({ note: expect.stringContaining('draws itself') });
  });
});

describe('which pages', () => {
  const app = { base: '/projects/casebook', paths: ['/projects/casebook'] };
  it('keeps a path inside the app', () => {
    expect(real.pathWithin(app, '')).toBe('/projects/casebook');
    expect(real.pathWithin(app, 'usage?x=1')).toBe('/projects/casebook/usage?x=1');
    expect(real.pathWithin(app, 'https://strangeramblings.com/projects/casebook/usage')).toBe('/projects/casebook/usage');
    for (const bad of ['/../../admin', '../spend', '/%2e%2e/%2e%2e/admin', '/..%2f..%2fadmin', '\\admin', '/logout', '/login']) expect(real.pathWithin(app, bad), bad).toBeNull();
  });
  it('drops links that leave it', () => {
    expect(linksWithin(app, '<a href="/projects/casebook-old/x">a</a><a href="https://evil.example/projects/casebook/x">b</a><a href="usage">c</a>', '/projects/casebook/')).toEqual([{ path: '/projects/casebook/usage', text: 'c' }]);
  });
  it('has an address and a pass for every app it lists', () => {
    for (const r of real.APP_READS) {
      const a = real.appAddress(r.key);
      expect(a, r.key).toBeTruthy();
      expect(READ_PASS_AUDIENCES.has(a!.audience), r.key).toBe(true);
    }
    expect(READ_PASS_AUDIENCES.size).toBe(real.APP_READS.length);
  });
});
