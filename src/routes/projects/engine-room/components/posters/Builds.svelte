<script lang="ts">
  // It builds it: a yard with one brick for every idea I said yes to, stacked
  // where that idea has got to. What it's building now is up on the crane.
  import Key from '$lib/components/now/Key.svelte';
  import { plural } from '$lib/now/maths';
  import type { HandoffState } from '$lib/selfimprove/handoff';
  import type { GateName } from '$lib/codegraph/gates';
  import { GATE_COPY, LANE_COPY } from '../../lib/build';
  import { yard } from '../../lib/paint/crane';
  import Living from '../art/Living.svelte';
  import Beat from './Beat.svelte';

  interface Props {
    /** How many are in each lane. Null when the database isn't answering. */
    lanes: Partial<Record<HandoffState, number>> | null;
    asked: number | null;
    gates: readonly string[];
  }
  let { lanes, asked, gates }: Props = $props();

  const yardOf = $derived((Object.keys(LANE_COPY) as HandoffState[]).map((id) => ({ id, name: LANE_COPY[id], n: lanes ? lanes[id] ?? 0 : null })));
</script>

<Beat is="build" ground="orange" shape="floor" value={asked}>
  {#snippet key()}<Key colour="ink" w={24} h={11}>One brick, one idea</Key><Key colour="paper" w={24} h={11}>Being built now</Key>{/snippet}
  {#snippet counts()}{plural(asked, 'idea')} I have said yes to, stacked where {asked === 1 ? 'it has' : 'they have'} got to.{/snippet}
  {#snippet more()}To ship, each has to pass {gates.map((g) => GATE_COPY[g as GateName] ?? g).join(', ').replace(/, ([^,]*)$/, ' and $1')}.{/snippet}
  {#snippet art()}
    <div class="yard" data-cut-from="er-ball">
      <Living painting={yard} data={{ lanes: yardOf, lifting: 'building' }} says={lanes ? `A builder's yard with a crane. ${yardOf.map((y) => `${y.name}: ${y.n}`).join('. ')}.` : 'An empty yard. The count isn’t answering.'} />
    </div>
  {/snippet}
</Beat>

<style>
  .yard { position: absolute; inset: 0; }
</style>
