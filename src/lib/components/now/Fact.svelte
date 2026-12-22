<script lang="ts">
  // A second figure and what it counts, for the foot of a poster.
  import type { Snippet } from 'svelte';
  import Figure from './Figure.svelte';

  interface Props {
    value: number | null | undefined;
    format?: (n: number) => string;
    unit?: string;
    children: Snippet;
  }
  let { value, format, unit, children }: Props = $props();
</script>

<p class="fact">
  <Figure {value} {format} {unit} />
  <span class="sub">{@render children()}</span>
</p>

<style>
  .fact { margin: 0; min-width: 0; font-size: clamp(2.375rem, 5cqi, 4.5rem); }
  .sub { display: block; margin-top: 6px; }
</style>
