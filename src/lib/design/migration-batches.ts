// The design-system migration, cut into batches small enough to land as one
// PR each. /admin/estate/design-system reads this list and works out each
// batch's progress from the committed report (system-report.json), so a batch
// is done when its pages are on <Layout> with a layout chosen and its files
// are at zero in the batch's categories, not when someone ticks a box.
//
// Order matters: page structure first (it is cheap and makes grids
// disappear), then grids, then colour, then the small categories.
import type { Category } from './report';

export interface MigrationBatch {
  id: string;
  title: string;
  /** What moving it involves, in a line or two. */
  how: string;
  /** Route prefixes whose pages belong to the batch ('/jkai' matches /jkai/…). */
  routes?: string[];
  /** Exact routes excluded from a prefix. */
  except?: string[];
  /** The batch is done for a page when it is on <Layout> … */
  needsLayout?: boolean;
  /** … and has a registry entry. */
  needsChoice?: boolean;
  /** File path prefixes whose counts in `categories` must reach zero. */
  files?: string[];
  categories?: Category[];
}

export const MIGRATION_BATCHES: MigrationBatch[] = [
  {
    id: 'B1',
    title: 'Choose layouts: admin',
    how: 'Registry lines only. These pages are already on <Layout> through PageWrap; preview each with ?layout= and pick.',
    routes: ['/admin', '/whatsapp'],
    except: ['/admin/estate/design-system'],
    needsLayout: true,
    needsChoice: true,
  },
  {
    id: 'B2',
    title: 'Choose layouts: home, people and trips',
    how: 'Registry lines, plus nav/aside snippets where a page already has a list or notes beside its main content (people, trips).',
    routes: ['/home', '/trips', '/app', '/welcome', '/install'],
    needsLayout: true,
    needsChoice: true,
  },
  {
    id: 'B3',
    title: 'Choose layouts: public and reading pages',
    how: 'Registry lines: projects, research, news story, rambler, blog tags, follow.',
    routes: ['/projects', '/research', '/news', '/rambler', '/blog/tag', '/follow', '/design'],
    except: ['/projects/engine-room', '/projects/jkai', '/research/[id]', '/research/[id]/desk'],
    needsLayout: true,
    needsChoice: true,
  },
  {
    id: 'B4',
    title: 'jkai pages onto <Layout>',
    how: 'The jkai sub-pages build their own page wrapper. Give the jkai shell head/tools/nav/aside props (as PageWrap does), hoist headers by script, then choose layouts: sources and activity suit ledger, codegraph workspace, builds companion.',
    routes: ['/jkai', '/projects/jkai'],
    except: ['/jkai/develop', '/jkai/builds'],
    needsLayout: true,
    needsChoice: true,
  },
  {
    id: 'B5',
    title: 'The build rooms (DaydreamShell) onto <Layout>',
    how: 'DaydreamShell hands its regions to <Layout>; backlog and improvement suit board and master-detail.',
    routes: ['/jkai/develop', '/jkai/builds'],
    needsLayout: true,
    needsChoice: true,
  },
  {
    id: 'B6',
    title: 'Bespoke openers: blog, research report, releases, landing',
    how: 'Pages whose opener is not a header (await blocks, reading progress, the hero). Move the opener into head; blog post and research report take reader.',
    routes: ['/blog', '/research/[id]', '/releases', '/'],
    except: ['/blog/tag/[tag]', '/research/[id]/desk', '/releases/work'],
    needsLayout: true,
    needsChoice: true,
  },
  {
    id: 'B7',
    title: 'Scope pages: login, capture, share',
    how: 'SrScope pages are single-purpose screens: wrap SrScope in <Layout> with column as the fallback; no registry lines needed beyond desk.',
    routes: ['/login', '/auth-error', '/capture', '/deepdive', '/research/[id]/desk'],
    needsLayout: true,
  },
  {
    id: 'B8',
    title: 'The Engine Room',
    how: 'Its own dialect (field-study CSS, decision 8): put the frame on <Layout> but keep the dialect inside sections. Do last of the structure batches.',
    routes: ['/projects/engine-room'],
    needsLayout: true,
  },
  {
    id: 'B9',
    title: 'Grids: builds, backlog and improvement components',
    how: 'Swap page-local grid-template-columns for .sr-grid kinds (tiles, cols, split, pairs, deck, media), or let the layout supply the columns.',
    files: ['src/lib/components/builds/', 'src/lib/components/jkai/', 'src/routes/jkai/'],
    categories: ['grid'],
  },
  {
    id: 'B10',
    title: 'Grids: admin, releases and ops',
    how: 'As B9. Settings forms usually become pairs; figure rows become deck.',
    files: ['src/routes/admin/', 'src/lib/components/admin/', 'src/lib/components/releases/'],
    categories: ['grid'],
  },
  {
    id: 'B11',
    title: 'Grids: everything else',
    how: 'As B9, across home, trips, research, news, projects and the remaining shared components.',
    files: ['src/'],
    categories: ['grid'],
  },
  {
    id: 'B12',
    title: 'Colours, by area',
    how: 'Each literal to its token (docs/design/design-system.md has the map). Take one area per PR, largest first, checking night and day.',
    files: ['src/'],
    categories: ['colour'],
  },
  {
    id: 'B13',
    title: 'Fonts, radii, ch caps and shadows',
    how: 'Small and mechanical: role font tokens; 0 / 100px / 50% radii; drop ch caps; remove shadows.',
    files: ['src/'],
    categories: ['font', 'radius', 'measure', 'shadow'],
  },
];

/** Does a route belong to a batch? A prefix matches itself and its children. */
export function routeInBatch(route: string, batch: MigrationBatch): boolean {
  if (!batch.routes) return false;
  if (batch.except?.some((e) => route === e || route.startsWith(e + '/'))) return false;
  return batch.routes.some((r) => (r === '/' ? route === '/' : route === r || route.startsWith(r + '/')));
}
