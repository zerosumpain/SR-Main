<script lang="ts">
  // One look at a glance: a column for each thing, as tall as its score, in the
  // colours of what weighed. What was kept has a cap on it.
  import { WEIGHT, type Thing } from '$lib/daydream/engine';
  let { things }: { things: Thing[] } = $props();
  const kept = $derived(things.filter((t) => t.came === 'note').length);
</script>

<div class="sky" role="img" aria-label="{things.length} things weighed, scoring {things.map((t) => t.score).join(', ')}. {kept} kept.">
  {#each things as t (t.id)}
    <span class="col" class:kept={t.came === 'note'} title="{t.title} {t.score}">
      {#if t.came === 'note'}<b>Kept</b>{/if}
      <em>{t.score}</em>
      {#each [...t.segs].reverse() as s (s.weight)}<i style="height: calc({s.points} * var(--u)); background: {WEIGHT[s.weight].paint}"></i>{/each}
    </span>
  {/each}
</div>

<style>
  .sky { --u: var(--sky-u, 1.7px); display: flex; align-items: flex-end; gap: 6px; min-height: calc(100 * var(--u) + 44px); border-bottom: 4px solid var(--c-ink); }
  .col { display: flex; flex: 1 1 0; flex-direction: column; justify-content: flex-end; min-width: 0; max-width: 84px; }
  i { display: block; border-top: 2px solid var(--c-paper); }
  em { padding-bottom: 3px; font: 700 var(--fs-label) / 1.2 var(--font-body); font-style: normal; text-align: center; color: var(--c-ink); }
  b { padding: 2px 0; background: var(--c-ink); color: var(--c-paper); font: 700 var(--fs-label-xs) / 1.3 var(--font-body); text-align: center; }
</style>
