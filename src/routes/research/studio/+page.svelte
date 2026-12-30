<script lang="ts">
  // Write from findings gathered across research.
  import { invalidateAll } from '$app/navigation';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import Bench from '$lib/components/research/studio/Bench.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
</script>

<svelte:head><title>Studio · Research</title></svelte:head>

<PageFrame type="workbench" path="/research/studio" footer={['strangeramblings.com/research/studio', data.owner ? 'Only you can see this' : 'Only you can see these']}>
  {#snippet head()}
    <TitleBand kicker="Research" title={['Studio']} strap={data.owner ? 'Tick findings, say what you need, and get a draft that shows its sources.' : 'What your research has found, in one place.'} />
  {/snippet}

  <section class="band tight" aria-label={data.owner ? 'Write from findings' : 'Findings'}>
    <div class="inner">
      <Bench owner={data.owner} runs={data.runs} picked={data.picked} drafts={data.drafts} onchange={invalidateAll} />
    </div>
  </section>
</PageFrame>
