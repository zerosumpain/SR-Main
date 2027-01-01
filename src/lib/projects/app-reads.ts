// The project applications jkai can read, and where to start in each. PURE.
//
// One row per app. The address, the audience and the paths come from the estate
// registry; this says only what the app is and what is worth asking for. Most
// draw their pages on the server, so a page's text is its answer. `data` names
// the JSON of an app that draws itself in the browser.
//
// A new app: add its audience to $lib/server/app-read-pass and a row here.
// `surface-guard.test.ts` fails until an app has this, or a reason not to.

import registry from '$lib/estate/registry/apps.generated.json';

export interface AppRead {
  key: string;
  what: string;
  /** Addresses worth knowing beyond the front page, under the app's own path. */
  start?: Array<{ path: string; what: string }>;
}

export const APP_READS: readonly AppRead[] = [
  { key: 'casebook', what: 'Casebook: research-backed evidence packs, their claims, chapters, decks and costs', start: [
    { path: '', what: 'every pack, with its address' },
    { path: '/usage', what: 'what the model work has cost' },
  ] },
  { key: 'linework', what: 'Linework: the drawing studio, its library of moving drawings, what is being drawn and what it has cost', start: [
    { path: '/library', what: 'the drawings, with their addresses' },
    { path: '/runs', what: 'what is being drawn, and what was' },
    { path: '/costs', what: 'what the drawing has used' },
  ] },
  { key: 'wildmind', what: 'Wildmind: the survival valley and the minds living in it', start: [
    { path: '/api/metrics/now', what: 'who is alive now, the day and how they are doing' },
    { path: '/api/story', what: "the main character's story so far (?id= for another)" },
    { path: '/api/grid/diary', what: 'the diaries and chapter recaps' },
    { path: '/api/inventions', what: 'everything invented in this world' },
    { path: '/api/lineage', what: 'the lives lived and the family line' },
  ] },
  { key: 'flipper', what: 'The Flipper Zero workbench: firmware, apps, news and the watch list', start: [{ path: '/firmware', what: 'firmware releases' }, { path: '/mine', what: "his own Flipper, as last seen" }, { path: '/news', what: 'news' }] },
  { key: 'airspace', what: 'Airspace: flights over Darlington, delivery drones included', start: [{ path: '/aircraft', what: 'the aircraft seen' }] },
  { key: 'national-curriculum', what: 'The National Curriculum Explorer: the draft curriculum for England, statement by statement', start: [{ path: '/findings', what: 'findings' }, { path: '/change', what: 'what changed' }, { path: '/briefing', what: 'the briefing' }] },
  { key: 'policy-engine', what: 'The Policy Engine: DfE policy, evidence, outcomes and forecasts', start: [{ path: '/monitor', what: 'what is being tracked' }, { path: '/evidence', what: 'the evidence' }] },
  { key: 'dfe-data-strategy', what: 'The DfE data strategy workbench: commitments, legislation, frameworks and evidence', start: [{ path: '/commitments', what: 'commitments' }] },
  { key: 'data-standard-designer', what: 'The Data Standard Designer: schema, legal basis, interoperability and publishing', start: [{ path: '/brief', what: 'the brief' }, { path: '/schema', what: 'the schema' }] },
  { key: 'local-plan-navigator', what: 'The Local Plan Navigator: planning policy and the checks made against it' },
  { key: 'data-spine', what: 'The Data Spine field study: the case, identity and flows', start: [{ path: '/case', what: 'the case' }, { path: '/identity', what: 'identity' }, { path: '/flow', what: 'flows' }] },
  { key: 'supply-chain-monitor', what: 'The Supply Chain Monitor: supplier risk scored from public data', start: [{ path: '/portfolio', what: 'the portfolio and its scores' }, { path: '/system/markets', what: 'markets' }, { path: '/system/updates', what: 'product news' }, { path: '/runs', what: 'when it last ran' }] },
];

/** Registry apps with no row above, and why. A one-line decision each, checked by the surface guard. */
export const APPS_NOT_READ: Readonly<Record<string, string>> = {
  main: 'The site itself: its own tools read it.',
  drive: 'Has tools of its own (file_list, file_read, file_search and the rest).',
  health: 'Has tools of its own (health_hub, health_series and the rest).',
  'jkai-core': 'jkai itself: this conversation, and tools of its own for what it knows.',
  workflows: 'Has tools of its own (workflow_list, workflow_get_run and the rest).',
  spend: 'Has tools of its own (spend_ledger, spend_correct, money_plan and money_mark), which add the figures up properly.',
  'scribe-bridge': 'Its pages can hold handwritten work notes, which must not be sent to a model.',
  mentor: 'Private to him, behind a passphrase nothing here has. What is said there stays there.',
  'jkai-3d': 'A talking head drawn in the browser: there is nothing on its pages to read.',
  spine: 'It holds a part only he sees, so for him it draws itself in his browser and its pages come back empty here.',
  hex: 'Switched off: nothing answers at its address.',
};

export interface AppAddress {
  key: string;
  audience: string;
  /** The app's page path, '/projects/casebook'. */
  base: string;
  /** Every path it owns. */
  paths: string[];
  host: string;
  port: number;
}

interface RegistryApp { key: string; audience: string | null; ports: Record<string, number>; paths: string[]; origin?: string }
const APPS = registry.apps as unknown as RegistryApp[];
export const REGISTRY_KEYS: readonly string[] = APPS.map((a) => a.key);

export function appAddress(key: string): AppAddress | null {
  const app = APPS.find((a) => a.key === key);
  if (!app?.audience || !APP_READS.some((r) => r.key === key)) return null;
  const origin = app.origin ? new URL(app.origin) : null;
  const port = origin ? Number(origin.port) : app.ports.gateway;
  if (!port) return null;
  return { key, audience: app.audience, base: app.paths[0], paths: app.paths, host: origin?.hostname ?? '127.0.0.1', port };
}

/**
 * The path to ask an app for, from what the model wrote: a full site path, or
 * one under the app's own. Null when it is not the app's, or signs in or out.
 */
export function pathWithin(app: Pick<AppAddress, 'base' | 'paths'>, asked: string): string | null {
  const raw = asked.trim().replace(/^https?:\/\/[^/]+/i, '');
  if (/[\\\0]/.test(raw)) return null;
  const owned = (p: string) => app.paths.some((o) => p === o || p.startsWith(`${o}/`));
  const [bare] = raw.split(/[?#]/);
  const full = !raw || raw === '/' ? app.base : owned(bare) ? raw : `${app.base}${raw.startsWith('/') || raw.startsWith('?') ? '' : '/'}${raw}`;
  let url: URL;
  try {
    url = new URL(full, 'http://app.invalid');
    // `..`, encoded or not, has been resolved by now: what is left must still be the app's.
    if (!owned(decodeURIComponent(url.pathname)) || !owned(url.pathname) || /%2e|%2f|%5c/i.test(url.pathname)) return null;
  } catch {
    return null;
  }
  return /\/(?:logout|login|sign-?(?:in|out))(?:\/|$)/i.test(url.pathname) ? null : url.pathname + url.search;
}
