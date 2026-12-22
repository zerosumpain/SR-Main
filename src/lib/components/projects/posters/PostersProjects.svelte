<script lang="ts">
  // /projects as a wall of posters, hung as the front page and the Engine Room
  // are ($lib/components/now/Posters): a cover with a toy block for every
  // project, then a poster for each family with a tile for each. Which block is
  // which, and how the next poster comes out of it, is in ./posters and ./cuts.
  // It scrolls as an ordinary page (John, 2026-12-22); the cuts are for whoever
  // turns them on (./ScrollEffects). The drawings move either way.
  import Posters from '$lib/components/now/Posters.svelte';
  import type { ProjectsViewProps } from '$lib/projects/views';
  import Cover from './Cover.svelte';
  import { WALL } from './cuts';
  import FamilyPoster from './FamilyPoster.svelte';
  import { FAMILIES } from './posters';

  let { hand, agent, showAgent, owner, controls, switcher }: ProjectsViewProps = $props();
  const all = $derived([...hand, ...agent]);
  const hung = $derived(
    FAMILIES.map((family) => ({ family, entries: all.filter((e) => e.family === family.id) })).filter((h) => h.entries.length || (h.family.id === 'agent' && showAgent)),
  );
</script>

<Posters cuts={WALL} plain>
  <Cover entries={all} families={hung.filter((h) => h.entries.length).map((h) => ({ family: h.family, count: h.entries.length }))} {switcher} />
  {#each hung as h, i (h.family.id)}
    <FamilyPoster family={h.family} entries={h.entries} next={hung[i + 1]?.family ?? null} {owner} {controls} />
  {/each}
</Posters>
