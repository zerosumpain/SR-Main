<script lang="ts">
  // The frame every page on the design system wears: the shared site bar on
  // top, the grain, the ink footer — HealthShell in its unifiedNav mode — inside
  // the system's scope (`SrScope`: the `.sr-page` fence and the theme).
  //
  //  * `type` (decision 1): a `report` reads conclusion → evidence in lettered
  //    sections under a CoverBand; a `workbench` is a tool under a TitleBand
  //    with cards. The frame records it (`data-page-type`); the bands a page
  //    composes are what make it one or the other.
  //  * `themed`: the page takes the site theme (night by default). Only for a
  //    page whose insides are all tokens; unthemed pages keep paper and get no
  //    toggle.
  import type { Snippet } from 'svelte';
  import HealthShell from '$lib/components/shell/HealthShell.svelte';
  import SrScope from './SrScope.svelte';
  import ThemeToggle from './ThemeToggle.svelte';
  import { useSiteTheme } from '$lib/theme/site-theme.svelte';

  interface Props {
    type: 'report' | 'workbench';
    /** Rendered after `strangeramblings.com`, e.g. `/home/wishlist`. */
    path: string;
    themed?: boolean;
    navBack?: boolean;
    footer?: string[];
    note?: string | null;
    /** Interactive control in the footer strip. */
    footerAction?: Snippet;
    children: Snippet;
  }

  let { type, path, themed = true, navBack = true, footer = [], note = null, footerAction, children }: Props = $props();

  const theme = useSiteTheme();
</script>

{#snippet toggle()}
  <ThemeToggle />
{/snippet}

<SrScope {themed} {type} class="sr-frame">
  <HealthShell {path} unifiedNav {navBack} {footer} {note} {footerAction} navRight={themed && theme ? toggle : undefined}>
    {@render children()}
  </HealthShell>
</SrScope>
