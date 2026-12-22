<script lang="ts">
  // It notices: the eye, and how many questions a day it has time for.
  import Key from '$lib/components/now/Key.svelte';
  import { slotsIn, type Hours } from '../../lib/day';
  import Eye from '../art/Eye.svelte';
  import Beat from './Beat.svelte';

  interface Props {
    cadence: number;
    hours: Hours;
    /** The next question on the real schedule. */
    question: { channel: string; outcome: string } | null;
  }
  let { cadence, hours, question }: Props = $props();
</script>

<Beat is="notice" ground="petrol" value={slotsIn(cadence, hours)}>
  {#snippet key()}<Key colour="orange" w={16} h={16}>One wedge, one question. Orange once today’s should have been asked</Key>{/snippet}
  {#snippet counts()}questions a day at most: one every {cadence} minutes, from {hours.start}:00 until {hours.end}:00. Then it shuts.{/snippet}
  {#snippet more()}{#if question}Next it starts from <b>{question.channel.toLowerCase()}</b> and looks for: <b>{question.outcome.toLowerCase()}</b>.{/if}{/snippet}
  {#snippet art()}<Eye {cadence} {hours} cut />{/snippet}
</Beat>

<style>
  b { font-weight: 700; color: var(--p-text); }
</style>
