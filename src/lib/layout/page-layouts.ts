/**
 * WHICH PAGE WEARS WHICH LAYOUT — the one place to change it.
 *
 * Keys are SvelteKit route ids (`/blog/[slug]`, not `/blog/my-post`). A page
 * not listed wears its frame's default (`stream`). To give a page a
 * different layout, change or add its line here: the page names its regions
 * once and does not change. `sections` overrides the layout's own
 * section-head style (`split`, `stacked`, `side`).
 *
 * Preview without editing: add `?layout=<name>` (and `&sections=<style>`)
 * to a page's URL, signed in as the owner (anyone else gets the page as
 * listed). The design studio previews and publishes the same choice.
 *
 * Only pages built on `<Layout>` respond; the rest are listed in
 * docs/design/layouts.md as still to move.
 */
import type { LayoutName, SectionStyle } from './layouts';

export interface LayoutChoice {
  layout: LayoutName;
  sections?: SectionStyle;
}

export const PAGE_LAYOUTS: Record<string, LayoutChoice> = {
  // ——— Long documents: a contents rail beside the text.
  '/privacy': { layout: 'index' },
  '/tos': { layout: 'index' },
  '/design': { layout: 'index' },
  '/rambler': { layout: 'index' },
  // The national curriculum explorer steers from a subject and strand rail.
  '/projects/national-curriculum': { layout: 'index' },

  // ——— Overviews: figures, then panels side by side.
  '/admin': { layout: 'dashboard' },
  '/admin/estate': { layout: 'dashboard' },
  '/admin/ops/costs': { layout: 'dashboard' },
  '/home/devices': { layout: 'dashboard' },
  '/home/echoes': { layout: 'dashboard' },
  '/home/voice': { layout: 'dashboard' },
  '/home': { layout: 'dashboard' },
  '/admin/connections': { layout: 'dashboard' },
  '/admin/ops/live': { layout: 'dashboard' },

  // ——— One big table or list, full width.
  '/admin/ops/tool-usage': { layout: 'ledger' },
  '/admin/ops/tavily': { layout: 'ledger' },
  '/admin/ops/actions': { layout: 'ledger' },
  '/admin/ops/advisories': { layout: 'ledger' },
  '/admin/ai/models': { layout: 'ledger' },
  '/admin/access/shares': { layout: 'ledger' },
  '/admin/content/comments': { layout: 'ledger' },
  '/releases/pulls': { layout: 'ledger' },
  '/news': { layout: 'ledger' },
  '/admin/content/blog': { layout: 'ledger' },
  '/admin/ai/datastore/[slug]': { layout: 'ledger' },
  '/home/wishlist': { layout: 'ledger' },

  // ——— Settings and forms: headings in a left column, fields on the right
  //     (John, 2026-12-12: "go with that for now").
  '/admin/ai/keys': { layout: 'column', sections: 'side' },
  '/admin/ai/apis': { layout: 'column', sections: 'side' },
  '/admin/ai/tools': { layout: 'column', sections: 'side' },
  '/admin/connections/scraper': { layout: 'column', sections: 'side' },
  '/admin/connections/credentials': { layout: 'column', sections: 'side' },
  '/admin/access/app': { layout: 'column', sections: 'side' },
  '/admin/access/security': { layout: 'column', sections: 'side' },
  '/admin/access/[person]': { layout: 'column', sections: 'side' },

  // ——— One column of panels and forms (the admin default, chosen on purpose).
  // approvals and the activity catalogue are settings too, but their panels
  // have no .nm-sec-hd, so side headings would not take; they wait on B10.
  '/admin/ai/approvals': { layout: 'column' },
  '/admin/connections/catalog': { layout: 'column' },
  '/admin/access': { layout: 'column' },
  '/admin/access/tvs': { layout: 'column' },
  '/admin/ai/datastore': { layout: 'column' },
  '/admin/ai/model-routing': { layout: 'column' },
  '/admin/connections/gmail': { layout: 'column' },
  '/admin/connections/health': { layout: 'column' },
  '/admin/connections/whatsapp': { layout: 'column' },
  '/admin/content/blog/[id]': { layout: 'column' },
  '/admin/content/hero': { layout: 'column' },
  '/admin/content/quiz-packs': { layout: 'column' },
  '/admin/content/quiz-packs/[id]': { layout: 'column' },
  '/admin/content/voice': { layout: 'column' },
  '/admin/estate/design-system': { layout: 'column' },
  '/admin/estate/design-system/studio': { layout: 'column' },

  // ——— Sections top to bottom, full bleed (stream, chosen on purpose):
  //     single-purpose flows, short pages, and wide data surfaces that a
  //     rail would cramp (/home/people's travel desk, the news story).
  '/home/backlog': { layout: 'stream' },
  '/home/people': { layout: 'stream' },
  '/home/people/forecast': { layout: 'stream' },
  '/home/people/patterns': { layout: 'stream' },
  '/home/people/places': { layout: 'stream' },
  '/trips': { layout: 'stream' },
  '/trips/[id]': { layout: 'stream' },
  '/trips/[id]/places': { layout: 'stream' },
  '/app': { layout: 'stream' },
  '/app/[code]': { layout: 'stream' },
  '/install/[token]': { layout: 'stream' },
  '/welcome': { layout: 'stream' },
  '/welcome/[code]': { layout: 'stream' },
  '/welcome/app': { layout: 'stream' },
  '/projects': { layout: 'stream' },
  // One statement, with where it sits and how to cite it beside it.
  '/projects/national-curriculum/statement/[id]': { layout: 'companion' },
  '/projects/hex': { layout: 'stream' },
  // The curriculum's progression grid is a wide table: a rail would cramp it.
  '/projects/national-curriculum/progression': { layout: 'stream' },
  '/research': { layout: 'stream' },
  '/news/[source]/[id]': { layout: 'stream' },
  '/blog/tag/[tag]': { layout: 'stream' },
  '/follow/[token]': { layout: 'stream' },
  '/design/layouts': { layout: 'stream' },

  // ——— Pages with their own opener (batch B6). The landing's hero and the
  //     blog's cover are head now; the post and its preview are one integrated
  //     sheet (its own contents and references), so reader would mean
  //     splitting PostSheet into regions: a redesign, not a migration.
  //     /releases is shaped for ledger (masthead → head, filters → tools) but
  //     cannot render locally (the dev database lacks releases.repo): try
  //     https://strangeramblings.com/releases?layout=ledger before choosing it.
  '/': { layout: 'stream' },
  '/blog': { layout: 'stream' },
  '/blog/[slug]': { layout: 'stream' },
  '/blog/preview/[token]': { layout: 'stream' },
  '/research/[id]': { layout: 'stream' },
  '/releases': { layout: 'stream' },

  // ——— jkai (batches B4, B5): stream on purpose, for now. Each surface pads
  //     itself (.source-surface, .wrap, the notebook) or wraps its rooms in one
  //     DsVocab box, so a gridded layout would pad twice or see one child. The
  //     grid batches (B9) take that padding off; choose then (sources and
  //     activity → ledger, codegraph → workspace, backlog → board).
  '/jkai/activity': { layout: 'stream' },
  '/jkai/activity/[id]': { layout: 'stream' },
  '/jkai/builds/[id]': { layout: 'stream' },
  '/jkai/codegraph': { layout: 'stream' },
  '/jkai/codegraph/ask': { layout: 'stream' },
  '/jkai/codegraph/improvement': { layout: 'stream' },
  '/jkai/codegraph/relevance': { layout: 'stream' },
  '/jkai/codegraph/review': { layout: 'stream' },
  '/jkai/codegraph/serves': { layout: 'stream' },
  '/jkai/codegraph/sources': { layout: 'stream' },
  '/jkai/daydreams': { layout: 'stream' },
  '/jkai/daydreams/briefing': { layout: 'stream' },
  '/jkai/daydreams/briefing/[day]': { layout: 'stream' },
  '/jkai/daydreams/impact': { layout: 'stream' },
  '/jkai/daydreams/mail': { layout: 'stream' },
  '/jkai/daydreams/solutions': { layout: 'stream' },
  '/jkai/daydreams/watches': { layout: 'stream' },
  '/jkai/develop': { layout: 'stream' },
  '/jkai/develop/[id]': { layout: 'stream' },
  '/jkai/develop/backlog': { layout: 'stream' },
  '/jkai/develop/doctor': { layout: 'stream' },
  '/jkai/develop/improvement': { layout: 'stream' },
  '/jkai/notes': { layout: 'stream' },
  '/jkai/settings/data-access': { layout: 'stream' },
  '/jkai/sources': { layout: 'stream' },
  '/jkai/sources/connections/[id]': { layout: 'stream' },
  '/jkai/sources/onboard': { layout: 'stream' },
};

export const DEFAULT_LAYOUT: LayoutChoice = { layout: 'stream' };
