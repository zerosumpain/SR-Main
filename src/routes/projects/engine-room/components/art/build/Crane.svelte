<script lang="ts">
  // The Build hub's drawing: a wall with one brick for every feature the site has been asked
  // for, one of the crew on top of it, and a crane bringing the next (lib/paint/crane).
  import { wall } from '../../../lib/paint/crane';
  import Living from '../Living.svelte';

  let { asked }: { /** Null when the count isn't answering: then there's no wall to draw. */ asked: number | null } = $props();
</script>

<div class="crane"><Living painting={wall} data={{ asked }} says={asked === null ? 'A crane and an empty yard. The count isn’t answering.' : `A crane lowering a brick onto a wall of ${asked}: one for every feature it has been asked for.`} /></div>

<style>
  /* As wide as the band, so that the ground is; as high as its own column allows. */
  .crane { width: calc(100cqi + 2 * var(--gutter)); margin-left: calc(100% - 100cqi - var(--gutter)); height: min(100%, 780px, 43cqi); }
  @container (max-width: 820px) { .crane { height: 88cqi; } }
</style>
