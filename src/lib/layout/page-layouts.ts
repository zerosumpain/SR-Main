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
  // Documents: contents rail beside the text.
  '/privacy': { layout: 'index' },
  '/tos': { layout: 'index' },

  // Home: tables and panels read side by side.
  '/home/devices': { layout: 'dashboard' },
  '/home/echoes': { layout: 'dashboard' },
};

export const DEFAULT_LAYOUT: LayoutChoice = { layout: 'stream' };
