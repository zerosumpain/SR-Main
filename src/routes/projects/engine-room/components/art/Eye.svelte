<script lang="ts">
  // The eye: Daydream's own mark, on the overview, on its hub and behind its door. Its iris
  // is the day it thinks in, one wedge for every question its cadence has room for between
  // waking and sleeping, and the wedges turn orange as the day goes. It looks at the reader's
  // pointer, and outside its hours it is asleep. Drawn in lib/paint/eye.
  import { onMount } from 'svelte';
  import { eye } from '../../lib/paint/eye';
  import Living from './Living.svelte';
  import { asleepAt, londonMinute, slotsDone, slotsIn, type Hours } from '../../lib/day';

  interface Props { cadence: number; hours: Hours; /** On a poster with a cut: the glint is what opens. */ cut?: boolean; /** Behind a door, no bigger than a hand. */ tiny?: boolean }
  let { cadence, hours, cut = false, tiny = false }: Props = $props();

  const slots = $derived(slotsIn(cadence, hours));
  /** Known only in the browser: the server's page is cached. */
  let minute = $state<number | null>(null);
  onMount(() => {
    const look = () => (minute = londonMinute());
    look();
    const id = setInterval(look, 60_000);
    return () => clearInterval(id);
  });
  const done = $derived(minute === null ? 0 : slotsDone(minute, cadence, hours));
  const asleep = $derived(minute !== null && asleepAt(minute, hours));

  const times = $derived(Array.from({ length: slots }, (_, i) => {
    const at = hours.start * 60 + i * cadence;
    return `${Math.floor(at / 60)}:${String(at % 60).padStart(2, '0')}`;
  }));
</script>

<div class="eye" class:tiny data-cut-from={cut ? '' : undefined}>
  <Living painting={eye} data={{ slots, done, asleep, times, tiny, cuts: cut }}
    says="An eye. Its iris is {slots} wedges, one for each question it has time for in a day.{minute === null ? '' : asleep ? ' It is asleep.' : ` ${done} of them have gone by.`}" />
</div>

<style>
  .eye { width: 100%; height: 100%; min-height: min(70cqi, 420px); }
  .tiny { min-height: 0; }
</style>
