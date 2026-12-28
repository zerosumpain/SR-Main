<script lang="ts">
  // Says that the page is about to go on by itself, to what, and when: a line
  // along the foot of the window that fills up, and the name of the poster that
  // is next. Any scroll, press or key stops it ($lib/now/stack); the button is
  // there to say so, and does only that. Nothing here without JavaScript, with
  // "Hold still" on or with reduced motion: the page then never goes by itself.
  import { useStage } from '$lib/now/stage.svelte';

  const stage = useStage();
  const next = $derived(stage?.due?.next ?? null);
  let line = $state<HTMLElement>();
  /** It keeps its words while it fades. */
  let name = $state('');
  $effect(() => {
    if (next !== null) name = stage?.posters[next]?.label ?? 'The way on';
  });
  $effect(() => {
    if (line && stage?.due) line.style.transform = `scaleX(${stage.due.share.toFixed(4)})`;
  });
</script>

<div class="next" class:due={next !== null}>
  <button type="button" data-stay onclick={() => stage?.stay()}><span class="name">Next: {name}</span><span class="stay">Stay here</span></button>
  <div class="line" aria-hidden="true"><i bind:this={line}></i></div>
</div>

<style>
  .next { position: fixed; z-index: 3; inset: auto 0 0; padding-left: var(--gutter); visibility: hidden; opacity: 0; transition: opacity 0.25s, visibility 0s 0.25s; pointer-events: none; }
  .due { visibility: visible; opacity: 1; transition-delay: 0s; }
  /* Cream on ink, as the rail is: it has to be seen on every ground there is. */
  button { display: flex; max-width: min(34rem, calc(100% - var(--gutter))); padding: 0; border: 2px solid var(--c-cream); border-bottom: 0; border-radius: 0; background: var(--c-ink); color: var(--c-cream); font-family: var(--font-mono); font-size: var(--fs-label); font-weight: 500; line-height: 1.4; text-align: left; cursor: pointer; }
  .due button { pointer-events: auto; }
  span { padding: 6px 12px; white-space: nowrap; }
  .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .stay { background: var(--c-cream); color: var(--c-ink); }
  button:hover .stay { background: var(--c-orange); }
  .line { height: 8px; margin-left: calc(-1 * var(--gutter)); background: var(--c-ink); border-top: 1px solid var(--c-cream); }
  .line i { display: block; height: 100%; background: var(--c-cream); transform: scaleX(0); transform-origin: 0 0; }
  @media (pointer: coarse) { span { padding-block: 12px; } }
  @media print { .next { display: none; } }
</style>
