<script lang="ts">
  // HandsOff — the one door the builder can't open. It keeps trying. The key hangs on my side
  // (lib/paint/strongroom).
  import { strongroom } from '../../../lib/paint/strongroom';
  import Living from '../Living.svelte';
</script>

<div class="room"><Living painting={strongroom} data={null} says="A strongroom of protected files with a padlock on it. The builder runs at the door and bounces off. The key hangs well out of its reach: only I hold it." /></div>

<style>
  .room { width: 100%; max-width: 760px; margin: 0 auto; aspect-ratio: 700 / 540; }
</style>
