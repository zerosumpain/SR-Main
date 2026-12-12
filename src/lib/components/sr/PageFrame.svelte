<script lang="ts">
  // The frame every page on the design system wears: the shared site bar on
  // top, the grain, the ink footer — HealthShell in its unifiedNav mode — plus
  // the two things the system adds:
  //
  //  * the TYPE of page (decision 1). A `report` reads conclusion → evidence in
  //    lettered sections under a cover band; a `workbench` is a tool, under a
  //    slim title band with cards. The frame only records it (`data-page-type`)
  //    — the bands a page composes are what make it one or the other — so the
  //    specimen and the gate can tell which grammar a page claims.
  //  * the THEME. `themed` opts a page into the site theme (night by default):
  //    the server renders `.sr-dark` on the wrapper from the cookie, so nothing
  //    flashes cream, and on mount <html> is stamped so portalled layers and
  //    the overscroll follow. Unthemed pages keep paper and get no toggle.
  import type { Snippet } from 'svelte';
  import HealthShell from '$lib/components/shell/HealthShell.svelte';
  import ThemeToggle from './ThemeToggle.svelte';
  import { stampSiteTheme, useSiteTheme } from '$lib/theme/site-theme.svelte';

  interface Props {
    type: 'report' | 'workbench';
    /** Rendered after `strangeramblings.com`, e.g. `/home/wishlist`. */
    path: string;
    /** Opt into the site theme. Only for a page whose insides are all tokens. */
    themed?: boolean;
    navBack?: boolean;
    footer?: string[];
    note?: string | null;
    children: Snippet;
  }

  let { type, path, themed = false, navBack = true, footer = [], note = null, children }: Props = $props();

  const theme = useSiteTheme();
  const night = $derived(themed && (theme?.value ?? 'night') === 'night');

  $effect(() => {
    if (!themed) return;
    stampSiteTheme(night ? 'night' : 'day');
    return () => stampSiteTheme(null);
  });
</script>

{#snippet toggle()}
  <ThemeToggle />
{/snippet}

<div class="sr-page sr-frame" class:sr-dark={night} data-page-type={type}>
  <HealthShell {path} unifiedNav {navBack} {footer} {note} navRight={themed && theme ? toggle : undefined}>
    {@render children()}
  </HealthShell>
</div>

<style>
  /* The wrapper carries the theme's tokens, so it paints its own ground —
     night to the edges, not only where a band sits. */
  .sr-frame {
    background: var(--bg);
    color: var(--text-primary);
    min-height: 100dvh;
  }
</style>
