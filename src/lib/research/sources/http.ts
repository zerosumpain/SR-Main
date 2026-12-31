/**
 * The one way a source adapter reaches the network: the guarded fetch, a
 * timeout, a size cap, and a gap between requests to the same host that every
 * adapter shares. A failure is a plain sentence, because the owner reads it.
 */
import { guardedPublicFetch } from '$lib/server/safe-fetch';

const USER_AGENT = 'StrangeRamblingsResearch/1.0 (+https://strangeramblings.com)';
const TIMEOUT_MS = 15_000;
const MAX_BYTES = 3 * 1024 * 1024;

/** When each host may next be asked. Pacing only: losing it in a restart costs nothing. */
const nextSlot = new Map<string, number>();

/** Test seam. */
export function resetSourcePacing(): void {
  nextSlot.clear();
}

/** Ask nothing of this host for a while, as when it says to back off. */
export function holdHost(url: string, ms: number): void {
  const host = new URL(url).host;
  nextSlot.set(host, Math.max(nextSlot.get(host) ?? 0, Date.now() + ms));
}

/** `work`, given up on as soon as `signal` aborts. */
function abortable<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

/** Takes the next free slot for the host, then waits for it. */
async function waitForHost(url: string, gapMs: number, signal?: AbortSignal): Promise<void> {
  const host = new URL(url).host;
  const now = Date.now();
  const at = Math.max(now, nextSlot.get(host) ?? 0);
  nextSlot.set(host, at + gapMs);
  if (at <= now) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await abortable(new Promise<void>((r) => (timer = setTimeout(r, at - now))), signal);
  } finally {
    clearTimeout(timer);
  }
}

export interface SourceRequest {
  /** The source's name, for the sentence when it fails. */
  label: string;
  minGapMs: number;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
  /** Refuse a redirect elsewhere: set whenever a header carries a token. */
  onlyHost?: string;
}

export async function fetchText(url: string, o: SourceRequest): Promise<string> {
  o.signal?.throwIfAborted();
  await waitForHost(url, o.minGapMs, o.signal);
  let res: Awaited<ReturnType<typeof guardedPublicFetch>>;
  try {
    res = await abortable(
      guardedPublicFetch(url, {
        headers: { 'user-agent': USER_AGENT, ...o.headers },
        timeoutMs: o.timeoutMs ?? TIMEOUT_MS,
        maxBytes: o.maxBytes ?? MAX_BYTES,
        ...(o.onlyHost ? { allowUrl: (u: URL) => u.hostname === o.onlyHost } : {}),
      }),
      o.signal,
    );
  } catch (err) {
    if (o.signal?.aborted) throw err;
    throw new Error(`${o.label} could not be reached.`);
  }
  if (res.status === 429) {
    holdHost(url, 60_000);
    throw new Error(`${o.label} says we are asking too often. Try again later.`);
  }
  if (!res.ok) throw new Error(`${o.label} did not answer (HTTP ${res.status}).`);
  if (res.truncated) throw new Error(`${o.label} sent more than we will read.`);
  return new TextDecoder().decode(res.body);
}

export const unreadable = (label: string) => new Error(`${label} sent something that could not be read.`);

export async function fetchJson<T>(url: string, o: SourceRequest): Promise<T> {
  const text = await fetchText(url, { ...o, headers: { accept: 'application/json', ...o.headers } });
  try {
    return JSON.parse(text) as T;
  } catch {
    throw unreadable(o.label);
  }
}
