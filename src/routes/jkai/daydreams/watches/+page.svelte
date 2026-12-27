<script lang="ts">
  // One page for everything jkai keeps an eye on: one box to add to it, the
  // things to buy, then anything else. Each half loads and fails on its own.
  import type { ActionData, PageData } from './$types';
  import HomeCheck from '$lib/components/home/HomeCheck.svelte';
  import LoadErrorCard from '$lib/components/jkai/daydream/hub/LoadErrorCard.svelte';
  import AddBox from '$lib/components/jkai/daydream/watches/AddBox.svelte';
  import BuySection from '$lib/components/jkai/daydream/watches/BuySection.svelte';
  import WatchesPanel from '$lib/components/jkai/daydream/WatchesPanel.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';

  let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<section class="band tight">
  <div class="inner">
    <AddBox {form} />
  </div>
</section>

<HomeCheck />

<section class="band">
  <div class="inner">
    {#if data.buy.loadError}
      <LoadErrorCard kicker="Your things to buy did not load" message={data.buy.loadError} />
    {:else}
      <BuySection rows={data.buy.items} problem={form && 'error' in form ? form : null} />
    {/if}
  </div>
</section>

<section class="band sunken">
  <div class="inner">
    <SectionHead kicker="Everything else" title={['Anything else']} />
    {#if data.watching.loadError}
      <LoadErrorCard kicker="Your watches did not load" message={data.watching.loadError} />
    {:else}
      <WatchesPanel watches={data.watching.monitors} />
    {/if}
  </div>
</section>

<style>
  .band {
    --band-y-section: 28px;
  }
</style>
