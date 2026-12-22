<script lang="ts">
  // The length of page one poster has to itself. With the cuts on it is longer
  // than the poster, which stands still in it twice: in `hold` while it is
  // being opened, and `hold` itself in the track while it is being left. Two
  // boxes, so both can be done by `position: sticky` alone and the browser
  // moves nothing by script. `cutout` is what a cut clips: the browser then
  // keeps its picture of the poster, and only cuts it out afresh. Without
  // JavaScript it is four plain boxes.
  // Posters.svelte has the CSS, $lib/now/stack the lengths.
  import type { Snippet } from 'svelte';

  /** `id` is the poster's address: /#walk. `children` is one `.poster`. */
  let { id, children }: { id: string; children: Snippet } = $props();
</script>

<div class="track">
  <span class="at" {id}></span>
  <div class="hold"><div class="cutout">{@render children()}</div></div>
</div>
