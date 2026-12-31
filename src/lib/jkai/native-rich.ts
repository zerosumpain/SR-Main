import { parsePage, type PanelBlock, type PanelPage } from '$lib/jkai/panel/schema';
import { isArtifact, type Artifact } from '$lib/tools/artifact-types';

/**
 * The rich parts of a jkai turn, reduced to what the iPhone app can draw
 * natively: charts, tables and diagrams from the visualise tools, and the
 * sources a turn cited.
 *
 * Reduced on the SERVER, not shipped raw. A chart here is a Vega-Lite spec,
 * and the phone draws with Swift Charts, which has no Vega-Lite reader. So the
 * spec is read once, here, where it is written: a single mark with an x and a
 * y field becomes `{ mark, x, y, color, rows }`, which is most of what
 * `render_chart` is ever asked for. Anything richer — layers, facets,
 * transforms, aggregates — comes back as `simple: false` with its caption, and
 * the phone offers the web rather than drawing something wrong.
 */

export type NativeAxis = { field: string; title: string; type: 'quantitative' | 'temporal' | 'nominal' | 'ordinal' };

export type NativeArtifact =
  | {
      type: 'chart';
      simple: true;
      mark: 'bar' | 'line' | 'area' | 'point';
      x: NativeAxis;
      y: NativeAxis;
      color: { field: string; title: string } | null;
      rows: Array<Record<string, string | number | null>>;
      caption: string | null;
    }
  | { type: 'chart'; simple: false; caption: string | null }
  | {
      type: 'table';
      columns: Array<{ key: string; label: string; align: 'left' | 'right' | 'center' }>;
      rows: Array<Record<string, string | number | boolean | null>>;
      totalRows: number;
      caption: string | null;
    }
  | { type: 'diagram'; code: string; caption: string | null }
  | {
      type: 'map';
      simple: true;
      points: Array<{ lat: number; lon: number; label: string | null }>;
      tracks: Array<Array<{ lat: number; lon: number }>>;
      bounds: { south: number; west: number; north: number; east: number };
      caption: string | null;
    }
  | { type: 'map'; simple: false; caption: string | null };

export type NativeSource = {
  kind: 'file' | 'research';
  title: string;
  passage: string;
  url: string | null;
  domain: string | null;
};

/** A phone table past this many rows is a scroll nobody finishes. */
export const TABLE_ROW_CAP = 100;
/** Swift Charts draws thousands happily; the payload is what this guards. */
export const CHART_ROW_CAP = 500;
export const SOURCE_CAP = 12;
const PASSAGE_CAP = 280;

const MARKS: Record<string, 'bar' | 'line' | 'area' | 'point'> = {
  bar: 'bar',
  line: 'line',
  area: 'area',
  point: 'point',
  circle: 'point',
  square: 'point',
};

const AXIS_TYPES = new Set(['quantitative', 'temporal', 'nominal', 'ordinal']);

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v : null;
}

function axis(raw: unknown): NativeAxis | null {
  if (!raw || typeof raw !== 'object') return null;
  const enc = raw as Record<string, unknown>;
  const field = str(enc.field);
  // An aggregate or a bin means the numbers on screen are not the rows sent.
  if (!field || enc.aggregate || enc.bin || enc.timeUnit) return null;
  const type = typeof enc.type === 'string' && AXIS_TYPES.has(enc.type) ? enc.type : 'nominal';
  return { field, title: str(enc.title) ?? field, type: type as NativeAxis['type'] };
}

function cell(v: unknown): string | number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return null;
}

function chart(artifact: Extract<Artifact, { type: 'chart' }>): NativeArtifact {
  const caption = str(artifact.caption);
  const spec = artifact.spec ?? {};
  const fallback: NativeArtifact = { type: 'chart', simple: false, caption };

  if (spec.layer || spec.facet || spec.repeat || spec.concat || spec.hconcat || spec.vconcat || spec.transform) {
    return fallback;
  }
  const markName = typeof spec.mark === 'string' ? spec.mark : str((spec.mark as { type?: unknown } | undefined)?.type);
  const mark = markName ? MARKS[markName] : undefined;
  const enc = (spec.encoding ?? {}) as Record<string, unknown>;
  const x = axis(enc.x);
  const y = axis(enc.y);
  if (!mark || !x || !y) return fallback;

  const colorEnc = enc.color as Record<string, unknown> | undefined;
  const colorField = str(colorEnc?.field);
  const color = colorField ? { field: colorField, title: str(colorEnc?.title) ?? colorField } : null;

  const values = artifact.data?.length
    ? artifact.data
    : Array.isArray((spec.data as { values?: unknown } | undefined)?.values)
      ? ((spec.data as { values: unknown[] }).values)
      : [];
  // Only the encoded fields travel. A row can carry twenty columns the chart
  // never reads, and the phone has no use for them.
  const fields = [x.field, y.field, ...(color ? [color.field] : [])];
  const rows = values
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && !Array.isArray(r))
    .slice(0, CHART_ROW_CAP)
    .map((r) => Object.fromEntries(fields.map((f) => [f, cell(r[f])])));
  if (rows.length === 0) return fallback;

  return { type: 'chart', simple: true, mark, x, y, color, rows, caption };
}

function table(artifact: Extract<Artifact, { type: 'table' }>): NativeArtifact {
  const columns = (artifact.columns ?? []).map((c) => ({
    key: c.key,
    label: c.label || c.key,
    align: c.align ?? 'left',
  }));
  const rows = (artifact.rows ?? []).slice(0, TABLE_ROW_CAP).map((r) =>
    Object.fromEntries(
      columns.map((c) => {
        const v = r[c.key];
        if (v === null || v === undefined) return [c.key, null];
        if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') return [c.key, v];
        return [c.key, JSON.stringify(v)];
      }),
    ),
  );
  return { type: 'table', columns, rows, totalRows: artifact.rows?.length ?? 0, caption: str(artifact.caption) };
}

/** A phone map past this many markers is a smear; the web draws the rest. */
export const MAP_POINT_CAP = 200;
/** Points across all of one map's tracks. */
export const MAP_TRACK_POINT_CAP = 2000;

const coord = (lat: unknown, lng: unknown): { lat: number; lon: number } | null =>
  typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) &&
  Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { lat, lon: lng }
    : null;

/**
 * A `render_map` artifact, as the phone can draw it with MapKit: markers and
 * lines only. A heatmap (or a map with nothing plottable) is `simple: false`,
 * and the phone offers the web — an app that predates maps reads any unknown
 * kind as that same web card, so this is safe to send to every build.
 */
function map(artifact: Extract<Artifact, { type: 'map' }>): NativeArtifact {
  const caption = str(artifact.caption);
  const layers = Array.isArray(artifact.layers) ? artifact.layers : [];
  if (layers.some((l) => l?.kind === 'heatmap')) return { type: 'map', simple: false, caption };
  const points: Array<{ lat: number; lon: number; label: string | null }> = [];
  const tracks: Array<Array<{ lat: number; lon: number }>> = [];
  let trackPoints = 0;
  for (const layer of layers) {
    if (layer?.kind === 'points') {
      for (const p of layer.points ?? []) {
        const c = coord(p?.lat, p?.lng);
        if (c && points.length < MAP_POINT_CAP) points.push({ ...c, label: str(p.label) });
      }
    } else if (layer?.kind === 'track') {
      const line: Array<{ lat: number; lon: number }> = [];
      for (const p of layer.points ?? []) {
        const c = coord(p?.lat, p?.lng);
        if (c && trackPoints < MAP_TRACK_POINT_CAP) { line.push(c); trackPoints++; }
      }
      if (line.length >= 2) tracks.push(line);
    }
  }
  const all = [...points, ...tracks.flat()];
  if (all.length === 0) return { type: 'map', simple: false, caption };
  const lats = all.map((c) => c.lat);
  const lons = all.map((c) => c.lon);
  const bounds = { south: Math.min(...lats), west: Math.min(...lons), north: Math.max(...lats), east: Math.max(...lons) };
  return { type: 'map', simple: true, points, tracks, bounds, caption };
}

/** Every artifact a turn's tool steps produced, in the order they ran. */
export function nativeArtifacts(toolSteps: unknown): NativeArtifact[] {
  if (!Array.isArray(toolSteps)) return [];
  const out: NativeArtifact[] = [];
  for (const step of toolSteps) {
    const result = (step as { result?: { data?: { artifact?: unknown } } } | null)?.result;
    const artifact = result?.data?.artifact;
    if (!isArtifact(artifact)) continue;
    if (artifact.type === 'chart') out.push(chart(artifact));
    else if (artifact.type === 'table') out.push(table(artifact));
    else if (artifact.type === 'diagram') out.push({ type: 'diagram', code: artifact.code, caption: str(artifact.caption) });
    else if (artifact.type === 'map') out.push(map(artifact));
  }
  return out;
}

function clip(text: unknown): string {
  const flat = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  return flat.length > PASSAGE_CAP ? `${flat.slice(0, PASSAGE_CAP - 1)}…` : flat;
}

function basename(path: string): string {
  return path.split('/').filter(Boolean).pop() ?? path;
}

/** The schema's ceilings (`panel/schema.ts`, byte-shared with Core). */
export const PANEL_SECTION_CAP = 12;
export const PANEL_SECTION_BLOCK_CAP = 24;

/**
 * Trim a stored page to the schema's ceilings BEFORE the strict parse.
 *
 * Core's reducer used to cap only the page (40 blocks), while the schema caps a
 * section at 24 blocks and a page at 12 sections, so a long turn could store a
 * page the parse rejects — and the phone then showed no desk at all. Core's
 * reducer now refuses the overflow; this keeps the pages already stored (and
 * any written by an older Core) drawable, losing only the overflow. Leaves the
 * byte-shared schema untouched, so no hash moves.
 */
export function clampPage(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { sections?: unknown }).sections)) return raw;
  const page = raw as { sections: unknown[] };
  return {
    ...page,
    sections: page.sections.slice(0, PANEL_SECTION_CAP).map((s) =>
      s && typeof s === 'object' && Array.isArray((s as { blocks?: unknown }).blocks)
        ? { ...(s as object), blocks: (s as { blocks: unknown[] }).blocks.slice(0, PANEL_SECTION_BLOCK_CAP) }
        : s,
    ),
  };
}

/**
 * The files and research a turn cited — `fileRefs` and `researchRefs`, the
 * same metadata the web's source chips read.
 *
 * A research ref keeps its URL, so the phone can open the page. A file ref
 * does not get one: the web opens it through `/api/files/...`, which is behind
 * the session gate, and the passage is what the reader wanted anyway.
 */
export function nativeSources(metadata: Record<string, unknown>): NativeSource[] {
  const out: NativeSource[] = [];
  const seen = new Set<string>();
  const push = (source: NativeSource) => {
    const key = `${source.kind}|${source.title}|${source.url ?? ''}`;
    if (seen.has(key) || out.length >= SOURCE_CAP) return;
    seen.add(key);
    out.push(source);
  };

  for (const ref of Array.isArray(metadata.researchRefs) ? metadata.researchRefs : []) {
    const r = (ref ?? {}) as Record<string, unknown>;
    push({
      kind: 'research',
      title: str(r.sourceTitle) ?? str(r.domain) ?? str(r.sessionTopic) ?? 'Research',
      passage: clip(r.passage),
      url: str(r.sourceUrl),
      domain: str(r.domain),
    });
  }
  for (const ref of Array.isArray(metadata.fileRefs) ? metadata.fileRefs : []) {
    const r = (ref ?? {}) as Record<string, unknown>;
    const source = str(r.source);
    push({
      kind: 'file',
      title: source ? basename(source) : 'File',
      passage: clip(r.passage),
      url: null,
      domain: null,
    });
  }
  return out;
}

/**
 * The turn's desk page (SR-Jkai-Core's right-hand panel), for the app's drawer.
 *
 * Read with the schema the desk itself draws with (`$lib/jkai/panel/schema`,
 * shared byte for byte with Core), so a row written by an older or newer Core
 * that no longer validates reaches the phone as nothing rather than as a shape
 * it would mis-draw. Two things are taken out for the phone:
 *
 * - `artifact` blocks — the raw Vega/Mermaid spec. The app already gets those
 *   reduced in `artifacts`; a second, unreduced copy is weight it cannot draw.
 * - action buttons other than `ask` and `link` — the phone has no confirm
 *   flow, and a desk button that posts is not something to tap on a lock screen.
 *
 * A section left empty is dropped; a page left empty is null.
 */
export function nativePanel(metadata: Record<string, unknown>): PanelPage | null {
  const page = parsePage(clampPage(metadata.panel));
  if (!page) return null;
  const keep = (b: PanelBlock): PanelBlock | null => {
    if (b.type === 'artifact') return null;
    if (b.type === 'actions') {
      const items = b.items.filter((a) => a.kind === 'ask' || a.kind === 'link');
      return items.length ? { ...b, items } : null;
    }
    if (b.type === 'group') {
      const blocks = b.blocks.map(keep).filter((x): x is Exclude<PanelBlock, { type: 'group' }> => !!x && x.type !== 'group');
      return blocks.length ? { ...b, blocks } : null;
    }
    return b;
  };
  const sections = page.sections
    .map((s) => ({ ...s, blocks: s.blocks.map(keep).filter((b): b is PanelBlock => b !== null) }))
    .filter((s) => s.blocks.length > 0);
  return sections.length ? { ...page, sections } : null;
}

export interface NativeSteps {
  approach: string | null;
  steps: Array<{ title: string; status: string }>;
}

/** How jkai went about the turn: its approach and the checklist, for the app. */
export function nativeSteps(metadata: Record<string, unknown>): NativeSteps | null {
  const raw = (metadata.steps ?? null) as { approach?: unknown; steps?: unknown } | null;
  const steps = (Array.isArray(raw?.steps) ? raw.steps : []).flatMap((step) => {
    const s = (step ?? {}) as Record<string, unknown>;
    const title = str(s.title);
    return title ? [{ title, status: str(s.status) ?? 'todo' }] : [];
  });
  return steps.length ? { approach: str(raw?.approach), steps } : null;
}

export type NativeFactCheck = {
  found: Array<{
    /** The words of the reply it is about. */
    said: string;
    claim: string | null;
    verdict: string;
    /** The line to show, as the site words it. */
    line: string;
    /** From a web page: shown as text only. */
    quote: string;
    title: string;
    url: string;
    date: string | null;
  }>;
};

const CHECK_LINES: Record<string, string> = {
  contradicted: 'A source says otherwise',
  disputed: 'Sources disagree about this',
  'out-of-date': 'This may be out of date',
};

/**
 * What the check after a reply found (`metadata.factCheck`, written by
 * SR-Jkai-Core's `$lib/jkai/grounding`), read as its thread reads it: an entry
 * missing a part is left out, and nothing found is no line at all.
 */
export function nativeFactCheck(metadata: Record<string, unknown>): NativeFactCheck | null {
  const raw = (metadata.factCheck ?? null) as { v?: unknown; found?: unknown } | null;
  if (raw?.v !== 1 || !Array.isArray(raw.found)) return null;
  const short = (v: unknown, max: number) => {
    const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
    return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
  };
  const found = raw.found.slice(0, 2).flatMap((f) => {
    const r = (f ?? {}) as Record<string, unknown>;
    const url = typeof r.url === 'string' && /^https?:\/\//i.test(r.url) ? r.url : null;
    const said = short(r.said, 300);
    const quote = short(r.quote, 320);
    const verdict = String(r.verdict);
    if (!url || !said || !quote || !Object.hasOwn(CHECK_LINES, verdict)) return [];
    const date = typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : null;
    return [{ said, claim: short(r.claim, 300) || null, verdict, line: CHECK_LINES[verdict], quote, title: short(r.title, 160) || url, url, date }];
  });
  return found.length ? { found } : null;
}

/** What jkai offered to do next, in its own words. A tap sends one back. */
export function nativeNext(metadata: Record<string, unknown>): string[] {
  return (Array.isArray(metadata.next) ? metadata.next : []).flatMap((m) => str(m) ?? []).slice(0, 3);
}
