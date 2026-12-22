<script lang="ts">
  // Beside a heading: how much of this page, and of the pages changes go to,
  // follows its settings, from the last time Check measured them. A page types
  // some sizes for itself, and a slider cannot move those.
  import { FAMILIES, type FamilyId } from '$lib/design/score';
  import { useStudio } from './studio.svelte';

  let { family }: { family: FamilyId } = $props();
  const studio = useStudio();
  const f = $derived(FAMILIES.find((x) => x.id === family)!);
  const now = $derived(studio.follows(family));
  const wide = $derived(studio.site ? 'the site' : studio.targetName.replace(/^All of/, 'all of'));
  const parts = $derived([now.here !== null ? `${now.here}% of the ${f.many} on this page` : '', now.all !== null && !studio.target?.exact ? `${now.all}%${now.here === null ? ` of the ${f.many}` : ''} on ${wide}` : ''].filter(Boolean));
</script>

{#if parts.length}
  <p title="The rest is set on the pages themselves, so this does not move it. Check outlines it.">Moves {parts.join(', ')}</p>
{/if}

<style>
  p {
    margin: 0 0 6px;
    font-size: var(--fs-label);
    line-height: 1.45;
    color: var(--text-secondary);
  }
</style>
