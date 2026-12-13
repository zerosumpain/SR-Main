/**
 * The stock page layouts — the site's grid system, as data.
 *
 * A page names its parts once, as REGIONS: `head` (its CoverBand or
 * TitleBand), `tools` (filters, search, actions), `summary` (the key-figure
 * deck), `nav` (contents, a list to pick from, filters), `main` (the
 * sections) and `aside` (notes, related, an inspector). A LAYOUT decides
 * where those regions sit. Because every layout speaks the same region
 * names, swapping a page's layout is one line in `page-layouts.ts` and no
 * change to the page.
 *
 * Each layout is a grid of named areas for wide containers. Below its
 * `stackBelow` width it falls back to one column in reading order. A layout
 * asked for a region the page does not have closes that column up (see
 * `resolveAreas`), so any page can wear any layout without breaking.
 *
 * Widths and gaps are tokens (`--layout-rail`, `--layout-aside`,
 * `--layout-gap`, `--tile-min`), so the whole grid system re-proportions
 * from `sr-tokens` / `sr-system.css` without touching a page.
 */

export const REGIONS = ['head', 'tools', 'summary', 'nav', 'main', 'aside'] as const;
export type Region = (typeof REGIONS)[number];

export const LAYOUT_NAMES = [
  'stream',
  'column',
  'companion',
  'index',
  'reader',
  'dashboard',
  'ledger',
  'master-detail',
  'workspace',
  'gallery',
  'magazine',
  'board',
  'timeline',
  'compare',
  'story',
] as const;
export type LayoutName = (typeof LAYOUT_NAMES)[number];

/** How a section's head sits against its body (applied to `.sh` in CSS). */
export const SECTION_STYLES = ['split', 'stacked', 'side'] as const;
export type SectionStyle = (typeof SECTION_STYLES)[number];

export interface LayoutDef {
  /** One line: the information this layout is for. */
  intent: string;
  /** Example pages, for the specimen and for whoever is choosing. */
  suits: string[];
  /** Column tracks, one per entry of each `rows` row. Tokens, not pixels. */
  columns: string[];
  /** The area map: rows of region names, all the same length. */
  rows: Region[][];
  /** Section-head style this layout reads best with. */
  sections: SectionStyle;
  /** Regions that stick in view while `main` scrolls. */
  sticky: Region[];
  /** Container width below which the layout stacks to one column. */
  stackBelow: number;
  /** Page bands keep full-bleed backgrounds (stream) or sit in the grid. */
  bleed: boolean;
  /** Fill the viewport height; each region scrolls on its own. */
  fillHeight?: boolean;
  /** How `main`'s sections flow (see MAIN_FLOWS). */
  flow: MainFlow;
  /**
   * Token overrides this layout carries, e.g. a gallery's small tiles. Set on
   * the layout element, so they cascade to everything inside it.
   */
  tokens?: Record<`--${string}`, string>;
}

/**
 * How the sections inside `main` are arranged:
 *  - column     one under another (the default)
 *  - tiles      side by side, wrapping, two-up or more
 *  - feature    the first section large, the next two beside it, the rest in thirds
 *  - lanes      one column per section, scrolling sideways (a board)
 *  - compare    one equal column per section, in a single row, aligned
 *  - spine      a dated line down the left, each section hung off it
 *  - alternate  head and body swapping sides section by section
 */
export const MAIN_FLOWS = ['column', 'tiles', 'feature', 'lanes', 'compare', 'spine', 'alternate'] as const;
export type MainFlow = (typeof MAIN_FLOWS)[number];

export const LAYOUTS: Record<LayoutName, LayoutDef> = {
  stream: {
    intent: 'One full-width column of sections, top to bottom. The default Report and Workbench.',
    suits: ['/home', '/projects', '/rambler', '/blog'],
    columns: ['minmax(0, 1fr)'],
    rows: [['tools'], ['summary'], ['nav'], ['main'], ['aside']],
    sections: 'split',
    sticky: [],
    stackBelow: 0,
    bleed: true,
    flow: 'column',
  },
  column: {
    intent: 'One centred column of panels and forms, inside the page measure. The admin and tool default.',
    suits: ['/admin/ai/keys', '/admin/connections/scraper', '/capture', '/jkai/settings/data-access'],
    columns: ['minmax(0, 1fr)'],
    rows: [['tools'], ['summary'], ['nav'], ['main'], ['aside']],
    sections: 'stacked',
    sticky: [],
    stackBelow: 0,
    bleed: false,
    flow: 'column',
  },
  companion: {
    intent: 'A main column with a narrower companion beside it: notes, metadata, related, a running summary.',
    suits: ['/news/[source]/[id]', '/research/[id]', '/jkai/develop/[id]'],
    columns: ['minmax(0, 1fr)', 'var(--layout-aside)'],
    rows: [
      ['tools', 'tools'],
      ['summary', 'summary'],
      ['main', 'aside'],
    ],
    sections: 'stacked',
    sticky: ['aside'],
    stackBelow: 960,
    bleed: false,
    flow: 'column',
  },
  index: {
    intent: 'A rail on the left to steer by (contents, filters, sub-pages) and the content beside it.',
    suits: ['/privacy', '/tos', '/design', '/jkai/sources'],
    columns: ['var(--layout-rail)', 'minmax(0, 1fr)'],
    rows: [
      ['nav', 'tools'],
      ['nav', 'summary'],
      ['nav', 'main'],
      ['nav', 'aside'],
    ],
    sections: 'stacked',
    sticky: ['nav'],
    stackBelow: 900,
    bleed: false,
    flow: 'column',
  },
  reader: {
    intent: 'Long reading: contents on the left, the text, notes and references on the right.',
    suits: ['/blog/[slug]', '/news/[source]/[id]', '/privacy'],
    columns: ['var(--layout-rail)', 'minmax(0, 1fr)', 'var(--layout-aside)'],
    rows: [
      ['nav', 'summary', 'aside'],
      ['nav', 'main', 'aside'],
    ],
    sections: 'stacked',
    sticky: ['nav', 'aside'],
    stackBelow: 1100,
    bleed: false,
    flow: 'column',
  },
  dashboard: {
    intent: 'Figures first, then panels that tile two-up or more: many small views read side by side.',
    suits: ['/admin/ops/costs', '/home/devices', '/jkai/develop/doctor', '/admin'],
    columns: ['minmax(0, 1fr)'],
    rows: [['tools'], ['summary'], ['main'], ['aside']],
    sections: 'stacked',
    sticky: [],
    stackBelow: 0,
    bleed: false,
    flow: 'tiles',
  },
  ledger: {
    intent: 'One big table or list at full width, with its filters pinned above it while you scroll.',
    suits: ['/admin/ops/tool-usage', '/admin/ai/models', '/releases/pulls', '/admin/access/shares'],
    columns: ['minmax(0, 1fr)'],
    rows: [['tools'], ['summary'], ['main'], ['aside']],
    sections: 'stacked',
    sticky: ['tools'],
    stackBelow: 0,
    bleed: false,
    flow: 'column',
  },
  'master-detail': {
    intent: 'A list to pick from on the left, the picked item in full on the right.',
    suits: ['/jkai/notes', '/admin/content/blog', '/research', '/jkai/develop/backlog'],
    columns: ['minmax(280px, 1fr)', 'minmax(0, 2fr)'],
    rows: [
      ['tools', 'tools'],
      ['summary', 'summary'],
      ['nav', 'main'],
      ['nav', 'aside'],
    ],
    sections: 'stacked',
    sticky: ['nav'],
    stackBelow: 900,
    bleed: false,
    flow: 'column',
  },
  workspace: {
    intent: 'A tool filling the screen: list, canvas (a map, an editor, a graph) and inspector, each scrolling on its own.',
    suits: ['/home/people/places', '/research/[id]/desk', '/jkai/codegraph'],
    columns: ['var(--layout-rail)', 'minmax(0, 1fr)', 'var(--layout-aside)'],
    rows: [
      ['tools', 'tools', 'tools'],
      ['nav', 'main', 'aside'],
    ],
    sections: 'stacked',
    sticky: [],
    stackBelow: 900,
    bleed: false,
    fillHeight: true,
    flow: 'column',
  },
  gallery: {
    intent: 'Things you recognise by sight: photos, files, covers. Small tiles, folders on the left, the picked item on the right.',
    suits: ['/drive', '/admin/content/hero', '/home/wishlist'],
    columns: ['var(--layout-rail)', 'minmax(0, 1fr)', 'var(--layout-aside)'],
    rows: [
      ['tools', 'tools', 'tools'],
      ['nav', 'summary', 'aside'],
      ['nav', 'main', 'aside'],
    ],
    sections: 'stacked',
    sticky: ['nav', 'aside'],
    stackBelow: 900,
    bleed: false,
    flow: 'column',
    tokens: { '--layout-tile-min': 'var(--layout-picture-min)', '--tile-gap': '6px', '--layout-aside': '320px', '--layout-rail': '220px' },
  },
  magazine: {
    intent: 'A front page: one lead story large, two beside it, the rest in thirds. For collections where one item matters most.',
    suits: ['/blog', '/news', '/projects', '/research'],
    columns: ['minmax(0, 1fr)'],
    rows: [['tools'], ['summary'], ['main'], ['aside']],
    sections: 'stacked',
    sticky: [],
    stackBelow: 0,
    bleed: false,
    flow: 'feature',
  },
  board: {
    intent: 'Work moving through stages: one lane per section, side by side, scrolling sideways when there are many.',
    suits: ['/jkai/develop/backlog', '/trips/[id]', '/admin/ai/approvals'],
    columns: ['minmax(0, 1fr)'],
    rows: [['tools'], ['summary'], ['main'], ['aside']],
    sections: 'stacked',
    sticky: ['tools'],
    stackBelow: 0,
    bleed: false,
    flow: 'lanes',
  },
  timeline: {
    intent: 'Things in time order: a line down the left with each dated section hung off it.',
    suits: ['/releases', '/jkai/activity', '/jkai/daydreams/briefing', '/admin/ops/actions'],
    columns: ['minmax(0, 1fr)', 'var(--layout-aside)'],
    rows: [
      ['tools', 'tools'],
      ['summary', 'summary'],
      ['main', 'aside'],
    ],
    sections: 'side',
    sticky: ['aside'],
    stackBelow: 960,
    bleed: false,
    flow: 'spine',
  },
  compare: {
    intent: 'Options weighed side by side: one equal column per section, in a single aligned row.',
    suits: ['/admin/ai/models', '/research', '/trips'],
    columns: ['minmax(0, 1fr)'],
    rows: [['tools'], ['summary'], ['main'], ['aside']],
    sections: 'stacked',
    sticky: ['tools'],
    stackBelow: 0,
    bleed: false,
    flow: 'compare',
  },
  story: {
    intent: 'An explainer told in beats: heading and body swap sides section by section, full bleed.',
    suits: ['/welcome', '/projects/hex', '/projects/engine-room'],
    columns: ['minmax(0, 1fr)'],
    rows: [['tools'], ['summary'], ['nav'], ['main'], ['aside']],
    sections: 'side',
    sticky: [],
    stackBelow: 0,
    bleed: true,
    flow: 'alternate',
  },
};

export interface ResolvedAreas {
  /** `grid-template-areas` value, or '' when the layout is a plain column. */
  areas: string;
  /** `grid-template-columns` value. */
  columns: string;
  /** `grid-template-rows` value: the row holding `main` takes the slack. */
  rowTracks: string;
  /** The regions that end up placed, in reading order. */
  placed: Region[];
}

/** True when every region in the area map occupies one rectangle, as CSS grid requires. */
export function isRectangular(rows: readonly (readonly string[])[]): boolean {
  const names = new Set(rows.flat());
  for (const n of names) {
    let r0 = Infinity, r1 = -1, c0 = Infinity, c1 = -1, count = 0;
    rows.forEach((row, r) =>
      row.forEach((cell, c) => {
        if (cell !== n) return;
        count++;
        r0 = Math.min(r0, r); r1 = Math.max(r1, r);
        c0 = Math.min(c0, c); c1 = Math.max(c1, c);
      }),
    );
    if (count !== (r1 - r0 + 1) * (c1 - c0 + 1)) return false;
  }
  return true;
}

/**
 * Fit a layout to the regions a page actually has. A column no present
 * region uses is dropped. In a row, a missing region's cell is taken by its
 * nearest present neighbour when that keeps every region a rectangle (so
 * `main` widens over an absent `aside`); otherwise the row is dropped when
 * its present regions continue in other rows. `head` is never in the grid:
 * it runs full width above it.
 */
export function resolveAreas(def: LayoutDef, present: ReadonlySet<Region>): ResolvedAreas {
  const has = (r: Region) => present.has(r);
  // A region the page has but this layout does not map gets its own
  // full-width row: tools and summary at the top (under the layout's own
  // tools row), nav just above main, aside at the foot. Nothing a page supplies is ever dropped.
  const mapped = new Set(def.rows.flat());
  const width = def.columns.length;
  const spill = REGIONS.filter((r) => r !== 'head' && has(r) && !mapped.has(r));
  const mainAt = def.rows.findIndex((row) => row.includes('main'));
  const row = (r: Region) => Array<Region>(width).fill(r);
  const top = spill.filter((r) => r === 'tools' || r === 'summary').map(row);
  const beforeMain = spill.filter((r) => r === 'nav').map(row);
  const after = spill.filter((r) => r === 'aside').map(row);
  // Spilled tools / summary go under the layout's own tools row, if it has one.
  const lead = def.rows[0]?.every((r) => r === 'tools') ? 1 : 0;
  const base = [
    ...def.rows.slice(0, lead),
    ...top,
    ...def.rows.slice(lead, mainAt),
    ...beforeMain,
    ...def.rows.slice(mainAt),
    ...after,
  ];
  const keepCol = def.columns.map((_, c) => base.some((row) => has(row[c])));
  const columns = def.columns.filter((_, c) => keepCol[c]);
  let rows: Region[][] = base.map((row) => row.filter((_, c) => keepCol[c])).filter((row) => row.some(has));

  const nearest = (cells: Region[], i: number): Region | null => {
    for (let d = 1; d < cells.length; d++) {
      if (i - d >= 0 && has(cells[i - d])) return cells[i - d];
      if (i + d < cells.length && has(cells[i + d])) return cells[i + d];
    }
    return null;
  };
  const out: Region[][] = [];
  rows.forEach((row, i) => {
    if (row.every(has)) return void out.push(row);
    const filled = row.map((cell, c) => (has(cell) ? cell : (nearest(row, c) ?? cell)));
    const ahead = rows.slice(i + 1);
    if (isRectangular([...out, filled, ...ahead])) return void out.push(filled);
    const elsewhere = row.filter(has).every((r) => [...out, ...ahead].some((o) => o.includes(r)));
    if (!elsewhere) out.push(filled);
  });
  rows = out;
  const placed = REGIONS.filter((r) => r !== 'head' && rows.some((row) => row.includes(r)));
  const rowTracks = rows.map((row) => (row.includes('main') ? 'minmax(0, 1fr)' : 'auto')).join(' ');
  if (columns.length <= 1) return { areas: '', columns: 'minmax(0, 1fr)', rowTracks: 'auto', placed };
  return {
    areas: rows.map((row) => `"${row.join(' ')}"`).join(' '),
    columns: columns.join(' '),
    rowTracks,
    placed,
  };
}

export function isLayoutName(v: unknown): v is LayoutName {
  return typeof v === 'string' && (LAYOUT_NAMES as readonly string[]).includes(v);
}
export function isSectionStyle(v: unknown): v is SectionStyle {
  return typeof v === 'string' && (SECTION_STYLES as readonly string[]).includes(v);
}

/**
 * The inline style <Layout> puts on a layout: its own tokens, then the design
 * studio's for it (already validated by `normaliseStudio` on the server).
 * `--layout-tile-min` is declared on :root as `var(--layout-card-min)`, and a
 * custom property resolves where it is declared, so a layout given its own
 * cards size restates the formula, unless it picks its own tile size (the
 * gallery). With nothing from the studio this is the layout's own tokens, as
 * before. Here rather than in $lib/design/studio so every page's <Layout> does
 * not load the studio.
 */
export function layoutStyleDecls(name: LayoutName, studio: Record<string, string> | undefined): string[] {
  const own: Record<string, string> = { ...(LAYOUTS[name]?.tokens ?? {}) };
  const merged: Record<string, string> = { ...own, ...(studio ?? {}) };
  if (merged['--layout-card-min'] && !own['--layout-tile-min']) merged['--layout-tile-min'] = 'var(--layout-card-min)';
  return Object.entries(merged).map(([k, v]) => `${k}: ${v}`);
}
