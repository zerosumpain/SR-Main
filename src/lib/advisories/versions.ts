// Version arithmetic for the feeds that do not do it for us.
//
// OSV matches npm/Go/PyPI versions server-side, so this is only for the three
// that hand back a number or a range string and leave the comparison to the
// reader: Node's release index, Postgres's versions list, and GitHub
// repository advisories (`vulnerable_version_range`, free text written by each
// maintainer — "<= 3.5.0", ">= 2.4.6, <= 2.11.7", "< v2.11.5", and once
// "current (≥ 2.3.1, latest)").

/** Numeric parts of a version: "v2.11.9" → [2,11,9]; "16.13-1.pgdg12+1" → [16,13]. */
export function versionParts(v: string): number[] | null {
  const m = /^\s*v?(\d+(?:\.\d+)*)/.exec(v);
  if (!m) return null;
  return m[1].split('.').map(Number);
}

/** -1 / 0 / 1, missing parts read as 0. Null when either side is not a version. */
export function compareVersions(a: string, b: string): number | null {
  const pa = versionParts(a);
  const pb = versionParts(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

const OPS: Record<string, (c: number) => boolean> = {
  '<': (c) => c < 0,
  '<=': (c) => c <= 0,
  '>': (c) => c > 0,
  '>=': (c) => c >= 0,
  '=': (c) => c === 0,
  '==': (c) => c === 0,
};

/**
 * Is `version` inside a GitHub-style range? `true`/`false`, or `null` when the
 * range cannot be read — which the caller reports as a finding to check by
 * hand rather than silently dropping. A dropped advisory is the one failure
 * this whole module exists to prevent.
 */
export function inRange(version: string, range: string | null | undefined): boolean | null {
  if (!range || !range.trim()) return null;
  const parts = range
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .split(/,|\|\|/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  for (const part of parts) {
    const m = /^(<=|>=|==|=|<|>)\s*(v?\d[\w.+-]*)$/.exec(part);
    const bare = /^v?\d[\w.+-]*$/.test(part) ? part : null;
    if (!m && !bare) return null;
    const op = m ? m[1] : '=';
    const bound = m ? m[2] : (bare as string);
    const c = compareVersions(version, bound);
    if (c === null) return null;
    if (!OPS[op](c)) return false;
  }
  return true;
}

/** The smallest version in `candidates` that is above `version`. */
export function nextAbove(version: string, candidates: string[]): string | null {
  let best: string | null = null;
  for (const c of candidates) {
    const above = compareVersions(c, version);
    if (above === null || above <= 0) continue;
    if (best === null || (compareVersions(c, best) ?? 1) < 0) best = c;
  }
  return best;
}
