/** Checking, connecting and making against a real database. The network and the model are stubbed. */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, inArray, like } from 'drizzle-orm';

const net = vi.hoisted(() => ({ fetch: vi.fn() }));
const model = vi.hoisted(() => ({ json: vi.fn(), grounded: vi.fn() }));
const search = vi.hoisted(() => ({ adapters: {} as Record<string, ReturnType<typeof vi.fn>>, past: vi.fn() }));
const casebook = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }));
vi.mock('$lib/server/safe-fetch', () => ({ CRAWLER_USER_AGENT: 'bot', guardedPublicFetch: net.fetch }));
vi.mock('$lib/server/ssrf-guard', () => ({ assertPublicUrl: async () => {} }));
vi.mock('./robots.server', () => ({ robotsVerdict: async () => 'allowed', waitTurn: async () => {}, holdHost: () => {} }));
vi.mock('./llm.server', () => ({ askJson: model.json, askText: async () => '', askGrounded: model.grounded }));
vi.mock('./sources/registry', () => ({
  adapterFor: (id: string) => (search.adapters[id] ? { id, label: id, search: search.adapters[id] } : null),
}));
vi.mock('$lib/deepdive/research-search', () => ({ searchResearch: search.past }));
vi.mock('$lib/server/extracted-app', () => {
  class ExtractedAppError extends Error { detail?: string }
  return { ExtractedAppError, postToExtracted: casebook.post, getFromExtracted: casebook.get };
});
vi.mock('$lib/file-index/store', () => ({ reindexFileInBackground: () => {} }));
vi.mock('$lib/intel-client/outbox', () => ({ enqueueIntelJob: async () => {} }));

const { db } = await import('$lib/db');
const s = await import('$lib/db/schema');
const { ExtractedAppError } = await import('$lib/server/extracted-app');
const { checkClaim, runCheckNow, startCheck } = await import('./check.server');
const { addLink, connectRun, relatedRuns, runLinks, setDismissed } = await import('./links.server');
const make = await import('./make.server');
const { startDraft, gather, checkDraft, reviseDraft } = await import('./studio.server');
const { addSource } = await import('./page-store.server');

const tag = `itest-making-${process.pid}-${Date.now()}`;
const runs: string[] = [];
const signal = () => new AbortController().signal;
const url = (host: string) => `https://${host}.${tag}.example/page`;
const LINE = 'The bus fare in the town rose by twelve per cent last spring.';

beforeEach(() => {
  vi.clearAllMocks();
  search.adapters = {};
  search.past.mockResolvedValue([]);
  model.grounded.mockResolvedValue({ text: '', links: [] });
  net.fetch.mockImplementation(async (u: string) => {
    const body = `<html><head><title>Fares at ${new URL(u).hostname.split('.')[0]}</title></head><body><article><p>${'Local services are reviewed each year by the committee. '.repeat(8)}</p><p>${LINE} Seen at ${new URL(u).hostname}.</p></article></body></html>`;
    return { status: 200, ok: true, headers: new Headers({ 'content-type': 'text/html' }), body: new TextEncoder().encode(body).buffer, finalUrl: u, truncated: false };
  });
});

async function run(topic = tag, over: Partial<typeof s.researchSessions.$inferInsert> = {}) {
  const [row] = await db.insert(s.researchSessions).values({ topic, engine: 'steps', status: 'complete', ...over }).returning();
  runs.push(row.id);
  return row;
}
async function finding(sessionId: string, name: string, content: string) {
  const src = await addSource({ sessionId, candidate: { url: url(name), title: name }, addedBy: 'search' });
  const [f] = await db.insert(s.facts).values({ sessionId, sourceId: src.sourceId, content, standing: 'single' }).returning();
  await db.insert(s.factEvidence).values({ sessionId, factId: f.id, sourceId: src.sourceId, quote: LINE });
  return { fact: f, source: src };
}
/** Run the queued step for an artefact or check as the queue would. */
async function step(key: string) {
  const [row] = await db.update(s.researchSteps).set({ attempts: 1 }).where(eq(s.researchSteps.key, key)).returning();
  return row;
}

afterAll(async () => {
  const steps = await db.select().from(s.researchSteps).where(inArray(s.researchSteps.kind, ['make', 'check-claim']));
  const checks = await db.select({ id: s.researchChecks.id }).from(s.researchChecks).where(like(s.researchChecks.claim, `%${tag}%`));
  const made = runs.length ? await db.select({ id: s.researchArtefacts.id }).from(s.researchArtefacts).where(inArray(s.researchArtefacts.sessionId, runs)) : [];
  const ours = [...checks, ...made].map((r) => r.id);
  for (const st of steps) if (ours.some((id) => st.key.includes(id))) await db.delete(s.researchSteps).where(eq(s.researchSteps.id, st.id));
  await db.delete(s.researchChecks).where(like(s.researchChecks.claim, `%${tag}%`));
  for (const id of runs) {
    await db.delete(s.factEvidence).where(eq(s.factEvidence.sessionId, id));
    await db.delete(s.facts).where(eq(s.facts.sessionId, id));
    await db.delete(s.entities).where(eq(s.entities.sessionId, id));
    await db.delete(s.sources).where(eq(s.sources.sessionId, id));
    await db.delete(s.researchSessions).where(eq(s.researchSessions.id, id));
  }
  await db.delete(s.researchDocuments).where(like(s.researchDocuments.key, `%${tag}%`));
});

describe('checking a claim', () => {
  const claim = `The bus fare rose by twelve per cent ${tag}`;
  const agrees = () => model.json.mockResolvedValue({ stance: 'supports', quote: LINE });

  it('opens pages, keeps only confirmed quotes, and counts publishers', async () => {
    model.grounded.mockResolvedValue({ text: '', links: [{ url: url('alpha'), title: 'a' }, { url: url('beta'), title: 'b' }] });
    agrees();
    const { check, complete } = await runCheckNow(claim, {});
    expect(complete).toBe(true);
    // Two hosts under one registrable domain are one publisher: not enough.
    expect(check).toMatchObject({ status: 'done', verdict: 'not-found' });
    expect((check.evidence as unknown[]).length).toBe(2);
    expect(search.adapters.web).toBeUndefined();
  });

  it('repeats a recent answer without looking again', async () => {
    const again = await startCheck({ claim: `  ${claim.toUpperCase()} `, principalId: 'owner', askedFrom: 'page' });
    expect(again.status).toBe('done');
    expect(model.grounded).not.toHaveBeenCalled();
  });

  it('supports with two publishers, drops an invented quote, and buys a search only when allowed', async () => {
    const other = `Fares went up by twelve per cent ${tag}`;
    search.adapters.web = vi.fn().mockResolvedValue([{ url: `https://one-${tag}.example/a`, title: 'x' }, { url: `https://two-${tag}.example/b`, title: 'y' }]);
    search.adapters.wikipedia = vi.fn().mockResolvedValue([{ url: `https://three-${tag}.example/c`, title: 'z' }]);
    model.json.mockImplementation(async ({ user }: { user: string }) => (user.includes('three-') ? { stance: 'contradicts', quote: 'words nobody wrote anywhere' } : { stance: 'neither' }));
    const queued = await startCheck({ claim: other, principalId: 'owner', askedFrom: 'page' });
    await checkClaim({ step: await step(`check:${queued.id}`), signal: signal() });
    const [nothing] = await db.select().from(s.researchChecks).where(eq(s.researchChecks.id, queued.id));
    expect(nothing).toMatchObject({ status: 'done', verdict: 'not-found', evidence: [] });
    expect(search.adapters.web).not.toHaveBeenCalled();

    model.json.mockImplementation(async ({ user }: { user: string }) => {
      const host = /\(((?:one|two)-[\w-]+\.example)\)/.exec(user)?.[1];
      return host ? { stance: 'supports', quote: `Seen at ${host}` } : { stance: 'neither' };
    });
    const paid = await runCheckNow(other, { allowPaid: true });
    expect(search.adapters.web).toHaveBeenCalledTimes(1);
    expect(paid.check.verdict).toBe('supported');
  });

  it('returns what it has when time runs out and queues the rest', async () => {
    model.grounded.mockImplementation(() => new Promise(() => {}));
    const slow = `Something slow to find out ${tag}`;
    const { check, complete } = await runCheckNow(slow, { budgetMs: 200 });
    expect(complete).toBe(false);
    expect(check.summary).toContain('Time ran out');
    // Not the verdict yet, for whoever reads it by its id or asks the same thing again.
    expect(check.status).toBe('working');
    expect(await runCheckNow(slow, { budgetMs: 200 })).toMatchObject({ check: { id: check.id, status: 'working' }, complete: false });
    const rest = await step(`check:${check.id}:rest`);
    expect(rest).toBeTruthy();
    model.grounded.mockResolvedValue({ text: '', links: [] });
    await checkClaim({ step: rest, signal: signal() });
    expect(await runCheckNow(slow, { budgetMs: 200 })).toMatchObject({ check: { id: check.id, status: 'done' }, complete: true });
  });
});

describe('connections', () => {
  it('ties runs by shared pages, rare names and parentage, and remembers what was put aside', async () => {
    const a = await run(`${tag} first`);
    const b = await run(`${tag} second`, { parentSessionId: a.id });
    const c = await run(`${tag} third`);
    const stranger = await run(`${tag} someone else`, { principalId: `u_${tag}` });
    for (const r of [a, c, stranger]) await addSource({ sessionId: r.id, candidate: { url: url('shared'), title: 'Shared page' }, addedBy: 'search' });
    for (const r of [a, c]) await db.insert(s.entities).values({ sessionId: r.id, name: `Zephyr Trust ${tag}`, type: 'organisation' });

    await connectRun({ step: { sessionId: a.id } as never, signal: signal() });
    const links = await runLinks(a.id);
    expect(links.map((l) => l.toRef).sort()).toEqual([b.id, c.id].sort());
    expect(links.find((l) => l.toRef === c.id)).toMatchObject({ how: 'same-page', reason: 'Both read "Shared page".' });
    expect((await relatedRuns(c.id)).map((r) => r.id)).toEqual([a.id]);

    await setDismissed(a.id, links.find((l) => l.toRef === c.id)!.id, true);
    await connectRun({ step: { sessionId: a.id } as never, signal: signal() });
    expect((await relatedRuns(a.id)).map((r) => r.id)).toEqual([b.id]);
    expect(await relatedRuns(c.id)).toEqual([]);

    await expect(addLink(a, { href: 'javascript:alert(1)' })).rejects.toThrow('web address');
    await expect(addLink(a, { href: '//elsewhere.example' })).rejects.toThrow('web address');
    await expect(addLink(a, { toSessionId: stranger.id })).rejects.toThrow('not found');
    expect(await addLink(a, { href: '/blog/x', title: 'A post' })).toMatchObject({ how: 'added', reason: 'You added this.' });
  });
});

describe('making', () => {
  const artefact = async (id: string) => (await make.getArtefact(id))!;
  const build = async (id: string) => make.makeArtefact({ step: await step(`make:${id}`), signal: signal() });

  it('makes a report and a page, marks them out of date, and shares only the page', async () => {
    const r = await run(`${tag} making`);
    const { fact } = await finding(r.id, 'made', 'The bus fare rose by 12 per cent.');
    await finding(r.id, 'kept', 'Fewer people used the bus.');
    const report = await make.startArtefact({ kind: 'report-docx', sessionIds: [r.id] }, 'owner');
    const page = await make.startArtefact({ kind: 'microsite', sessionIds: [r.id], options: { template: 'timeline' } }, 'owner');
    await build(report.id);
    await build(page.id);
    const served = await make.serveArtefact(await artefact(report.id));
    expect(served.headers.get('content-disposition')).toContain('.docx');
    const html = await make.serveArtefact(await artefact(page.id));
    expect(html.headers.get('content-security-policy')).toMatch(/^sandbox;.*connect-src 'none'/);
    expect(await html.text()).toContain('12 per cent');

    const token = await make.shareArtefact(await artefact(page.id));
    expect((await make.findSharedArtefact(token))?.id).toBe(page.id);
    await expect(make.shareArtefact(await artefact(report.id))).rejects.toThrow('Only a finished page');

    expect(await make.markStale({ factIds: [fact.id] }, 'A finding was dismissed.')).toBe(2);
    expect((await artefact(page.id)).staleReason).toBe('A finding was dismissed.');
    // Remaking keeps the link.
    await make.remake(await artefact(page.id));
    await db.update(s.facts).set({ dismissedAt: new Date() }).where(eq(s.facts.id, fact.id));
    const [again] = await db.select().from(s.researchSteps).where(like(s.researchSteps.key, `make:${page.id}:%`));
    await make.makeArtefact({ step: { ...again, attempts: 1 }, signal: signal() });
    expect((await make.findSharedArtefact(token))?.staleAt).toBeNull();
    await make.unshareArtefact(page.id);
    expect(await make.findSharedArtefact(token)).toBeNull();
  });

  it('asks how much Casebook may spend, and says plainly when it has no such route', async () => {
    const r = await run(`${tag} casebook`);
    await finding(r.id, 'case', 'A finding worth sending.');
    await expect(make.startArtefact({ kind: 'casebook', sessionIds: [r.id] }, 'owner')).rejects.toThrow('Confirm how much');
    const a = await make.startArtefact({ kind: 'casebook', sessionIds: [r.id], options: { capUsd: 3 } }, 'owner');
    casebook.post.mockRejectedValue(new ExtractedAppError('casebook/projects/casebook/api/packs returned 404'));
    await expect(build(a.id)).rejects.toThrow('not been updated');
    expect(await artefact(a.id)).toMatchObject({ status: 'failed', error: 'Casebook has not been updated to take this yet.' });

    casebook.post.mockReset().mockResolvedValue({ slug: 'pack-one' });
    casebook.get.mockResolvedValueOnce({ status: 'waiting', claims: 2, spentUsd: 0.5, href: 'https://elsewhere.example/x' });
    const b = await make.startArtefact({ kind: 'casebook', sessionIds: [r.id], options: { capUsd: 3 } }, 'owner');
    await build(b.id);
    expect(casebook.post.mock.calls[0][2]).toMatchObject({ capUsd: 3, library: [{ title: 'case' }] });
    const [poll] = await db.select().from(s.researchSteps).where(like(s.researchSteps.key, `make:${b.id}:poll:%`));
    await make.makeArtefact({ step: { ...poll, attempts: 1 }, signal: signal() });
    expect(await artefact(b.id)).toMatchObject({ status: 'working', error: 'Casebook has a question for you. Open it to answer.', href: '/projects/casebook/packs/pack-one/editor' });
    casebook.get.mockResolvedValue({ status: 'ready', claims: 4, spentUsd: 1.5, href: '/projects/casebook/packs/pack-one' });
    await make.makeArtefact({ step: { ...poll, attempts: 1 }, signal: signal() });
    expect(casebook.post).toHaveBeenCalledTimes(1);
    expect(await artefact(b.id)).toMatchObject({ status: 'ready', costUsd: 1.5, externalRef: 'pack-one', error: null, href: '/projects/casebook/packs/pack-one' });
  });

  it('never asks Casebook twice for one pack, even when no answer came', async () => {
    const r = await run(`${tag} casebook twice`);
    await finding(r.id, 'twice', 'Another finding worth sending.');
    const a = await make.startArtefact({ kind: 'casebook', sessionIds: [r.id], options: { capUsd: 3 } }, 'owner');
    casebook.post.mockReset().mockRejectedValue(new Error('socket hang up'));
    await expect(build(a.id)).rejects.toThrow();
    casebook.post.mockResolvedValue({ slug: 'pack-two' });
    await expect(build(a.id)).rejects.toThrow('not asked twice');
    expect(casebook.post).toHaveBeenCalledTimes(1);
    expect(casebook.post.mock.calls[0][2]).toMatchObject({ requestId: a.id });
    expect(await artefact(a.id)).toMatchObject({ status: 'failed', externalRef: null });
  });

  it('drafts from picked findings, revises and checks', async () => {
    const r = await run(`${tag} studio`);
    const { fact } = await finding(r.id, 'studio', `The fare rose by 12 per cent ${tag}.`);
    expect((await gather({ principalId: 'owner', runIds: [r.id], text: '12 per cent', standing: 'single' })).map((f) => f.id)).toEqual([fact.id]);
    expect(await gather({ principalId: `u_${tag}`, runIds: [r.id] })).toEqual([]);

    model.json.mockResolvedValue({ blocks: [{ text: 'The fare rose by 12 per cent this year.', facts: ['F1'] }] });
    const d = await startDraft({ need: 'A note for the committee', factIds: [fact.id] }, 'owner');
    await build(d.id);
    const done = await artefact(d.id);
    expect((done.content as { markdown: string }).markdown).toContain('this year. [1]');

    model.json.mockResolvedValue({ unsupported: [1, 99] });
    expect((await checkDraft(done)).unsupported).toEqual(['The fare rose by 12 per cent this year.']);

    // A check that finds nothing lifts its own earlier mark, and never one that code put there.
    model.json.mockResolvedValue({ blocks: [{ text: 'The fare rose by 12 per cent this year.', facts: ['F1'] }, { text: 'Everyone in the town was very pleased.', facts: [] }] });
    const e = await startDraft({ need: 'Another note', factIds: [fact.id] }, 'owner');
    await build(e.id);
    model.json.mockResolvedValue({ unsupported: [1] });
    expect((await checkDraft(await artefact(e.id))).unsupported).toHaveLength(2);
    model.json.mockResolvedValue({ unsupported: [] });
    expect((await checkDraft(await artefact(e.id))).unsupported).toEqual(['Everyone in the town was very pleased.']);
    expect((await artefact(e.id)).content).toMatchObject({ unsupported: ['Everyone in the town was very pleased.'] });

    const next = await reviseDraft(done, 'Make it shorter');
    model.json.mockResolvedValue({ blocks: [{ text: 'Fares rose by 12 per cent.', facts: ['F1'] }] });
    await build(next.id);
    expect(model.json.mock.calls.at(-1)![0].user).toContain('Make it shorter');
    expect((await artefact(next.id)).id).not.toBe(d.id);
  });

  it('leaves a deleted one alone', async () => {
    const out = await make.makeArtefact({ step: { payload: { artefactId: 'gone' } } as never, signal: signal() });
    expect(out.skipped).toBe(true);
  });
});
