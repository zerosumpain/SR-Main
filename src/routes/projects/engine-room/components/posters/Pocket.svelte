<script lang="ts">
  // It reaches my pocket: the phone, half out of a pocket, and on its screen a door for every
  // address on the site that it may knock on. One colour for each part of the site.
  import Key from '$lib/components/now/Key.svelte';
  import { pocket } from '../../lib/paint/pocket';
  import Living from '../art/Living.svelte';
  import Beat from './Beat.svelte';

  interface Props {
    areas: readonly { area: string; endpoints: number }[];
    pairCodeMinutes: number;
    tabs: number;
    targets: number;
  }
  let { areas, pairCodeMinutes, tabs, targets }: Props = $props();

  const doors = $derived(areas.flatMap((a) => Array.from({ length: a.endpoints }, () => a.area)));
  const named = (a: string) => { const w = a.replace(/-/g, ' '); return w.charAt(0).toUpperCase() + w.slice(1); };
  const names = $derived(Object.fromEntries(areas.map((a) => [a.area, named(a.area)])));
</script>

<Beat is="pocket" ground="pale" value={doors.length}>
  {#snippet key()}<Key colour="orange" w={9} h={16}>One door, one address the phone may knock on</Key>{/snippet}
  {#snippet counts()}doorways, in {areas.length} parts of the site, and the phone has to be let in first. The code to pair one lasts {pairCodeMinutes} minutes.{/snippet}
  {#snippet more()}The app is {tabs} tabs in {targets} pieces.{/snippet}
  {#snippet art()}
    <div class="phone"><Living painting={pocket} data={{ doors, names }} says="A phone sticking out of a pocket. Its screen is {doors.length} small doors." /></div>
  {/snippet}
</Beat>

<style>
  /* Under its own key, and no nearer to it than the figure is. */
  .phone { height: 100%; box-sizing: border-box; padding-top: calc(var(--pad) + 44px); }
  @media (max-width: 820px) { .phone { height: 112vw; padding-top: 0; } }
</style>
