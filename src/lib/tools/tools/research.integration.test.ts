/** The research tools jkai calls, against a real database. The model, the web and embeddings are stubbed. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, inArray, like } from 'drizzle-orm';

const net = vi.hoisted(() => ({ fetch: vi.fn() }));
const model = vi.hoisted(() => ({ json: vi.fn(), grounded: vi.fn() }));
const embed = vi.hoisted(() => ({ vector: Array.from({ length: 1536 }, (_, i) => (i === 7 ? 1 : 0)) }));
vi.mock('$lib/server/safe-fetch', () => ({ CRAWLER_USER_AGENT: 'bot', guardedPublicFetch: net.fetch }));
vi.mock('$lib/server/ssrf-guard', () => ({ assertPublicUrl: async () => {} }));
vi.mock('$lib/research/robots.server', () => ({ robotsVerdict: async () => 'allowed', waitTurn: async () => {}, holdHost: () => {} }));
vi.mock('$lib/research/llm.server', () => ({ askJson: model.json, askText: async () => '', askGrounded: model.grounded }));
vi.mock('$lib/research/sources/registry', () => ({ adapterFor: () => null }));
vi.mock('$lib/deepdive/ai', async (actual) => ({ ...(await actual<object>()), generateEmbedding: async () => embed.vector }));
vi.mock('$lib/llm/keys', async (actual) => ({ ...(await actual<object>()), getEmbeddingModel: () => 'itest-embed' }));

const { db } = await import('$lib/db');
const s = await import('$lib/db/schema');
const { executeTool, getTool } = await import('$lib/tools/registry');
const { declaredTier, callTier } = await import('$lib/tools/declared-tier');
const { getTaskStateProvider } = await import('$lib/heartbeat/state-providers');
const { addSource } = await import('$lib/research/page-store.server');
const { takeTurns } = await import('$lib/research/test-lock');
takeTurns();

const tag = `itest-tools-${process.pid}-${Date.now()}`;
const runs: string[] = [];
const LINE = 'The bus fare in the town rose by twelve per cent last spring.';

/** The owner in his own chat, and the same owner over WhatsApp. */
const own = { emit: () => {}, principal: { principalId: 'owner', via: 'session' as const, attended: true, jobId: 'job-1' } };
const whatsapp = (...names: string[]) => ({ emit: () => {}, principal: { principalId: 'owner', via: 'whatsapp' as const, attended: false, allowedTools: names } });
const call = async (name: string, args: Record<string, unknown>, ctx: Parameters<typeof executeTool>[2] = own) =>
  (await executeTool(name, args, ctx)) as { success: boolean; data?: any; error?: string };

async function run(over: Partial<typeof s.researchSessions.$inferInsert> = {}) {
  const [row] = await db
    .insert(s.researchSessions)
    .values({ topic: `${tag} fares`, engine: 'steps', status: 'complete', completedAt: new Date(), ...over })
    .returning();
  runs.push(row.id);
  return row;
}
async function finding(sessionId: string, address: string, over: Partial<typeof s.facts.$inferInsert> = {}) {
  const src = await addSource({ sessionId, candidate: { url: address, title: 'A page' }, addedBy: 'search' });
  const [f] = await db
    .insert(s.facts)
    .values({ sessionId, sourceId: src.sourceId, content: `${tag} ${LINE}`, standing: 'single', embedding: embed.vector, embeddingModel: 'itest-embed', ...over })
    .returning();
  await db.insert(s.factEvidence).values({ sessionId, factId: f.id, sourceId: src.sourceId, quote: LINE });
  return { fact: f, sourceId: src.sourceId };
}

let open: typeof s.researchSessions.$inferSelect;
let secret: typeof s.researchSessions.$inferSelect;
let branch: typeof s.researchSessions.$inferSelect;

beforeAll(async () => {
  open = await run({ report: { engine: 'steps', executive_summary: 'Fares rose.', answer: 'Fares rose [1].' } });
  const a = await finding(open.id, `https://alpha.${tag}.example/page`);
  const against = await addSource({ sessionId: open.id, candidate: { url: `https://beta.${tag}.example/page`, title: 'B' }, addedBy: 'search' });
  await db.insert(s.factEvidence).values({ sessionId: open.id, factId: a.fact.id, sourceId: against.sourceId, stance: 'contradicts', quote: LINE });
  await finding(open.id, `https://gone.${tag}.example/page`, { dismissedAt: new Date(), content: `${tag} thrown away` });
  secret = await run({ report: { engine: 'steps', executive_summary: 'From his file.' } });
  await finding(secret.id, `drive:${tag}`);
  await finding(secret.id, `https://gamma.${tag}.example/page`);
  branch = await run({ parentSessionId: secret.id });
  await finding(branch.id, `https://delta.${tag}.example/page`);

  net.fetch.mockImplementation(async (u: string) => ({
    status: 200, ok: true, headers: new Headers({ 'content-type': 'text/html' }), finalUrl: u, truncated: false,
    body: new TextEncoder().encode(`<html><head><title>Fares</title></head><body><article><p>${'Local services are reviewed each year. '.repeat(12)}</p><p>${LINE}</p></article></body></html>`).buffer,
  }));
  model.json.mockResolvedValue({ stance: 'contradicts', quote: LINE });
  model.grounded.mockResolvedValue({ text: '', links: [{ url: `https://www.gov.uk/${tag}`, title: 'one' }] });
});

afterAll(async () => {
  const made = await db.select({ id: s.researchArtefacts.id }).from(s.researchArtefacts).where(inArray(s.researchArtefacts.sessionId, runs));
  const steps = await db.select().from(s.researchSteps).where(inArray(s.researchSteps.kind, ['make', 'check-claim']));
  const checks = await db.select({ id: s.researchChecks.id }).from(s.researchChecks).where(like(s.researchChecks.claim, `%${tag}%`));
  const ours = [...made, ...checks].map((r) => r.id);
  for (const st of steps) if (ours.some((id) => st.key.includes(id))) await db.delete(s.researchSteps).where(eq(s.researchSteps.id, st.id));
  await db.delete(s.researchChecks).where(like(s.researchChecks.claim, `%${tag}%`));
  for (const id of [...runs].reverse()) {
    await db.delete(s.researchArtefacts).where(eq(s.researchArtefacts.sessionId, id));
    await db.delete(s.factEvidence).where(eq(s.factEvidence.sessionId, id));
    await db.delete(s.facts).where(eq(s.facts.sessionId, id));
    await db.delete(s.sources).where(eq(s.sources.sessionId, id));
    await db.delete(s.researchSessions).where(eq(s.researchSessions.id, id));
  }
  await db.delete(s.researchDocuments).where(like(s.researchDocuments.key, `%${tag}%`));
});

describe('research_search', () => {
  const ids = async (ctx: Parameters<typeof executeTool>[2]) =>
    new Set((await call('research_search', { query: tag, limit: 30 }, ctx)).data.hits.map((h: { sessionId: string }) => h.sessionId));

  it('says standing, date, status and page, and never a dismissed finding', async () => {
    const out = await call('research_search', { query: tag, sessionId: open.id });
    expect(out.data.hits).toHaveLength(1);
    expect(out.data.hits[0]).toMatchObject({ standing: 'single', sessionStatus: 'complete', href: `/research/${open.id}` });
    expect(out.data.hits[0].date).toMatch(/^\d{4}-\d\d-\d\d$/);
  });

  it('keeps research that rests on his files to his own chat', async () => {
    expect([...(await ids(own))]).toEqual(expect.arrayContaining([open.id, secret.id, branch.id]));
    const outside = await ids(whatsapp('research_search'));
    expect(outside.has(open.id)).toBe(true);
    expect(outside.has(secret.id)).toBe(false);
    expect(outside.has(branch.id)).toBe(false);
  });

  it('keeps it out of the search over everything too', async () => {
    const hits = async (ctx: Parameters<typeof executeTool>[2]) => (await call('knowledge_search', { query: tag, sources: ['research'], limitPerSource: 20 }, ctx)).data.hits;
    const outside = await hits(whatsapp('knowledge_search'));
    const seen = new Set(outside.map((h: { ref: { sessionId: string } }) => h.ref.sessionId));
    expect([seen.has(open.id), seen.has(secret.id), seen.has(branch.id)]).toEqual([true, false, false]);
    expect(outside.find((h: { ref: { sessionId: string } }) => h.ref.sessionId === open.id).ref).toMatchObject({ standing: 'single', url: `/research/${open.id}` });
    expect((await hits(own)).some((h: { ref: { sessionId: string } }) => h.ref.sessionId === secret.id)).toBe(true);
  });
});

describe('reading a run', () => {
  it('names a page that says otherwise as against, not as a source of the finding', async () => {
    const { data } = await call('research_read', { id: open.id });
    expect(data.findings).toEqual([{ text: expect.stringContaining(LINE), standing: 'single', sources: [1], against: [2] }]);
    expect(data).toMatchObject({ status: 'complete', engine: 'steps', href: `/research/${open.id}`, completedAt: expect.any(String) });
    expect(data.note).toBeUndefined();
  });

  it('refuses a private run outside his own chat, on every tool that shows content', async () => {
    for (const name of ['research_read', 'research_get_report', 'research_inspect']) {
      const out = await call(name, { id: secret.id }, whatsapp(name));
      expect(out, name).toMatchObject({ success: false, error: expect.stringContaining('his own chat') });
      expect((await call(name, { id: secret.id })).success, name).toBe(true);
    }
  });

  it('says what an old run is, and calls an old working phase working', async () => {
    const old = await run({ engine: 'classic', status: 'phase2', completedAt: null, heartbeatAt: new Date() });
    const status = await call('research_status', { id: old.id });
    expect(status.data).toMatchObject({ status: 'working', engine: 'classic', where: expect.stringContaining('Working') });
    expect((await call('research_read', { id: old.id })).data.note).toContain('An older run');
    const listed = await call('research_list', {});
    expect(listed.data.find((r: { id: string }) => r.id === old.id)).toMatchObject({ status: 'working', href: `/research/${old.id}` });
  });
});

describe('research_check', () => {
  it('gives the verdict in words with the passage, its page and date, and can be read again', async () => {
    const out = await call('research_check', { claim: `The bus fare did not rise at all ${tag}`, seconds: 30 }, whatsapp('research_check'));
    expect(out.data).toMatchObject({ complete: true, verdict: 'contradicted', inWords: 'The sources say otherwise.', status: 'done' });
    expect(out.data.passages[0]).toMatchObject({ quote: LINE.slice(0, -1), url: expect.stringContaining(tag), read: expect.stringMatching(/^\d{4}/) });
    expect((await call('research_check', { id: out.data.id })).data).toMatchObject({ id: out.data.id, verdict: 'contradicted' });
  });

  it('lets nothing unattended ask for a paid search', async () => {
    const out = await call('research_check', { claim: `Another claim entirely ${tag}`, paidSearch: true }, whatsapp('research_check'));
    expect(out).toMatchObject({ success: false, error: expect.stringContaining('confirm') });
    expect(callTier(getTool('research_check')!, { paidSearch: true }).confirm).toBe('always');
    expect(declaredTier(getTool('research_check')!)).toEqual({ effect: 'mutate', confirm: 'never', lane: 'standard' });
  });
});

describe('making', () => {
  it('always confirms, so only his own chat can start one', async () => {
    expect(declaredTier(getTool('research_make')!)).toEqual({ effect: 'mutate', confirm: 'always', lane: 'standard' });
    expect((await call('research_make', { kind: 'report-md', runIds: [open.id] }, whatsapp('research_make'))).success).toBe(false);
  });

  it('will not start a Casebook pack without his cap', async () => {
    expect(await call('research_make', { kind: 'casebook', runIds: [open.id] })).toMatchObject({ success: false, error: expect.stringContaining('how much') });
  });

  it('starts one and lists its state without the content', async () => {
    const out = await call('research_make', { kind: 'report-md', runIds: [open.id] });
    expect(out.data).toMatchObject({ kind: 'report-md', status: 'queued', runId: open.id });
    const hidden = await call('research_make', { kind: 'report-md', runIds: [secret.id] });
    const mine = (await call('research_made', { runId: open.id })).data.made;
    expect(mine[0]).toMatchObject({ id: out.data.id, status: 'queued' });
    expect(mine[0]).not.toHaveProperty('preview');
    expect(mine[0]).not.toHaveProperty('content');
    expect((await call('research_made', { id: hidden.data.id }, whatsapp('research_made'))).success).toBe(false);
  });
});

describe('following a run', () => {
  const state = (id: string) => getTaskStateProvider('research')!(id);

  it('watches a working run, and stops at a rest as at an end', async () => {
    const working = await run({ status: 'working', completedAt: null });
    expect(await state(working.id)).toMatchObject({ terminal: false, summary: expect.stringContaining(`working. /research/${working.id}`) });
    const resting = await run({ status: 'resting', mode: 'standing', nextRoundAt: new Date(Date.now() + 3 * 86_400_000), completedAt: null });
    expect(await state(resting.id)).toMatchObject({ terminal: true, summary: expect.stringContaining('will look again on') });
    expect(await state(open.id)).toMatchObject({ terminal: true, summary: expect.stringContaining('finished') });
  });
});
