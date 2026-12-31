/**
 * Every phone route for research, against a real database: who may, what comes
 * back in each state, and that nothing private or costly reaches a member.
 * Nothing searches, reads a page or calls a model.
 *
 * Each reply is also held against its example in `$lib/research/native-fixtures`,
 * which the app copies.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, inArray, like, sql } from 'drizzle-orm';

const OWNER = 'owner@example.test';
const who = vi.hoisted(() => ({
  email: 'owner@example.test' as string | null,
  grants: ['research:self'] as string[] | null,
  member: '',
}));

vi.mock('$env/dynamic/private', () => ({ env: Object.assign(process.env, { AUTH_ALLOWED_EMAILS: 'owner@example.test' }) }));
vi.mock('$lib/server/native-auth', () => ({
  identifyDevice: async () => (who.email ? { id: 'phone-itest', ownerEmail: who.email, label: 'iPhone', expiresAt: new Date('2030-01-01') } : null),
  touchDevice: async () => {},
}));
vi.mock('$lib/server/grants', async (original) => ({
  ...(await original<typeof import('$lib/server/grants')>()),
  loadMember: async () => (who.grants ? { principalId: who.member, grants: new Set(who.grants) } : null),
}));
vi.mock('$lib/deepdive/worker', async (original) => ({ ...(await original<typeof import('$lib/deepdive/worker')>()), startResearch: vi.fn() }));
vi.mock('$lib/research/llm.server', async (original) => ({
  ...(await original<typeof import('$lib/research/llm.server')>()),
  askJson: vi.fn(async () => ({ unsupported: [1] })),
}));

import { db } from '$lib/db';
import {
  accessUsage, entities, factEvidence, facts, relationships, researchArtefacts, researchChecks, researchDocuments, researchLeads,
  researchLinks, researchSessions, researchSteps, researchUpdates, sources, workflowFiles,
} from '$lib/db/schema';
import { deleteResearchSessionRows } from '$lib/deepdive/delete-session';
import { takeTurns } from '$lib/research/test-lock';

import * as board from './+server';
import * as news from './new/+server';
import * as run from './[id]/+server';
import * as seen from './[id]/seen/+server';
import * as findings from './[id]/findings/+server';
import * as finding from './[id]/findings/[factId]/+server';
import * as sourceList from './[id]/sources/+server';
import * as source from './[id]/sources/[sourceId]/+server';
import * as updates from './[id]/updates/+server';
import * as control from './[id]/control/+server';
import * as add from './[id]/add/+server';
import * as followUp from './[id]/follow-up/+server';
import * as graph from './[id]/graph/+server';
import * as connections from './[id]/connections/+server';
import * as runThings from './[id]/things/+server';
import * as things from './things/+server';
import * as thing from './things/[artefactId]/+server';
import * as file from './things/[artefactId]/file/+server';
import * as share from './things/[artefactId]/share/+server';
import * as studio from './studio/+server';
import * as drafts from './studio/drafts/+server';
import * as draft from './studio/drafts/[artefactId]/+server';
import * as checks from './checks/+server';
import * as check from './checks/[id]/+server';

takeTurns();

const TAG = `phone${Math.random().toString(36).slice(2, 10)}`;
who.member = `u_${TAG}`;
const made: string[] = [];
const ids = {} as Record<'full' | 'private' | 'classicPrivate' | 'mine' | 'fact' | 'source' | 'lead' | 'check' | 'file', string> &
  Record<'md' | 'svg' | 'page' | 'audio' | 'draft', string>;

type Handler = (event: unknown) => Promise<Response>;
async function call(handler: unknown, o: { method?: string; params?: Record<string, string>; query?: string; body?: unknown } = {}) {
  const url = new URL(`https://site.test/api/native/research${o.query ?? ''}`);
  const method = o.method ?? (o.body === undefined ? 'GET' : 'POST');
  const request = new Request(url, {
    method,
    headers: { authorization: `Bearer ${'x'.repeat(43)}`, 'content-type': 'application/json' },
    body: o.body === undefined ? undefined : JSON.stringify(o.body),
  });
  const res = await (handler as Handler)({ request, url, params: o.params ?? {}, locals: {} });
  const type = res.headers.get('content-type') ?? '';
  return { status: res.status, headers: res.headers, body: type.includes('application/json') ? await res.json() : await res.text() };
}

const asOwner = () => Object.assign(who, { email: OWNER, grants: ['research:self'] });
const asMember = (grants: string[] | null = ['research:self']) => Object.assign(who, { email: 'ann@example.test', grants });

/** Every key path of a reply. A list is read through its first entry; null fits anything. */
function mismatches(real: unknown, example: unknown, at = '$'): string[] {
  if (real === null || example === null) return [];
  if (Array.isArray(example)) {
    if (!Array.isArray(real)) return [`${at}: not a list`];
    return real.length && example.length ? mismatches(real[0], example[0], `${at}[0]`) : [];
  }
  if (typeof example === 'object') {
    if (typeof real !== 'object' || Array.isArray(real)) return [`${at}: not an object`];
    const a = real as Record<string, unknown>;
    const b = example as Record<string, unknown>;
    return [
      ...Object.keys(a).filter((k) => !(k in b)).map((k) => `${at}.${k}: not in the example`),
      ...Object.keys(b).filter((k) => !(k in a)).map((k) => `${at}.${k}: not in the reply`),
      ...Object.keys(a).filter((k) => k in b).flatMap((k) => mismatches(a[k], b[k], `${at}.${k}`)),
    ];
  }
  return typeof real === typeof example ? [] : [`${at}: ${typeof real}, example ${typeof example}`];
}
function matches(name: string, body: unknown) {
  if (process.env.DUMP_FIXTURES) writeFileSync(`${process.env.DUMP_FIXTURES}/${name}.json`, JSON.stringify(body, null, 2));
  else expect(mismatches(body, JSON.parse(readFileSync(`src/lib/research/native-fixtures/${name}.json`, 'utf8'))), name).toEqual([]);
}

async function session(over: Partial<typeof researchSessions.$inferInsert>) {
  const [row] = await db.insert(researchSessions).values({ topic: `${TAG} question`, engine: 'steps', depth: 'investigation', ...over }).returning();
  made.push(row.id);
  return row;
}

async function page(sessionId: string, n: number, url: string, title: string) {
  const [doc] = await db
    .insert(researchDocuments)
    .values({ key: `${TAG}:${sessionId}:${url}`, url, title, publisher: 'Example Gazette', text: `Trains run every ten minutes on weekdays. ${TAG}`, fetchedAt: new Date() })
    .returning();
  const [row] = await db
    .insert(sources)
    .values({ sessionId, url, title, phase: 1, number: n, documentId: doc.id, readState: 'used', addedBy: 'search', snippet: 'Every ten minutes.' })
    .returning();
  return row;
}

const EVERY_RUN_ROUTE: Array<[string, unknown, string, unknown?]> = [
  ['run', run.GET, 'GET'],
  ['seen', seen.POST, 'POST', {}],
  ['findings', findings.GET, 'GET'],
  ['source', source.GET, 'GET'],
  ['sources', sourceList.GET, 'GET'],
  ['updates', updates.GET, 'GET'],
  ['control', control.POST, 'POST', { action: 'pause' }],
  ['add', add.POST, 'POST', { urls: ['https://example.test/x'] }],
  ['follow-up', followUp.POST, 'POST', { question: 'And at weekends?' }],
  ['graph', graph.GET, 'GET'],
  ['connections', connections.GET, 'GET'],
  ['things', runThings.GET, 'GET'],
];

beforeAll(async () => {
  const full = await session({
    status: 'complete',
    completedAt: new Date(),
    round: 1,
    conversationId: 'thread-secret',
    report: {
      engine: 'steps', round: 1, writtenAt: new Date().toISOString(), executive_summary: 'Every ten minutes on weekdays.',
      answer: 'Trains run every ten minutes on weekdays [1].',
      sections: [{ key: 'detail', title: 'The detail', markdown: 'Weekends are thinner [1].' }],
      tables: [{ title: 'Times', columns: ['Day', 'Gap'], rows: [['Weekday', '10 minutes']] }],
      disputes: [], open_questions: ['What happens at weekends?'], would_change: ['A new timetable.'], cited: { sentences: 2, cited: 2 },
    },
  });
  ids.full = full.id;
  const src = await page(full.id, 1, `https://example.test/${TAG}`, 'The timetable');
  ids.source = src.id;
  const [fact] = await db
    .insert(facts)
    .values({ sessionId: full.id, sourceId: src.id, content: 'Trains run every ten minutes on weekdays.', standing: 'single', eventDate: new Date('2026-05-01') })
    .returning();
  ids.fact = fact.id;
  await db.insert(factEvidence).values({ sessionId: full.id, factId: fact.id, sourceId: src.id, stance: 'supports', quote: 'Trains run every ten minutes' });
  const [a, b] = await db.insert(entities).values([
    { sessionId: full.id, name: 'Example Rail', type: 'organisation' },
    { sessionId: full.id, name: 'Exampleton', type: 'location' },
  ]).returning();
  await db.insert(relationships).values({ sessionId: full.id, fromEntityId: a.id, toEntityId: b.id, relationshipType: 'serves', sentiment: 'neutral' });
  await db.insert(researchUpdates).values({ sessionId: full.id, kind: 'finding', headline: 'A new timetable', body: 'From May.', factIds: [fact.id], sourceIds: [src.id] });
  const [lead] = await db.insert(researchLeads).values({ sessionId: full.id, query: 'weekend timetable', status: 'done', origin: 'plan' }).returning();
  ids.lead = lead.id;
  await db.insert(researchSteps).values([
    { sessionId: full.id, kind: 'read', key: `read:${src.id}`, round: 1, status: 'done', note: 'Read The timetable', finishedAt: new Date(), paidSearches: 2, modelCalls: 3 },
    { sessionId: full.id, kind: 'plan', key: 'plan:1', round: 1, status: 'done', note: 'Planned 1 search, 1 of them paid', finishedAt: new Date() },
  ]);
  const other = await session({ status: 'complete', topic: `${TAG} related` });
  await db.insert(researchLinks).values([
    { sessionId: full.id, toKind: 'research', toRef: other.id, title: other.topic, href: `/research/${other.id}`, reason: 'Both read the timetable.', how: 'source' },
    { sessionId: full.id, toKind: 'trip', toRef: 'trip-1', title: 'Secret trip', href: '/trips/trip-1', reason: 'The same town.', how: 'name' },
  ]);
  const base = { sessionId: full.id, status: 'ready', inputs: { sessionIds: [full.id], options: {} }, costUsd: 1.5 };
  const rows = await db.insert(researchArtefacts).values([
    { ...base, kind: 'report-md', title: 'Report', content: { type: 'markdown', markdown: '# Report\n\nEvery ten minutes [1].' } },
    { ...base, kind: 'chart', title: 'Chart', content: { type: 'svg', svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>', alt: 'Gaps between trains' } },
    { ...base, kind: 'microsite', title: 'Page', content: { type: 'html', html: '<!doctype html><html><head><title>t</title></head><body><h1>t</h1><p>Words.</p></body></html>' } },
    { ...base, kind: 'audio', title: 'Listen', content: { type: 'chapters', chapters: [{ title: 'Trains', text: 'Every ten minutes.' }] } },
    { ...base, kind: 'draft', title: 'Draft', inputs: { sessionIds: [full.id], need: 'A note for the parish', options: { form: 'briefing' } }, content: { type: 'markdown', markdown: 'Trains run very frequently on every weekday morning and evening [1].', unsupported: [], uncited: [] } },
  ]).returning();
  [ids.md, ids.svg, ids.page, ids.audio, ids.draft] = rows.map((r) => r.id);

  const [f] = await db.insert(workflowFiles).values({ principalId: 'owner', name: `${TAG}/payslip.txt`, mimeType: 'text/plain', sizeBytes: 1, diskPath: `${TAG}/payslip.txt` }).returning();
  ids.file = f.id;
  ids.private = (await session({ status: 'working', topic: `${TAG} private` })).id;
  await page(ids.private, 1, `drive:${f.id}`, 'payslip.txt');
  const old = await session({ engine: 'classic', depth: 'brief', status: 'complete', topic: `${TAG} old private` });
  ids.classicPrivate = old.id;
  await page(old.id, 1, `drive:${f.id}`, 'payslip.txt');
  ids.mine = (await session({ engine: 'classic', depth: 'brief', status: 'complete', principalId: who.member, topic: `${TAG} member’s own` })).id;
});

beforeEach(asOwner);

afterAll(async () => {
  const mineRuns = await db.select({ id: researchSessions.id }).from(researchSessions).where(like(researchSessions.topic, `${TAG}%`));
  const all = [...new Set([...made, ...mineRuns.map((r) => r.id)])];
  await db.delete(researchSteps).where(sql`${researchSteps.sessionId} IS NULL AND ${researchSteps.createdAt} > now() - interval '10 minutes'`);
  await db.delete(researchChecks).where(like(researchChecks.claim, `%${TAG}%`));
  await db.delete(researchArtefacts).where(inArray(researchArtefacts.sessionId, all));
  for (const id of all) await db.transaction((tx) => deleteResearchSessionRows(tx, id));
  await db.delete(researchDocuments).where(like(researchDocuments.key, `%${TAG}%`));
  await db.delete(workflowFiles).where(eq(workflowFiles.id, ids.file));
  await db.delete(accessUsage).where(eq(accessUsage.principalId, who.member));
});

describe('who may', () => {
  const everywhere: Array<[string, unknown, string, unknown?]> = [
    ...EVERY_RUN_ROUTE,
    ['board', board.GET, 'GET'],
    ['start', board.POST, 'POST', { question: 'x', way: 'scan' }],
    ['new', news.GET, 'GET'],
    ['run PATCH', run.PATCH, 'PATCH', { topic: 'x' }],
    ['run DELETE', run.DELETE, 'DELETE'],
    ['finding', finding.PATCH, 'PATCH', { action: 'dismiss' }],
    ['source POST', source.POST, 'POST', { action: 'watch' }],
    ['connections PATCH', connections.PATCH, 'PATCH', { action: 'dismiss' }],
    ['make', runThings.POST, 'POST', { kind: 'chart' }],
    ['all things', things.GET, 'GET'],
    ['thing', thing.GET, 'GET'],
    ['remake', thing.POST, 'POST', {}],
    ['thing DELETE', thing.DELETE, 'DELETE'],
    ['file', file.GET, 'GET'],
    ['share', share.POST, 'POST', {}],
    ['unshare', share.DELETE, 'DELETE'],
    ['studio', studio.GET, 'GET'],
    ['draft ask', drafts.POST, 'POST', { need: 'x' }],
    ['draft check', draft.POST, 'POST', { action: 'check' }],
    ['checks', checks.GET, 'GET'],
    ['check', checks.POST, 'POST', { claim: 'x' }],
    ['one check', check.GET, 'GET'],
  ];

  it.each(everywhere)('%s refuses an unpaired phone, a removed member and one without research', async (_name, handler, method, body) => {
    const o = { method, body, params: { id: ids.full, sourceId: ids.source, factId: ids.fact, artefactId: ids.md } };
    who.email = null;
    expect((await call(handler, o)).status).toBe(401);
    asMember(null);
    expect((await call(handler, o)).status).toBe(403);
    asMember(['news:self']);
    expect((await call(handler, o)).status).toBe(403);
  });

  it.each(EVERY_RUN_ROUTE)('%s: an unknown run is 404 to anyone, the owner’s run to a member', async (_name, handler, method, body) => {
    const params = { id: 'nothing-here', sourceId: ids.source };
    expect((await call(handler, { method, body, params })).status).toBe(404);
    asMember();
    for (const id of ['nothing-here', ids.full, ids.private]) {
      expect((await call(handler, { method, body, params: { ...params, id } })).status).toBe(404);
    }
  });

  it('keeps the owner’s runs, made things and checks from a member', async () => {
    asMember();
    for (const handler of [thing.GET, file.GET]) expect((await call(handler, { params: { artefactId: ids.md } })).status).toBe(404);
    expect((await call(thing.DELETE, { method: 'DELETE', params: { artefactId: ids.md } })).status).toBe(404);
    expect((await call(finding.PATCH, { method: 'PATCH', body: { action: 'dismiss' }, params: { id: ids.full, factId: ids.fact } })).status).toBe(404);
    for (const handler of [share.POST, runThings.POST, drafts.POST, draft.POST, thing.POST]) {
      expect((await call(handler, { body: { kind: 'chart', action: 'check' }, params: { id: ids.mine, artefactId: ids.md } })).status).toBe(403);
    }
    const everything = JSON.stringify([(await call(board.GET)).body, (await call(things.GET)).body, (await call(studio.GET)).body, (await call(news.GET)).body]);
    for (const secret of [ids.full, ids.private, 'payslip']) expect(everything).not.toContain(secret);
  });

  it('shows a member their own run with nothing about money, and lets them add no pages', async () => {
    asMember();
    await db.update(researchSessions).set({ engine: 'steps', limits: { paidPerRun: 7 } }).where(eq(researchSessions.id, ids.mine));
    await db.insert(researchSteps).values({ sessionId: ids.mine, kind: 'plan', key: 'plan:1', round: 1, status: 'done', note: '2 searches, 2 of them paid', paidSearches: 2 });
    const { body } = await call(run.GET, { params: { id: ids.mine } });
    expect(body.run.ran).toMatchObject({ used: null, limits: null, steps: [] });
    expect(body.run.can).toMatchObject({ add: false, make: false, watch: false });
    expect(JSON.stringify(body)).not.toMatch(/paid|costUsd":\d/i);
    expect((await call(add.POST, { body: { urls: ['https://example.test/y'] }, params: { id: ids.mine } })).status).toBe(403);
    expect((await call(add.POST, { body: { text: 'and then?' }, params: { id: ids.mine } })).status).toBe(403);
    const changed = await call(run.PATCH, { method: 'PATCH', body: { topic: `${TAG} renamed` }, params: { id: ids.mine } });
    expect(changed.status).toBe(200);
    expect(changed.body).not.toHaveProperty('limits');
    expect((await call(run.PATCH, { method: 'PATCH', body: { limits: {} }, params: { id: ids.mine } })).status).toBe(403);
    await db.update(researchSessions).set({ engine: 'classic' }).where(eq(researchSessions.id, ids.mine));
  });

  it('shows the owner a private file without a web address for it', async () => {
    const view = (await call(run.GET, { params: { id: ids.private } })).body;
    expect(view.run.refs).toEqual([expect.objectContaining({ number: 1, url: null })]);
    const [row] = (await call(sourceList.GET, { params: { id: ids.private } })).body.items;
    expect(row).toMatchObject({ url: null, isFile: true, driveFileId: ids.file });
    const one = (await call(source.GET, { params: { id: ids.private, sourceId: row.id } })).body.source;
    expect(one.can.watch).toBe(false);
  });

  it('will not follow up a run that rests on a private file by searching for it', async () => {
    const res = await call(followUp.POST, { body: { question: 'What was the figure?' }, params: { id: ids.classicPrivate } });
    expect(res.status).toBe(409);
  });
});

describe('the board and starting', () => {
  it('gives the owner five ways and a member three', async () => {
    const mine = await call(board.GET);
    expect(mine.body.ways.map((w: { id: string }) => w.id)).toEqual(['instant', 'scan', 'brief', 'once', 'standing']);
    matches('board', mine.body);
    matches('library', (await call(board.GET, { query: `?q=${TAG}&limit=2` })).body);
    asMember();
    const theirs = await call(board.GET);
    expect(theirs.body.ways.map((w: { id: string }) => w.id)).toEqual(['instant', 'scan', 'brief']);
    expect(theirs.body.can).toEqual({ add: false, watch: false, make: false, draft: false });
    expect(theirs.body.runs.map((r: { id: string }) => r.id)).toEqual([ids.mine]);
  });

  it('starts a long run for the owner and refuses a member one, or a sixth in a day', async () => {
    const res = await call(board.POST, { body: { question: `${TAG} new`, way: 'once', links: [`https://example.test/${TAG}/new`] } });
    expect(res.status).toBe(201);
    expect(res.body.run).toMatchObject({ id: res.body.id, live: true, canAdd: true });
    matches('start', res.body);
    expect((await call(board.POST, { body: { question: 'x', way: 'forever' } })).status).toBe(400);
    expect((await call(board.POST, { body: { question: ' ', way: 'scan' } })).status).toBe(400);
    asMember();
    expect((await call(board.POST, { body: { question: `${TAG} m`, way: 'once' } })).status).toBe(403);
    expect((await call(board.POST, { body: { question: `${TAG} m`, way: 'standing' } })).status).toBe(403);
    expect((await call(board.POST, { body: { question: `${TAG} m`, way: 'scan', fromRunId: ids.full } })).status).toBe(404);
    await db.delete(accessUsage).where(eq(accessUsage.principalId, who.member));
    for (let i = 0; i < 5; i += 1) expect((await call(board.POST, { body: { question: `${TAG} m${i}`, way: 'scan' } })).status).toBe(201);
    const sixth = await call(board.POST, { body: { question: `${TAG} m6`, way: 'scan' } });
    expect(sixth.status).toBe(429);
    expect(sixth.body.error).toMatch(/limit/);
  });
});

describe('one run', () => {
  it('is compact, and says nothing changed until something does', async () => {
    const first = await call(run.GET, { params: { id: ids.full } });
    expect(first.body.changed).toBe(true);
    expect(first.body.run.refs[0]).toMatchObject({ number: 1, sourceId: ids.source });
    expect(first.body.run.counts.updates).toBe(1);
    expect(first.body.run.ran.used).toMatchObject({ paidSearches: 2 });
    expect(JSON.stringify(first.body)).not.toContain('thread-secret');
    matches('run', first.body);
    const again = await call(run.GET, { params: { id: ids.full }, query: `?since=${first.body.version}` });
    expect(again.body).toEqual({ changed: false, version: first.body.version });
    matches('run-unchanged', again.body);
    // Opening it did not mark it seen.
    expect((await call(news.GET)).body.runs).toBeGreaterThan(0);
    matches('new', (await call(news.GET)).body);
    matches('seen', (await call(seen.POST, { body: {}, params: { id: ids.full } })).body);
    const after = await call(run.GET, { params: { id: ids.full }, query: `?since=${first.body.version}` });
    expect(after.body.changed).toBe(true);
    expect(after.body.run.counts.updates).toBe(0);
  });

  it.each([
    ['draft', 'steps', { pause: true, resume: false, stop: true, add: true }],
    ['working', 'steps', { pause: true, resume: false, stop: true, add: true }],
    ['resting', 'steps', { pause: true, resume: false, stop: true, add: true }],
    ['paused', 'steps', { pause: false, resume: true, stop: true, add: true }],
    ['complete', 'steps', { pause: false, resume: false, stop: false, add: true }],
    ['partial', 'steps', { pause: false, resume: false, stop: false, add: true }],
    ['failed', 'steps', { pause: false, resume: false, stop: false, add: true }],
    ['cancelled', 'steps', { pause: false, resume: false, stop: false, add: true }],
    ['phase1', 'classic', { pause: false, resume: false, stop: true, add: false }],
    ['failed', 'classic', { pause: false, resume: true, stop: false, add: false }],
  ])('a %s %s run offers only what can be done', async (status, engine, can) => {
    const row = await session({ status, engine, heartbeatAt: new Date() });
    const { body } = await call(run.GET, { params: { id: row.id } });
    expect(body.run.status).toBe(status === 'phase1' ? 'working' : status);
    expect(body.run.can).toMatchObject(can);
    expect(body.run.report).toBeNull();
  });

  it('gives findings, one finding, sources, one source and what is new', async () => {
    const list = (await call(findings.GET, { params: { id: ids.full } })).body;
    expect(list).toMatchObject({ total: 1, next: null, items: [{ standingLabel: 'One source', backing: [1], against: [] }] });
    matches('findings', list);
    matches('finding', (await call(findings.GET, { params: { id: ids.full }, query: `?id=${ids.fact}` })).body);
    expect((await call(findings.GET, { params: { id: ids.full }, query: '?id=no' })).status).toBe(404);
    matches('sources', (await call(sourceList.GET, { params: { id: ids.full } })).body);
    const one = (await call(source.GET, { params: { id: ids.full, sourceId: ids.source } })).body;
    expect(one.source).toMatchObject({ text: null, hasText: true });
    matches('source', one);
    expect((await call(source.GET, { params: { id: ids.full, sourceId: ids.source }, query: '?text=1' })).body.source.text).toContain('every ten minutes');
    expect((await call(source.GET, { params: { id: ids.full, sourceId: 'no' } })).status).toBe(404);
    matches('updates', (await call(updates.GET, { params: { id: ids.full } })).body);
  });

  it('dismisses and restores, watches and stops watching', async () => {
    const params = { id: ids.full, factId: ids.fact, sourceId: ids.source };
    matches('finding-dismissed', (await call(finding.PATCH, { method: 'PATCH', body: { action: 'dismiss' }, params })).body);
    expect((await call(findings.GET, { params, query: '?dismissed=1' })).body.total).toBe(1);
    await call(finding.PATCH, { method: 'PATCH', body: { action: 'restore' }, params });
    matches('watch', (await call(source.POST, { body: { action: 'watch', important: true }, params })).body);
    const watching = (await call(run.GET, { params })).body.run.watches;
    expect(watching).toEqual([expect.objectContaining({ sourceId: ids.source, status: 'on', important: true })]);
    matches('run', (await call(run.GET, { params })).body);
    expect((await call(source.POST, { body: { action: 'unwatch' }, params })).body).toEqual({ ok: true });
  });

  it('pauses, resumes and stops, and says so', async () => {
    const row = await session({ status: 'working', topic: `${TAG} control` });
    await db.insert(researchSteps).values({ sessionId: row.id, kind: 'plan', key: 'plan:1', round: 1, ord: 100 });
    const params = { id: row.id };
    const paused = await call(control.POST, { body: { action: 'pause' }, params });
    expect(paused.body).toMatchObject({ ok: true, status: 'paused' });
    matches('control', paused.body);
    expect((await call(control.POST, { body: { action: 'resume' }, params })).body.status).toBe('working');
    expect((await call(control.POST, { body: { action: 'stop' }, params })).body.status).toBe('stopping');
    expect((await call(control.POST, { body: { action: 'explode' }, params })).status).toBe(400);
    const over = await call(control.POST, { body: { action: 'stop' }, params: { id: ids.full } });
    expect(over.status).toBe(409);
    matches('refused', over.body);
  });

  it('takes links or shared text, and a follow-up', async () => {
    const row = await session({ status: 'paused', round: 1, topic: `${TAG} add` });
    const params = { id: row.id };
    const links = await call(add.POST, { body: { text: `https://example.test/${TAG}/a` }, params });
    expect(links.body).toMatchObject({ ok: true, as: 'links', added: 1 });
    matches('add', links.body);
    const words = await call(add.POST, { body: { text: 'What about Sundays?' }, params });
    expect(words.body).toMatchObject({ ok: true, as: 'question' });
    expect((await call(add.POST, { body: {}, params })).status).toBe(400);
    const asked = await call(followUp.POST, { body: { question: 'And holidays?' }, params });
    expect(asked.body).toMatchObject({ runId: row.id, newRun: false });
    const child = await call(followUp.POST, { body: { question: `${TAG} and at night?` }, params: { id: ids.mine } });
    expect(child.body).toMatchObject({ newRun: true });
    expect(child.body.runId).not.toBe(ids.mine);
    matches('follow-up', child.body);
  });

  it('draws the graph and lists what it is tied to', async () => {
    const params = { id: ids.full };
    matches('graph', (await call(graph.GET, { params })).body);
    expect((await call(graph.GET, { params, query: '?about=nobody' })).status).toBe(404);
    const list = (await call(connections.GET, { params })).body;
    expect(list.runs).toHaveLength(1);
    expect(list.things).toHaveLength(1);
    matches('connections', list);
    const put = await call(connections.PATCH, { method: 'PATCH', body: { action: 'dismiss', id: list.things[0].linkId }, params });
    expect(put.body).toEqual({ ok: true });
    expect((await call(connections.GET, { params })).body.dismissed).toHaveLength(1);
  });

  it('deletes a run the reader may change', async () => {
    const row = await session({ status: 'complete', topic: `${TAG} delete` });
    expect((await call(run.DELETE, { method: 'DELETE', params: { id: row.id } })).status).toBe(204);
    expect((await call(run.GET, { params: { id: row.id } })).status).toBe(404);
  });
});

describe('made things, studio and checks', () => {
  it('lists, reads safely, serves the file and shares', async () => {
    matches('run-things', (await call(runThings.GET, { params: { id: ids.full } })).body);
    const all = (await call(things.GET, { query: '?limit=100' })).body;
    expect(all.items.map((t: { id: string }) => t.id)).toContain(ids.md);
    matches('things', all);
    const content = async (id: string) => (await call(thing.GET, { params: { artefactId: id } })).body;
    const md = await content(ids.md);
    expect(md.content.type).toBe('markdown');
    matches('thing-markdown', md);
    for (const id of [ids.svg, ids.page]) {
      const shown = await content(id);
      expect(shown.content.type).toBe('page');
      expect(shown.content.html).toContain("default-src 'none'");
    }
    matches('thing-page', await content(ids.svg));
    matches('thing-chapters', await content(ids.audio));
    const served = await call(file.GET, { params: { artefactId: ids.page }, query: '?download=1' });
    expect(served.headers.get('content-security-policy')).toContain('sandbox');
    expect(served.headers.get('content-disposition')).toContain('.html');
    const shared = await call(share.POST, { body: {}, params: { artefactId: ids.page } });
    matches('share', shared.body);
    expect((await call(share.DELETE, { method: 'DELETE', params: { artefactId: ids.page } })).body).toEqual({ ok: true });
    expect((await call(thing.GET, { params: { artefactId: 'no' } })).status).toBe(404);
  });

  it('gives a member’s own made thing no cost', async () => {
    const [row] = await db.insert(researchArtefacts).values({ sessionId: ids.mine, principalId: who.member, kind: 'report-md', title: 'Theirs', status: 'ready', costUsd: 3, content: { type: 'markdown', markdown: 'x' } }).returning();
    asMember();
    const { body } = await call(thing.GET, { params: { artefactId: row.id } });
    expect(body.thing).toMatchObject({ costUsd: null, can: { remake: false, delete: true, share: false, drive: false } });
    expect((await call(things.GET)).body.items).toEqual([expect.objectContaining({ costUsd: null })]);
    expect((await call(thing.DELETE, { method: 'DELETE', params: { artefactId: row.id } })).status).toBe(200);
  });

  it('makes, remakes and removes', async () => {
    const res = await call(runThings.POST, { body: { kind: 'timeline' }, params: { id: ids.full } });
    expect(res.status).toBe(202);
    expect(res.body.thing).toMatchObject({ status: 'queued', statusWords: 'Waiting to be made' });
    matches('make', res.body);
    expect((await call(runThings.POST, { body: { kind: 'casebook' }, params: { id: ids.full } })).status).toBe(400);
    expect((await call(thing.POST, { body: {}, params: { artefactId: res.body.thing.id } })).status).toBe(409);
    expect((await call(thing.POST, { body: {}, params: { artefactId: ids.md } })).status).toBe(202);
    expect((await call(thing.DELETE, { method: 'DELETE', params: { artefactId: res.body.thing.id } })).body).toEqual({ ok: true });
  });

  it('picks findings, drafts and checks a draft', async () => {
    const desk = (await call(studio.GET, { query: `?run=${ids.full}` })).body;
    expect(desk.findings.items).toEqual([expect.objectContaining({ id: ids.fact, standingLabel: 'One source' })]);
    matches('studio', desk);
    const asked = await call(drafts.POST, { body: { need: 'A note for the parish', factIds: [ids.fact] } });
    expect(asked.status).toBe(202);
    matches('draft', asked.body);
    const checked = await call(draft.POST, { body: { action: 'check' }, params: { artefactId: ids.draft } });
    expect(checked.body.checked).toBe(1);
    matches('draft-check', checked.body);
    const revised = await call(draft.POST, { body: { action: 'revise', note: 'Shorter' }, params: { artefactId: ids.draft } });
    expect(revised.body.thing.status).toBe('queued');
  });

  it('checks a claim, keeps each reader’s checks apart and counts a member’s', async () => {
    const claim = `${TAG} trains run every ten minutes`;
    const res = await call(checks.POST, { body: { claim, runId: ids.full } });
    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({ complete: false, check: { status: 'queued', verdict: null, runId: ids.full } });
    matches('check-asked', res.body);
    const [row] = await db.select().from(researchChecks).where(eq(researchChecks.id, res.body.check.id));
    expect(row.askedFrom).toBe('phone');
    await db.update(researchChecks).set({ status: 'done', verdict: 'supported', summary: 'One page says so.', checkedAt: new Date(), evidence: [{ url: 'https://example.test/t', title: 'The timetable', publisher: 'Example Gazette', stance: 'supports', quote: 'every ten minutes' }] }).where(eq(researchChecks.id, row.id));
    const done = await call(check.GET, { params: { id: row.id } });
    expect(done.body.check.verdictLabel).toBe('Supported');
    matches('check', done.body);
    matches('checks', (await call(checks.GET)).body);
    expect((await call(checks.POST, { body: {} })).status).toBe(400);
    asMember();
    expect((await call(check.GET, { params: { id: row.id } })).status).toBe(404);
    expect(JSON.stringify((await call(checks.GET)).body)).not.toContain(row.id);
    expect((await call(checks.POST, { body: { claim, runId: ids.full } })).status).toBe(404);
    await db.delete(accessUsage).where(eq(accessUsage.principalId, who.member));
    for (let i = 0; i < 5; i += 1) expect((await call(checks.POST, { body: { claim: `${TAG} claim number ${i}`, allowPaid: true } })).status).toBe(202);
    expect((await call(checks.POST, { body: { claim: `${TAG} claim number six` } })).status).toBe(429);
    const bought = await db.select().from(researchSteps).where(sql`${researchSteps.kind} = 'check-claim' AND ${researchSteps.payload} ->> 'allowPaid' = 'true'`);
    expect(bought).toEqual([]);
  });
});
