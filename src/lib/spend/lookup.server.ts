// Looking payees up on the web, and keeping what was found.
//
// The search is the deals search's route (deals.server.ts): Codex's grounded
// route when chat runs on Codex, otherwise the research-fast model, tagged
// `research-fast` in the cost ledger. Bounded the same way: the owner presses
// for it, at most MAX_LOOKUPS payees a press, three at a time.
//
// What was found is kept in app_settings under one key, so a payee is searched
// once, not on every visit: its name as the bank gives it, and what the search
// said. Nothing else from the bank is stored. The owner's own category sits in
// the same record and survives a fresh search.

import { withActivity } from '$lib/context/activity';
import { guardedPublicFetch } from '$lib/server/safe-fetch';
import { pageNamesProvider } from './deals';
import { CLASSIFY_SYSTEM, LOOKUP_STALE_MS, LOOKUP_SYSTEM, classifyPrompt, lookupPrompt, pruneStore, readClassified, readLookup, type LookupCategory, type PayeeLookup, type SortedPayee } from './lookup';

export const LOOKUP_SETTING = 'spend.payee_lookups';
const CONCURRENCY = 3;

async function loadStore(): Promise<Record<string, PayeeLookup>> {
  const { getSetting } = await import('$lib/server/models/settings');
  const v = await getSetting<Record<string, PayeeLookup>>(LOOKUP_SETTING);
  return v && typeof v === 'object' ? v : {};
}

async function saveStore(store: Record<string, PayeeLookup>): Promise<void> {
  const { setSetting } = await import('$lib/server/models/settings');
  await setSetting(LOOKUP_SETTING, pruneStore(store));
}

export async function readLookups(): Promise<Record<string, PayeeLookup>> {
  return loadStore();
}

/** Open a page and keep it only if it names the payee (or the business the search says it is). */
async function pageNames(url: string, names: string[]): Promise<boolean> {
  try {
    const res = await guardedPublicFetch(url, {
      timeoutMs: 8_000,
      maxBytes: 1_500_000,
      headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0 (compatible; payee-check/1.0)' },
      readBody: (status, h) => status === 200 && /html/i.test(h.get('content-type') ?? ''),
    });
    if (!res.ok || !res.body.byteLength) return false;
    const html = new TextDecoder().decode(res.body);
    return names.some((n) => pageNamesProvider(html, n));
  } catch {
    return false;
  }
}

async function searchOne(p: { key: string; name: string }, now: Date): Promise<PayeeLookup> {
  const base = { key: p.key, name: p.name, foundAt: now.toISOString(), dropped: 0 };
  const failed = (error: string): PayeeLookup => ({ ...base, what: '', kind: 'other', category: 'Other', confidence: 'low', website: null, cancelUrl: null, error });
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
    const { text } = await withActivity('research-fast', () =>
      groundedCompletion(LOOKUP_SYSTEM, lookupPrompt(p.name), { mode: groundedRoute('fast', model), model, maxTokens: 700 }),
    );
    const read = readLookup(text);
    if (!read) return failed('The search answered in a form that could not be read.');
    const names = [p.name, read.businessName].filter((n): n is string => !!n);
    const [site, cancel] = await Promise.all([
      read.website ? pageNames(read.website, names) : Promise.resolve(false),
      read.cancelUrl ? pageNames(read.cancelUrl, names) : Promise.resolve(false),
    ]);
    return {
      ...base,
      what: read.what,
      kind: read.kind,
      category: read.category,
      confidence: read.confidence,
      website: site ? read.website : null,
      cancelUrl: cancel ? read.cancelUrl : null,
      dropped: (read.website && !site ? 1 : 0) + (read.cancelUrl && !cancel ? 1 : 0),
      error: null,
    };
  } catch (e) {
    return failed(e instanceof Error ? e.message.slice(0, 300) : String(e));
  }
}

/**
 * Search the payees not already known (or all of them, on `refresh`), keep
 * what was found, and answer with every payee asked about. A failed search is
 * returned but not kept, so the next press tries again.
 */
export async function lookUpPayees(
  payees: Array<{ key: string; name: string }>,
  opts: { refresh?: boolean; now?: Date; search?: typeof searchOne } = {},
): Promise<PayeeLookup[]> {
  const now = opts.now ?? new Date();
  const search = opts.search ?? searchOne;
  const store = await loadStore();
  const todo = payees.filter((p) => {
    const had = store[p.key];
    return opts.refresh || !had || now.getTime() - Date.parse(had.foundAt) > LOOKUP_STALE_MS;
  });
  const found = new Map<string, PayeeLookup>();
  let next = 0;
  async function worker() {
    while (next < todo.length) {
      const p = todo[next++];
      found.set(p.key, await search(p, now));
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));

  let changed = false;
  for (const [key, l] of found) {
    if (l.error) continue;
    store[key] = { ...l, ownerCategory: store[key]?.ownerCategory ?? null };
    changed = true;
  }
  if (changed) await saveStore(store);
  return payees.map((p) => {
    const f = found.get(p.key);
    return f?.error ? f : store[p.key];
  });
}

async function extractionComplete(system: string, prompt: string): Promise<string> {
  const [{ getLLMClient }, { resolveExtractionModel }] = await Promise.all([
    import('$lib/llm/client'),
    import('$lib/server/models/workload-settings'),
  ]);
  const { client, model } = await getLLMClient(await resolveExtractionModel());
  const res = await withActivity('extraction', () =>
    client.chat.completions.create({
      model,
      temperature: 0,
      // A line per name is about 30 tokens; the rest is for a model that thinks first.
      max_tokens: 6000,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
    }),
  );
  const choice = res.choices[0];
  const text = choice?.message?.content ?? '';
  // Out of room is a failure. Read as an answer, it says no name could be sorted.
  if (!text.trim() || choice?.finish_reason === 'length') throw new Error('the model ran out of room before it answered; send fewer names');
  return text;
}

/**
 * Sort many payee names into the fixed categories with one short call to the
 * extraction workload: no web, no tools, and only the names. Nothing is kept
 * here; SR-Spend keeps the answers beside the payments they are about.
 */
export async function classifyPayees(payees: Array<{ key: string; name: string }>, complete = extractionComplete): Promise<SortedPayee[]> {
  return readClassified(await complete(CLASSIFY_SYSTEM, classifyPrompt(payees.map((p) => p.name))), payees);
}

/** The owner's own category for a payee, or null to go back to the search's. */
export async function setOwnerCategory(p: { key: string; name: string; category: LookupCategory | null }): Promise<PayeeLookup> {
  const store = await loadStore();
  const had = store[p.key];
  const record: PayeeLookup = had
    ? { ...had, ownerCategory: p.category }
    : // Not searched yet: a record that holds only the owner's choice.
      { key: p.key, name: p.name, what: '', kind: 'other', category: 'Other', confidence: 'low', website: null, cancelUrl: null, dropped: 0, foundAt: '', ownerCategory: p.category };
  store[p.key] = record;
  if (!had && p.category === null) delete store[p.key];
  await saveStore(store);
  return record;
}

/** Sorting for the sample household, without a model. Never live. */
export function sampleClassify(payees: Array<{ key: string; name: string }>): SortedPayee[] {
  // Two of the invented names say nothing about the business, as real ones do: those are left for the owner.
  return payees.map((p) => ({ key: p.key, category: sampleCategory(p.name), confidence: /^(quillon|larkspur)$/i.test(p.name) ? 'low' : 'medium' }));
}
const sampleCategory = (name: string): LookupCategory =>
  /grocer|freshway/i.test(name) ? 'Groceries' : /coffee|bean there|kitchen|\bbar\b|trattoria/i.test(name) ? 'Eating out' : /rail/i.test(name) ? 'Transport' : /nimbus/i.test(name) ? 'Entertainment' : /softworks/i.test(name) ? 'Subscriptions' : 'Shopping';

/** Invented answers for the local stack's sample household (kept in the local database only). Never live. */
export function sampleLookups(payees: Array<{ key: string; name: string }>, now = new Date()): PayeeLookup[] {
  return payees.map((p) => ({
    key: p.key,
    name: p.name,
    what: `Sample answer: an invented business called ${p.name}, made up for the local stack.`,
    kind: /stream|tunely|mobile|energy/i.test(p.name) ? 'subscription' : 'retailer',
    category: sampleCategory(p.name),
    confidence: 'medium',
    website: 'https://example.com/',
    cancelUrl: /stream|tunely/i.test(p.name) ? 'https://example.com/cancel' : null,
    dropped: 0,
    foundAt: now.toISOString(),
    ownerCategory: null,
    error: null,
  }));
}
