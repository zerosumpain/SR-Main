<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  /**
   * The frame /privacy and /tos share. Each is a REPORT (decision 1): reading,
   * not a tool. The system's PageFrame (site bar, grain, ink footer, theme),
   * an ink CoverBand with the title and the date it last changed, then the
   * document as lettered sections (`LegalSection`), one band each, no cards.
   * Kept apart so the two documents cannot drift in how they look.
   */
  import type { Snippet } from 'svelte';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import CoverBand from '$lib/components/sr/CoverBand.svelte';

  let {
    title,
    path,
    updated,
    strap = null,
    children,
  }: { title: string; path: string; updated: string; strap?: string | null; children: Snippet } = $props();
</script>

<PageFrame type="report" {path} footer={['strangeramblings.com' + path, `Last updated ${updated}`]}>
  <Layout>
    {#snippet head()}
      <CoverBand kicker="Strange Ramblings · last updated {updated}" title={[title]} {strap} />
    {/snippet}
    {@render children()}
  </Layout>
</PageFrame>
