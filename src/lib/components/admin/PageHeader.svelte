<script lang="ts">
  // Admin's page opener — the design system's Workbench TitleBand (D1). It
  // keeps the props every admin page already passes (title / sub / crumbs /
  // actions) so 30-odd pages moved without a markup change:
  //
  //  * `sub` is the band's strap;
  //  * the kicker is the page's section in the admin menu, so it cannot drift
  //    from the tab above it. Pass `kicker` only on a page the menu does not
  //    hold (one person) or that lives outside /admin (WhatsApp);
  //  * `crumbs` become the kicker ("Blog / Edit") — the bar's back cell is
  //    the link up, so the band does not need a second one;
  //  * `actions` sit in the band's aside, where `.cta` / `.btn` relight for
  //    ink. A page's committing action belongs here as its one `.cta` (D5).
  //
  // Inside PageWrap it runs full-bleed; its copy lines up with the page's
  // measure (`--admin-measure`, set by PageWrap).
  import type { Snippet } from 'svelte';
  import { activeSection } from '$lib/nav/admin-nav';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import { currentPath } from '$lib/nav/page-path';
  import type { StatTile } from '$lib/components/sr/StatDeck.svelte';

  type Crumb = { label: string; href?: string };
  let {
    kicker,
    title,
    sub,
    crumbs,
    summary = [],
    actions,
  }: {
    kicker?: string;
    title: string;
    sub?: string;
    crumbs?: Crumb[];
    /** Up to four state cells on the right of the band. */
    summary?: StatTile[];
    actions?: Snippet;
  } = $props();

  const kick = $derived(crumbs?.length ? crumbs.map((c) => c.label).join(' / ') : (kicker ?? activeSection(currentPath())?.label ?? 'Admin'));
</script>

<header class="admin-opener">
  <TitleBand kicker={kick} title={[title]} strap={sub ?? null} {summary} aside={actions} />
</header>

<style>
  .admin-opener {
    margin-bottom: clamp(24px, 3vw, 36px);
  }
  .admin-opener :global(.inner) {
    max-width: var(--admin-measure, var(--page-max-wide));
  }
  /* The aside is on INK: its words and read-only pills speak the bar's
     register (cream alphas), never a paper token. */
  .admin-opener :global(.tb-aside) {
    align-items: center;
    color: var(--on-ink-70);
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-note);
  }
  .admin-opener :global(.tb-aside :is(.pill, .nm-pill)) {
    color: var(--on-ink-70);
    border-color: var(--on-ink-30);
    background: transparent;
  }
</style>
