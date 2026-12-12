<script lang="ts">
  // RETIRED as a vocabulary, kept as a wrapper (2026-12-12). The daydream
  // vocabulary — band, card, pill, tag, table, button — was promoted into the
  // design system's sheet (`src/lib/styles/sr-system.css`), which fences every
  // rule under `.sr-page` / `.sr-portal`. This wrapper now just opens that
  // fence, so the pages that mounted it (/jkai/daydreams, /jkai/develop and
  // their drills) wear the same rules as every other page, decision log
  // included: radius 0, selected = ink, one filled ink button.
  //
  // `ds-vocab` stays on the element for the selectors elsewhere that name it
  // (app.css's jkai night relighting). A portalled panel puts `sr-portal` on
  // itself (DrillPanel does), so it no longer depends on this being mounted.
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

<div class="ds-vocab sr-page">
  {@render children()}
</div>
