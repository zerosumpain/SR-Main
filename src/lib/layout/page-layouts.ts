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
 * to a page's URL.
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

  // ——— Overviews: figures, then panels side by side.
  '/admin': { layout: 'dashboard' },
  '/admin/estate': { layout: 'dashboard' },
  '/admin/ops/costs': { layout: 'dashboard' },
  '/home/devices': { layout: 'dashboard' },
  '/home/echoes': { layout: 'dashboard' },
  '/home/voice': { layout: 'dashboard' },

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

  // ——— Settings and forms: headings in a left column, fields on the right
  //     (John, 2026-12-12: "go with that for now").
  '/admin/ai/keys': { layout: 'column', sections: 'side' },
  '/admin/ai/apis': { layout: 'column', sections: 'side' },
  '/admin/ai/tools': { layout: 'column', sections: 'side' },
  '/admin/connections/scraper': { layout: 'column', sections: 'side' },
  '/admin/connections/credentials': { layout: 'column', sections: 'side' },
  '/admin/access/app': { layout: 'column', sections: 'side' },
  '/admin/access/security': { layout: 'column', sections: 'side' },
};

export const DEFAULT_LAYOUT: LayoutChoice = { layout: 'stream' };
