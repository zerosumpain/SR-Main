<script lang="ts" generics="D, L">
  // A canvas on the page's one clock. It is always hidden from a screen
  // reader: the words beside it say the same thing. Give it a height (or let
  // it fill a sized parent) and a Painting from $lib/now.
  import { onMount } from 'svelte';
  import type { Handle, Painting } from '$lib/now/clock';
  import { useStage } from '$lib/now/stage.svelte';

  interface Props {
    painting: Painting<D, L>;
    /** A new object here is a change: the painting is laid out again and `changed` starts from nought. */
    data: D;
    /** Tell the painting where the pointer is. */
    touch?: boolean;
  }
  let { painting, data, touch = false }: Props = $props();

  const stage = useStage();
  let box: HTMLElement;
  let canvas: HTMLCanvasElement;
  let handle: Handle<D> | null = null;

  onMount(() => {
    if (!stage) return;
    handle = stage.clock.add(box, canvas, painting, data, touch);
    return () => handle?.stop();
  });
  $effect(() => handle?.update(data));
</script>

<div class="drawing" bind:this={box} aria-hidden="true"><canvas bind:this={canvas}></canvas></div>

<style>
  .drawing { position: relative; width: 100%; height: 100%; min-height: inherit; contain: strict; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
</style>
