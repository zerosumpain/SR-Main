// Turning what the estate runs into things a feed can be asked about. Pure:
// inventories and lockfiles in, subjects out — the part a test can pin down.
import type { HostInventory, Subject } from './types';
import { versionParts } from './versions';

/**
 * Container images with no version variable of their own, mapped to the feed
 * that knows about them. `from: 'tag'` reads the version off the image tag
 * (`umami:3.5.1@sha256:…` → 3.5.1), falling back to the OCI version label.
 *
 * An image not listed here is still covered for Node and Postgres through its
 * NODE_VERSION / PG_VERSION, and for its npm graph through its repository's
 * lockfile. What it is NOT covered for is its own application advisories, so
 * a new third-party image belongs in this table.
 */
export const IMAGE_FEEDS: { match: RegExp; label: string; feed: Pick<Subject, 'source' | 'name' | 'repo'> }[] = [
  // Umami publishes advisories only on its repository, not to the global
  // database: GHSA-4c59-5rxv-66rp is a 404 at /advisories, so OSV never sees it.
  { match: /(^|\/)umami-software\/umami[:@]/, label: 'umami', feed: { source: 'github-repo', name: 'umami', repo: 'umami-software/umami' } },
  { match: /(^|\/)authelia\/authelia[:@]/, label: 'authelia', feed: { source: 'go', name: 'github.com/authelia/authelia/v4' } },
  { match: /(^|\/)home-assistant\/home-assistant[:@]/, label: 'home-assistant', feed: { source: 'pypi', name: 'homeassistant' } },
];

/** Host binaries, by the name the collector reports them under. */
const TOOL_FEEDS: Record<string, Pick<Subject, 'source' | 'name' | 'repo'>> = {
  caddy: { source: 'go', name: 'github.com/caddyserver/caddy/v2' },
  // Neither publishes to OSV (both queries come back empty for versions with
  // known fixes), so these are "behind the latest release", not advisories.
  cloudflared: { source: 'release', name: 'cloudflared', repo: 'cloudflare/cloudflared' },
  tailscale: { source: 'release', name: 'tailscale', repo: 'tailscale/tailscale' },
};

/** "16.13-1.pgdg12+1" → "16.13"; "v22.23.2" → "22.23.2". */
export function cleanVersion(v: string): string | null {
  const p = versionParts(v);
  return p ? p.join('.') : null;
}

function tagVersion(image: string, tags: string[] | undefined, labels: Record<string, string> | undefined): string | null {
  const candidates = [image, ...(tags ?? [])];
  for (const ref of candidates) {
    // Strip a digest, then take what follows the LAST colon of the name.
    const noDigest = ref.split('@')[0];
    const colon = noDigest.lastIndexOf(':');
    if (colon === -1 || noDigest.slice(colon).includes('/')) continue;
    const tag = noDigest.slice(colon + 1);
    if (/^v?\d+\.\d+/.test(tag)) return cleanVersion(tag);
  }
  const label = labels?.['org.opencontainers.image.version'];
  return label && /^v?\d+\.\d+/.test(label) ? cleanVersion(label) : null;
}

/**
 * Subjects from one host's inventory. Containers sharing an image are folded
 * into one subject naming all of them — nine app containers on the same Node
 * base are one finding about Node 22.23.2, not nine.
 */
export function subjectsFromInventory(host: string, inv: HostInventory): Subject[] {
  const out: Subject[] = [];
  const at = (what: string) => `${host} · ${what}`;

  if (inv.tools.node) {
    const v = cleanVersion(inv.tools.node);
    if (v) out.push({ source: 'node', scope: host, where: at('host node'), name: 'node', version: v });
  }
  // inv.tools.postgres is `psql --version`: the CLIENT. The servers run in
  // containers and are read from their PG_VERSION below. Treating the client
  // as a server filed porkserv's psql 17.12 under twenty server CVEs.
  for (const [tool, feed] of Object.entries(TOOL_FEEDS)) {
    const raw = inv.tools[tool as keyof HostInventory['tools']];
    const v = raw ? cleanVersion(raw) : null;
    if (v) out.push({ ...feed, scope: host, where: at(tool), version: v });
  }

  const security = (inv.apt?.pending ?? []).filter((p) => p.security);
  if (security.length) {
    out.push({
      source: 'apt',
      scope: host,
      where: at(inv.os?.pretty ?? 'apt'),
      name: 'apt security updates',
      version: String(security.length),
      packages: security.map((p) => `${p.name} ${p.from ?? '?'} → ${p.to}`),
    });
  }

  // Group containers by image, then derive one subject per (image, feed).
  const byImage = new Map<string, { names: string[]; c: NonNullable<HostInventory['containers']>[number] }>();
  for (const c of inv.containers ?? []) {
    const k = c.imageId ?? c.image;
    const entry = byImage.get(k);
    if (entry) entry.names.push(c.name);
    else byImage.set(k, { names: [c.name], c });
  }
  // Same feed + version from two images (two app images on one Node base):
  // still one subject, naming every container.
  const fromContainers = new Map<string, { subject: Subject; names: Set<string> }>();
  const push = (s: Subject, names: string[]) => {
    const k = `${s.source}|${s.name}|${s.version}`;
    const entry = fromContainers.get(k);
    if (entry) names.forEach((n) => entry.names.add(n));
    else fromContainers.set(k, { subject: s, names: new Set(names) });
  };
  for (const { names, c } of byImage.values()) {
    const env = c.env ?? {};
    if (env.NODE_VERSION) {
      const v = cleanVersion(env.NODE_VERSION);
      if (v) push({ source: 'node', scope: host, where: '', name: 'node', version: v }, names);
    }
    if (env.PG_VERSION) {
      const v = cleanVersion(env.PG_VERSION);
      if (v) push({ source: 'postgres', scope: host, where: '', name: 'postgres', version: v }, names);
    }
    if (env.CADDY_VERSION) {
      const v = cleanVersion(env.CADDY_VERSION);
      if (v) push({ ...TOOL_FEEDS.caddy, scope: host, where: '', version: v }, names);
    }
    for (const f of IMAGE_FEEDS) {
      if (!f.match.test(c.image) && !(c.tags ?? []).some((t) => f.match.test(t))) continue;
      const v = tagVersion(c.image, c.tags, c.labels);
      if (v) push({ ...f.feed, scope: host, where: '', version: v }, names);
    }
  }
  for (const { subject, names } of fromContainers.values()) {
    out.push({ ...subject, where: at([...names].sort().join(', ')) });
  }
  return out;
}

/**
 * Packages a SvelteKit app declares as devDependencies that are nonetheless
 * compiled INTO the server and client bundles. Without this, every Kit and
 * devalue advisory would be filed under "build tooling" — and those are the
 * ones that reach the live site.
 */
export const BUNDLED_DEV = new Set(['@sveltejs/kit', 'svelte', 'devalue', 'cookie', 'set-cookie-parser', 'esm-env', '@sveltejs/acorn-typescript']);

interface LockPackage {
  version?: string;
  dev?: boolean;
  link?: boolean;
}

/**
 * npm lockfile v2/v3 → one subject per distinct name@version. `dev` only when
 * EVERY copy is dev-only: a package that is dev in one place and runtime in
 * another ships.
 */
export function subjectsFromLockfile(repo: string, lock: { packages?: Record<string, LockPackage> }): Subject[] {
  const found = new Map<string, Subject>();
  for (const [path, pkg] of Object.entries(lock.packages ?? {})) {
    if (!path || pkg.link || !pkg.version) continue;
    const idx = path.lastIndexOf('node_modules/');
    if (idx === -1) continue;
    const name = path.slice(idx + 'node_modules/'.length);
    const dev = pkg.dev === true && !BUNDLED_DEV.has(name);
    const k = `${name}@${pkg.version}`;
    const existing = found.get(k);
    if (existing) {
      existing.dev = existing.dev && dev;
      continue;
    }
    found.set(k, { source: 'npm', scope: repo, where: `${repo} · npm`, name, version: pkg.version, dev });
  }
  return [...found.values()];
}
