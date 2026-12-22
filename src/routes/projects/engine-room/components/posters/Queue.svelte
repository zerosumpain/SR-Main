<script lang="ts">
  // One queue: everywhere an idea can come from, stood in line for the night shift. One
  // figure for each source the backlog knows, in the order it lists them, and I'm the first.
  import Key from '$lib/components/now/Key.svelte';
  import type { IdeaSource } from '$lib/selfimprove/board';
  import { SOURCE_COPY } from '../../lib/build';
  import { queue } from '../../lib/paint/queue';
  import Living from '../art/Living.svelte';
  import Beat from './Beat.svelte';

  /** Every source, from facts, and how many ideas have been taken as far as a build. */
  let { sources, deliveries }: { sources: readonly string[]; deliveries: number | null } = $props();
  const people = $derived(sources.map((id) => ({ id, says: SOURCE_COPY[id as IdeaSource] ?? id })));
</script>

<Beat is="queue" ground="olive" shape="floor" value={sources.length}>
  {#snippet key()}<Key colour="cream" w={12} h={18}>One figure, one place ideas come from</Key><Key colour="orange" w={12} h={18}>Me</Key>{/snippet}
  {#snippet counts()}ways into one queue.{#if deliveries !== null}{' '}{deliveries} {deliveries === 1 ? 'idea has' : 'ideas have'} got as far as a brief.{/if}{/snippet}
  {#snippet art()}
    <div class="line" data-cut-from="er-door">
      <Living painting={queue} data={{ people }} says="A queue of {sources.length} odd figures at a lit door at night, each with an idea in its hand. They are: {people.map((s) => s.says).join('; ')}." />
    </div>
  {/snippet}
</Beat>

<style>
  .line { position: absolute; inset: 0; }
</style>
