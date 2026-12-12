<script lang="ts">
  // The admin page body: a <Layout> (the site's grid system, $lib/layout) whose
  // default here is `column` — one centred column of panels. The page's
  // PageHeader goes in `head` so its ink band runs full width; filters can go
  // in `tools`, a list in `nav`, notes in `aside`. Which layout a page wears
  // is set in $lib/layout/page-layouts.ts, not here.
  //
  // `width` is kept so existing callers compile; since decision 11 every
  // admin page fills the page measure.
  import type { Snippet } from 'svelte';
  import Layout from '$lib/components/sr/Layout.svelte';

  let {
    children,
    head,
    tools,
    summary,
    nav,
    aside,
    width: _width = 'standard',
  }: {
    children: Snippet;
    head?: Snippet;
    tools?: Snippet;
    summary?: Snippet;
    nav?: Snippet;
    aside?: Snippet;
    width?: 'standard' | 'wide' | 'full';
  } = $props();
</script>

<div class="page-wrap">
  <Layout fallback="column" {head} {tools} {summary} {nav} {aside}>
    {@render children()}
  </Layout>
</div>

<style>
  .page-wrap {
    width: 100%;
    color: var(--text-primary);
    font-family: var(--font-body);
  }
  /* The opener's ink band leaves its own gap above the page's panels. */
  .page-wrap :global(.admin-opener) {
    margin-bottom: 0;
  }
</style>
