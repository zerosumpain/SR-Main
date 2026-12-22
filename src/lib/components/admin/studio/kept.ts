/**
 * Drafts written down on this computer, so a closed tab or a crash loses
 * nothing. Each visit to the studio writes under a key of its own: two tabs
 * never write over each other, and a draft offered back stays where it is
 * until it is answered, whatever is made in the meantime.
 */
import { normaliseStudio, type StudioSettings } from '$lib/design/model';

const PREFIX = 'sr-design-studio-draft';
/** Offers nobody ever answers do not pile up for good. */
const MOST = 8;

export interface Kept {
  draft: StudioSettings;
  /** When the published settings it was made over were published. */
  base: string | null;
  at: string;
}
export interface Offer extends Kept {
  key: string;
}
export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/** The browser's storage, or nothing where it is refused. */
export function storeOf(): Store | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}
export const newKey = () => `${PREFIX}:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Drafts from other visits, newest first. What cannot be read, or is on the site already (`done`), is cleared away. */
export function offers(store: Store | null, done: (draft: StudioSettings) => boolean): Offer[] {
  if (!store) return [];
  const out: Offer[] = [];
  try {
    // The bare name is where the one draft used to be kept.
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i)).filter((k): k is string => !!k && (k === PREFIX || k.startsWith(`${PREFIX}:`)));
    for (const key of keys) {
      const got = parse(store.getItem(key));
      if (got && !done(got.draft)) out.push({ ...got, key });
      else store.removeItem(key);
    }
    out.sort((a, b) => (a.at < b.at ? 1 : -1));
    for (const o of out.splice(MOST)) store.removeItem(o.key);
  } catch {
    /* storage refused part way: offer what was read */
  }
  return out;
}
function parse(raw: string | null): Kept | null {
  try {
    const k = raw ? (JSON.parse(raw) as Partial<Kept> | null) : null;
    return k?.draft ? { draft: normaliseStudio(k.draft), base: k.base ?? null, at: String(k.at ?? '') } : null;
  } catch {
    return null;
  }
}

/** Write a draft down. False when the browser would not: full, or refused. */
export function write(store: Store | null, key: string, kept: Kept): boolean {
  try {
    store?.setItem(key, JSON.stringify(kept));
    return !!store;
  } catch {
    return false;
  }
}
export function forget(store: Store | null, key: string): void {
  try {
    store?.removeItem(key);
  } catch {
    /* storage refused: nothing was kept */
  }
}
