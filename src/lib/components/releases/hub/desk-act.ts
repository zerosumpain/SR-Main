/** One thing done from the desk, and where it is sent. */
export type DeskAct =
  | { action: 'merge' | 'close' | 'revert'; repo: string; number: number; sha?: string }
  | { action: 'answer'; slug: string; good: boolean; why: string };

export async function sendAct(what: DeskAct, fetcher: typeof fetch = fetch): Promise<{ ok: boolean; text: string; url?: string }> {
  const [to, body] = what.action === 'answer' ? ['/api/pull-requests/answer', { slug: what.slug, good: what.good, why: what.why }] : ['/api/pull-requests', what];
  try {
    const res = await fetcher(to, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const out = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string; url?: string };
    if (!res.ok || !out.ok) return { ok: false, text: out.error || out.message || `The site answered ${res.status}.` };
    return { ok: true, text: out.message ?? 'Done.', url: out.url };
  } catch (err) {
    return { ok: false, text: err instanceof Error ? err.message : 'It could not be sent.' };
  }
}
