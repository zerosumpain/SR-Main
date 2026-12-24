/**
 * How the registry's rows are laid out on the Keys page. PURE.
 *
 * The registry holds two kinds of row that read as duplicates when listed flat:
 * a `ref` row that only points at a key the site already has (shown with that
 * key instead), and the `<name>-oauth` row holding the sign-in that `<name>`
 * mints its access tokens from (shown under `<name>`).
 */
export interface FiledRow {
  handle: string;
  source: string;
  refKey?: string;
}

export interface KeyEntry<T> {
  main: T;
  /** The stored sign-in behind `main`, when it has one. */
  signIn: T | null;
}

/** The registry's names for the keys the site itself runs on, each with a section of its own. */
export const SITE_KEYS = ['openrouter', 'elevenlabs', 'tavily', 'brave'] as const;

export function fileKeys<T extends FiledRow>(
  rows: readonly T[],
  siteKeys: readonly string[] = SITE_KEYS,
): { uses: Record<string, T[]>; entries: KeyEntry<T>[] } {
  const uses: Record<string, T[]> = {};
  const rest: T[] = [];
  for (const row of rows) {
    if (row.source === 'ref' && row.refKey && siteKeys.includes(row.refKey)) (uses[row.refKey] ??= []).push(row);
    else rest.push(row);
  }
  // By refKey, not by handle: a ref row may be registered under any name.
  const signInOf = (row: T) =>
    row.source === 'ref' && row.refKey ? (rest.find((r) => r.source === 'vault' && r.handle === `${row.refKey}-oauth`) ?? null) : null;
  const taken = new Set<string>();
  const paired = rest.map((main) => {
    const signIn = signInOf(main);
    if (!signIn || taken.has(signIn.handle)) return { main, signIn: null };
    taken.add(signIn.handle);
    return { main, signIn };
  });
  return { uses, entries: paired.filter((e) => !taken.has(e.main.handle)) };
}
