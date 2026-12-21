<script lang="ts">
  import { drawMap, drawScene } from '$lib/integrations/whatsapp/life/draw';
  import type { Picture, Town } from '$lib/integrations/whatsapp/life/picture';

  /** The pictures the group has been sent, newest first to hand. `id` keeps two towns on one page apart. */
  let { town, album, id }: { town: Town; album: Picture[]; id: string } = $props();

  let back = $state(0);
  let map = $state(false);
  const at = $derived(Math.max(0, album.length - 1 - back));
  const pic = $derived(album[at]);
  const svg = $derived(map || !pic ? drawMap(town) : drawScene(town, pic, id));
</script>

<figure class="town">
  <!-- Drawn by our own code from fixed shapes; every word in it is escaped there. -->
  <!-- eslint-disable-next-line svelte/no-at-html-tags -->
  <div class="art">{@html svg}</div>
  <figcaption>
    {#if pic}
      <button class="nm-link-btn" type="button" disabled={map || at === 0} onclick={() => (back += 1)}>Earlier</button>
      <button class="nm-link-btn" type="button" disabled={map || back === 0} onclick={() => (back -= 1)}>Later</button>
      <button class="nm-link-btn" type="button" aria-pressed={map} onclick={() => (map = !map)}>{map ? 'Back to the story' : "Who's who"}</button>
    {/if}
  </figcaption>
</figure>

<style>
  .town { margin: 1.25rem 0 0; max-width: 52rem; }
  .art :global(svg) { display: block; width: 100%; height: auto; border-radius: 2px; }
  figcaption { display: flex; flex-wrap: wrap; gap: 1.5rem; margin-top: 0.6rem; }
  @media (prefers-reduced-motion: no-preference) {
    .art :global(.doll) { animation: bob 3.2s ease-in-out infinite; }
    .art :global(g:nth-of-type(even) > .doll) { animation-delay: -1.6s; }
  }
  @keyframes bob { 50% { transform: translateY(-4px); } }
</style>
