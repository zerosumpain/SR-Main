<svelte:head><title>{data.session.topic} — The Desk (Shared)</title></svelte:head>
<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  import type { PageData } from './$types';
  import ResearchDesk from '$lib/research/ResearchDesk.svelte';
  // The design system's scope without the site bar: the desk is a full-viewport
  // canvas carved out of shared chrome (CHROME_EXCLUSIONS), wearing its own ink
  // CommandBar. SrScope gives it the vocabulary fence and the site theme.
  import SrScope from '$lib/components/sr/SrScope.svelte';

  let { data }: { data: PageData } = $props();
</script>

<SrScope type="workbench">
  <Layout fallback="stream">
<div class="desk-host">
  <ResearchDesk
    sessionId={data.session.id}
    readonly
    initialTopic={data.session.topic}
    initialStatus={data.session.status}
  />
</div>
  </Layout>
</SrScope>

<style>
  .desk-host {
    position: fixed;
    inset: 0;
    background: var(--bg);
    overflow: hidden;
    z-index: 0;
  }
</style>
