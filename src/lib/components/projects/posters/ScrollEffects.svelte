<script lang="ts">
  // Turns the wall's scroll effects on and off, and keeps the choice in this
  // browser. They are off until asked for: then the page simply scrolls. Not
  // there without JavaScript, or where the wall could not show them anyway.
  import { onMount } from 'svelte';
  import { useStage } from '$lib/now/stage.svelte';

  const KEY = 'sr_projects_scroll';
  const stage = useStage();
  const on = $derived(!!stage && stage.cutting && !stage.held);

  onMount(() => {
    // Storage can be shut off, and then the page is as it comes.
    try {
      if (localStorage.getItem(KEY) === 'effects') void stage?.cut(true);
    } catch {}
  });

  function turn(): void {
    const to = !on;
    void stage?.cut(to);
    try {
      if (to) localStorage.setItem(KEY, 'effects');
      else localStorage.removeItem(KEY);
    } catch {}
  }
</script>

{#if stage}
  <button type="button" class="fx" aria-pressed={on} hidden={!stage.live} onclick={turn}>
    <i aria-hidden="true"></i>Scroll effects
  </button>
{/if}

<style>
  .fx { display: inline-flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 16px; border: 2px solid var(--p-text); border-radius: 0; background: none; color: var(--p-text); font-family: var(--font-mono); font-size: var(--fs-label); font-weight: 500; cursor: pointer; }
  .fx[hidden] { display: none; }
  @media (hover: hover) { .fx:hover { background: var(--p-text); color: var(--p-ground); } }
  /* A square switch: its block is on the left when off, and on the right and lit when on. */
  i { position: relative; width: 26px; height: 14px; border: 2px solid currentColor; }
  i::after { content: ''; position: absolute; inset: 2px auto 2px 2px; width: 8px; background: currentColor; transition: transform 0.2s; }
  .fx[aria-pressed='true'] i { background: var(--p-mark); }
  .fx[aria-pressed='true'] i::after { transform: translateX(10px); }
  /* The wall never cuts for someone who asked for less motion, or in a very short window ($lib/now/stack). */
  @media (prefers-reduced-motion: reduce), (max-height: 479px) { .fx { display: none; } }
</style>
