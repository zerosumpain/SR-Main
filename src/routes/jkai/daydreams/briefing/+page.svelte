<script lang="ts">
  import type { PageData } from './$types';
  import LoadErrorCard from '$lib/components/jkai/daydream/hub/LoadErrorCard.svelte';
  import BriefingPanel from '$lib/components/jkai/daydream/BriefingPanel.svelte';

  let { data }: { data: PageData } = $props();
</script>

<section class="band">
  <div class="inner">
    {#if data.briefing}
      <BriefingPanel data={data.briefing} today={data.today} embedded />
    {:else}
      <LoadErrorCard kicker="The briefing did not load" message="Its record could not be read just now." />
    {/if}
  </div>
</section>
