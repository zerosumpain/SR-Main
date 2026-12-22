<script lang="ts">
  // "One figure, one visitor": a small sample of the mark, then what it means.
  // The words are a sentence, so they are in the body face.
  import type { Snippet } from 'svelte';
  import type { PAINTS, ROLES } from '$lib/now/palette';

  interface Props {
    /** Any palette colour, by name. */
    colour?: (typeof ROLES)[number] | (typeof PAINTS)[number];
    w?: number;
    h?: number;
    round?: boolean;
    turn?: number;
    children: Snippet;
  }
  let { colour = 'mark', w = 13, h = 13, round = false, turn = 0, children }: Props = $props();
  const roles = ['ground', 'text', 'soft', 'mark', 'mark2', 'line'];
  const paint = $derived(`var(--${roles.includes(colour) ? 'p' : 'c'}-${colour})`);
</script>

<p class="key">
  <i aria-hidden="true" class:round style="--k: {paint}; width: {w}px; height: {h}px{turn ? `; rotate: ${turn}deg` : ''}"></i>
  <span>{@render children()}</span>
</p>

<style>
  .key { display: flex; align-items: baseline; gap: 10px; margin: 0; font-size: var(--fs-body-sm); line-height: 1.4; }
  i { flex: none; background: var(--k); translate: 0 1px; }
  .round { border-radius: 50%; }
</style>
