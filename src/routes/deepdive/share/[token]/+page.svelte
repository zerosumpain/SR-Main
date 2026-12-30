<script lang="ts">
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import SharedReport from '$lib/components/research/shared/SharedReport.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const report = $derived(data.report);
  const date = $derived(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(report.date)));
  const count = $derived(report.sources.length === 1 ? '1 source' : `${report.sources.length} sources`);
</script>

<svelte:head>
  <title>{report.question} — Shared research</title>
  <meta name="robots" content="noindex, nofollow" />
  <meta name="referrer" content="no-referrer" />
</svelte:head>

<!-- No way "up": the pages above this one are not for a stranger. -->
<PageFrame type="report" path="/deepdive/share" navBack={false} footer={['strangeramblings.com', 'Shared research', 'Not indexed']}>
  {#snippet head()}
    <div class="shared-title">
      <TitleBand kicker="Shared research" title={[report.question]} strap="{date}. {count}." />
    </div>
  {/snippet}

  <section class="band shared-band">
    <div class="inner"><SharedReport {report} /></div>
  </section>
</PageFrame>

<style>
  /* A question is a sentence, not a two-word headline. */
  .shared-title :global(.tb-title) { font-size: var(--fs-display-sm); overflow-wrap: anywhere; }
  .shared-band { padding-top: 28px; padding-bottom: 96px; }
</style>
