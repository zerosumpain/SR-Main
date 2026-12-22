<script lang="ts">
  // Stops everything on the page that moves, and starts it again. Not there
  // without JavaScript, when nothing moves anyway.
  import { useStage } from '$lib/now/stage.svelte';
  const stage = useStage();
</script>

{#if stage}
  <button type="button" class="hold" data-rambler-cue="hold" data-held={stage.held ? '' : undefined} hidden={!stage.live} onclick={() => stage.hold(!stage.held)}>
    <i aria-hidden="true" class:play={stage.held}></i>{stage.held ? 'Let it move' : 'Hold still'}
  </button>
{/if}

<style>
  .hold { display: inline-flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 16px; border: 2px solid var(--p-text); border-radius: 0; background: none; color: var(--p-text); font-family: var(--font-mono); font-size: var(--fs-label); font-weight: 500; cursor: pointer; }
  .hold[hidden] { display: none; }
  .hold:hover { background: var(--p-text); color: var(--p-ground); }
  i { width: 11px; height: 12px; border-inline: 4px solid currentColor; }
  .play { width: 11px; background: currentColor; border: 0; clip-path: polygon(0 0, 100% 50%, 0 100%); }
</style>
