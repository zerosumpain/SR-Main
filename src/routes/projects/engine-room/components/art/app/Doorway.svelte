<script lang="ts">
  // Doorway — the Native API in one picture (lib/paint/doorway). The reader switches between
  // a paired phone and a stranger. Labels are HTML under the drawing so they stay legible on
  // a phone.
  import { doorway } from '../../../lib/paint/doorway';
  import Living from '../Living.svelte';
  let { mode }: { mode: 'paired' | 'stranger' } = $props();
</script>

<div class="dw">
  <div class="scene"><Living painting={doorway} data={{ mode }} says={mode === 'paired' ? 'A paired phone shows its key at the door and its request reaches one area of the site.' : 'A request with no valid key is stopped at the door and sent back.'} /></div>
  <p class="labels" aria-hidden="true"><b>{mode === 'paired' ? 'A paired phone' : 'Anything else'}</b><b>The one door</b><b>The site, area by area</b></p>
</div>

<style>
  .scene { height: clamp(210px, 36cqi, 560px); margin-inline: calc(-1 * var(--gutter)); }
  .labels { display: flex; justify-content: space-between; gap: 16px; margin: 18px 0 0; font-size: var(--fs-body); line-height: 1.25; }
  .labels b { flex: 1 1 0; }
  .labels b:nth-child(2) { text-align: center; }
  .labels b:last-child { text-align: right; }
</style>
