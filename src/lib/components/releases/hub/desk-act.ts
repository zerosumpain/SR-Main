/** One thing done from the desk, and where it is sent. */
export type DeskAct =
  | { action: 'merge' | 'close' | 'revert'; repo: string; number: number; sha?: string }
  | { action: 'answer'; slug: string; good: boolean; why: string }
  | { action: 'drop' | 'start'; slug: string }
  | { action: 'ask'; text: string }
  | { action: 'suggestion'; id: string; answer: 'yes' | 'no' | 'later'; why: string }
  | { action: 'note'; slug: string; text: string };

function address(what: DeskAct): [string, unknown] {
  if (what.action === 'answer') return ['/api/pull-requests/answer', { slug: what.slug, good: what.good, why: what.why }];
  if (what.action === 'drop' || what.action === 'start') return ['/api/pull-requests/answer', { slug: what.slug, [what.action]: true }];
  if (what.action === 'ask') return ['/api/pull-requests/ask', { text: what.text }];
  if (what.action === 'suggestion') return ['/api/pull-requests/idea', { id: what.id, answer: what.answer, why: what.why }];
  if (what.action === 'note') return ['/api/pull-requests/idea', { id: `item:${what.slug}`, note: what.text }];
  return ['/api/pull-requests', what];
}

export async function sendAct(what: DeskAct, fetcher: typeof fetch = fetch): Promise<{ ok: boolean; text: string; url?: string }> {
  const [to, body] = address(what);
  try {
    const res = await fetcher(to, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const out = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string; url?: string };
    if (!res.ok || !out.ok) return { ok: false, text: out.error || out.message || `The site answered ${res.status}.` };
    return { ok: true, text: out.message ?? 'Done.', url: out.url };
  } catch (err) {
    return { ok: false, text: err instanceof Error ? err.message : 'It could not be sent.' };
  }
}
