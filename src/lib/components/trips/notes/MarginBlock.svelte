<script lang="ts">
  // One block of a /trips Workbench: a plain kicker (decision 2: workbenches
  // are not lettered) over the block's content, a hairline between blocks.
  // Until 2026-12-12 the kicker sat in the notebook's red-ruled margin; the
  // name stayed so the call sites did not have to move.
  import type { Snippet } from 'svelte';

  let {
    kicker = null,
    as = 'section',
    id = undefined,
    children,
    ...rest
  }: {
    kicker?: string | null;
    as?: 'section' | 'div' | 'nav' | 'aside';
    id?: string;
    children: Snippet;
    [attr: string]: unknown;
  } = $props();
</script>

<svelte:element this={as} class="mb" {id} {...rest}>
  {#if kicker}<p class="kicker mb-k" aria-hidden="true">{kicker}</p>{/if}
  <div class="mb-body">{@render children()}</div>
</svelte:element>

<style>
  .mb {
    padding: 22px 0;
    border-top: 1px solid var(--line-hair);
    scroll-margin-top: calc(var(--site-nav-height, 48px) + 12px);
    min-width: 0;
  }
  .mb:first-child {
    border-top: 0;
    padding-top: 0;
  }
  .mb-k {
    margin-bottom: 10px;
  }
  .mb-body {
    min-width: 0;
  }
</style>
