/** One change to the reader's topics or marks. Throws the sentence the server gave. */
export async function post<T>(to: string, body: unknown): Promise<T> {
  const res = await fetch(to, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const got = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(got.error ?? 'That did not save.');
  return got;
}
