<script lang="ts">
  // The App hub's drawing: the pieces of the app, on legs, knocking at the site's one door.
  // As many phones and watches as the app's own project file has (lib/paint/knock).
  import { knock } from '../../../lib/paint/knock';
  import Living from '../Living.svelte';

  let { phones, watches }: { phones: number; watches: number } = $props();
</script>

<div class="knock"><Living painting={knock} data={{ phones, watches }} says="{phones === 1 ? 'A phone' : `${phones} phones`} and {watches === 1 ? 'a watch' : `${watches} watches`}, both on legs, knocking at the one door of a house with its lights on." /></div>

<style>
  /* As wide as the band, so that the ground is; as high as its own column allows. */
  .knock { width: calc(100cqi + 2 * var(--gutter)); margin-left: calc(100% - 100cqi - var(--gutter)); height: min(100%, 780px, 43cqi); }
  @container (max-width: 820px) { .knock { height: 88cqi; } }
</style>
