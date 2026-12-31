<script lang="ts">
  import RunPage from '$lib/components/research/run/RunPage.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
</script>

<!-- A follow-up is another run on the same route. Everything below starts again
     for it, so a parent's answer cannot stay under a child's title. -->
{#key data.run.id}
  <RunPage {data} />
{/key}
