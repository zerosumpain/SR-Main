<script lang="ts">
  // Wall — what every page of the study hangs on: the front page's own wall
  // ($lib/components/now/Posters), so the palette, the clock, the arrivals and "Hold still"
  // are the same thing here and there. The overview hangs posters with tracks on it, which
  // cut from one to the next as the page is scrolled. A chapter hangs Bands, which have no
  // track and simply follow each other, because there is something to operate on most of them.
  import type { Snippet } from 'svelte';
  import type { Cuts } from '$lib/now/cuts/choose';
  import Posters from '$lib/components/now/Posters.svelte';
  import Closing from './Closing.svelte';

  let { cuts, children }: { /** How each poster turns into the next, by the one being left. */ cuts?: Cuts; children: Snippet } = $props();
</script>

<Posters {cuts}>
  {@render children()}
  <Closing />
</Posters>
