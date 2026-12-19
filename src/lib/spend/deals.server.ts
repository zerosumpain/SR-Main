// Looking for cheaper deals, one grounded search per supplier.
//
// The same route `research_web_search` takes: the model provider searches the
// live web itself and returns the pages it cited. When chat runs on Codex its
// grounded route costs nothing, so that is preferred; otherwise the
// research-fast role's model answers. Tagged `research-fast`, so the cost
// ledger (/admin/ops/costs) shows it under a role that exists.
//
// Bounded three ways: the owner presses a button for it (nothing scheduled),
// at most MAX_CANDIDATES suppliers a press, and each answer is held for a day,
// so pressing again re-reads nothing that is fresh.

import { withActivity } from '$lib/context/activity';
import { DEALS_SYSTEM, dealPrompt, readDeals, type DealCandidate, type DealResult } from './deals';

const HOLD_MS = 24 * 3600_000;
const CONCURRENCY = 3;
const held = new Map<string, { at: number; value: DealResult }>();

/** Same supplier, kind and price band → same answer for a day. */
const holdKey = (c: DealCandidate) => `${c.kind}|${c.name.toLowerCase()}|${Math.round(c.monthlyMinor / 100)}`;

async function researchOne(c: DealCandidate, now: Date): Promise<DealResult> {
  const base = { key: c.key, kind: c.kind, name: c.name, monthlyMinor: c.monthlyMinor, foundAt: now.toISOString() };
  try {
    const [{ groundedCompletion }, { groundedRoute }, models] = await Promise.all([
      import('$lib/deepdive/ai'),
      import('$lib/deepdive/grounding'),
      import('$lib/server/models/workload-settings'),
    ]);
    const chat = await models.resolveChatTurnModel();
    const model =
      chat.provider === 'codex'
        ? chat.modelId.startsWith('codex/')
          ? chat.modelId
          : `codex/${chat.modelId}`
        : (await models.resolveResearchFastModel()).modelId;
    const { text, citations } = await withActivity('research-fast', () =>
      groundedCompletion(DEALS_SYSTEM, dealPrompt(c, now), { mode: groundedRoute('fast', model), model, maxTokens: 1200 }),
    );
    const read = readDeals(text, citations);
    if (!read) return { ...base, summary: '', deals: [], sources: [], dropped: 0, error: 'The search answered in a form that could not be read.' };
    return { ...base, ...read, error: null };
  } catch (e) {
    return { ...base, summary: '', deals: [], sources: [], dropped: 0, error: e instanceof Error ? e.message.slice(0, 300) : String(e) };
  }
}

export async function researchDeals(candidates: DealCandidate[], now = new Date()): Promise<DealResult[]> {
  const out: DealResult[] = new Array(candidates.length);
  let next = 0;
  async function worker() {
    while (next < candidates.length) {
      const i = next++;
      const c = candidates[i];
      const hit = held.get(holdKey(c));
      if (hit && now.getTime() - hit.at < HOLD_MS) {
        out[i] = { ...hit.value, key: c.key };
        continue;
      }
      const value = await researchOne(c, now);
      // A failure is not held: the next press should try again.
      if (!value.error) held.set(holdKey(c), { at: now.getTime(), value });
      out[i] = value;
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, candidates.length) }, worker));
  return out;
}

/** Invented answers for the local stack's sample household. Never live. */
export function sampleDeals(candidates: DealCandidate[], now = new Date()): DealResult[] {
  return candidates.map((c) => {
    const cheaper = Math.max(100, Math.round(c.monthlyMinor * 0.72));
    return {
      key: c.key,
      kind: c.kind,
      name: c.name,
      monthlyMinor: c.monthlyMinor,
      summary: `Sample answer: an invented provider about a quarter cheaper than ${c.name}.`,
      deals: [
        { provider: 'Example Supplier', plan: 'Sample plan', monthlyMinor: cheaper, contract: '12 months', url: 'https://example.com/sample-deal', note: 'Invented for the local stack.' },
      ],
      sources: [{ url: 'https://example.com/sample-deal', title: 'example.com (sample)' }],
      dropped: 0,
      error: null,
      foundAt: now.toISOString(),
    };
  });
}
