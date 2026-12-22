<script lang="ts" generics="D, L">
  // Living — a Painting on the front page's clock that notices the reader anywhere on its
  // poster, not only over the drawing itself: the pointer is handed on to it. The words for a
  // screen reader are `says`, because a canvas has none, and they are what is shown instead
  // of it when there is no JavaScript to draw with.
  import Drawing from '$lib/components/now/Drawing.svelte';
  import type { Painting } from '$lib/now/clock';

  interface Props { painting: Painting<D, L>; data: D; says: string }
  let { painting, data, says }: Props = $props();

  function notice(el: HTMLElement) {
    const poster = el.closest('.poster');
    const canvas = el.querySelector('.drawing');
    if (!poster || !canvas) return;
    const pass = (e: Event) => {
      // Its own events reach it anyway.
      if (canvas.contains(e.target as Node)) return;
      const { clientX, clientY } = e as PointerEvent;
      canvas.dispatchEvent(new PointerEvent(e.type === 'pointerleave' ? 'pointerleave' : 'pointermove', { clientX, clientY }));
    };
    for (const t of ['pointermove', 'pointerdown', 'pointerleave']) poster.addEventListener(t, pass);
    return () => { for (const t of ['pointermove', 'pointerdown', 'pointerleave']) poster.removeEventListener(t, pass); };
  }
</script>

<div class="living" role="img" aria-label={says} {@attach notice}><Drawing {painting} {data} touch /><p class="sub instead">{says}</p></div>

<style>
  .living { position: relative; width: 100%; height: 100%; min-height: inherit; }
  .instead { display: none; }
  @media (scripting: none) { .instead { display: block; position: absolute; inset: auto 0 0; padding: 16px var(--gutter); } }
</style>
