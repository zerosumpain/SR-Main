<script lang="ts">
  // Everyone who came by in a day, standing in a crowd, and a sheet of paper
  // for each page they read. Past a few hundred, one figure stands for
  // several people and the key says so.
  import { crowd, crowdCap, SHEET_CAP, sheets } from '$lib/now/crowd';
  import { eachWords, full, plural, tally } from '$lib/now/maths';
  import Change from './Change.svelte';
  import Drawing from './Drawing.svelte';
  import Figure from './Figure.svelte';
  import Key from './Key.svelte';
  import Poster from './Poster.svelte';

  interface Props {
    /** The last 24 hours, the owner left out. */
    day: { views: number; visitors: number } | null;
    here: number | null;
  }
  let { day, here }: Props = $props();

  const visitors = $derived(day?.visitors ?? 0);
  const views = $derived(day?.views ?? 0);
  const waving = $derived(here === null ? 0 : Math.min(visitors, Math.max(1, here)));
  const people = $derived({ visitors, here: waving });
  // The figures change their unit sooner on a phone, so each layout has its own words.
  const wide = $derived(eachWords('figure', tally(visitors, crowdCap(false)).per, 'visitor', 'visitors'));
  const phone = $derived(eachWords('figure', tally(visitors, crowdCap(true)).per, 'visitor', 'visitors'));
</script>

<Poster id="crowd" ground="orange" label="Who came by, last 24 hours" quiet={day ? null : "The visitor counter is having a sit down. The crowd comes back when it does."}>
  {#snippet key()}
    {#if visitors}
      <Key colour="ink" round><span class="wide">{wide}.</span><span class="phone">{phone}.</span>{waving ? ' The pale ones waving are here now.' : ''}</Key>
    {/if}
  {/snippet}
  <div class="crowd">
    <div class="hero"><Figure value={visitors} hero /></div>
    <div class="words">
      {#if visitors}
        <p class="say">{plural(visitors, 'person', 'people')} came by, and read <b>{full(views)}</b> {plural(views, 'page')} between them.</p>
      {:else}
        <p class="say">Nobody in the last 24 hours, according to the counter. It runs a few minutes behind, so you may well be the first.</p>
      {/if}
      <p class="sub">I count on my own server, without cookies, every five minutes. My own signed-in visits are taken off.</p>
      {#if views}
        <div class="paper">
          <div class="unit">
            <Key colour="mark" w={10} h={13}>{eachWords('sheet', tally(views, SHEET_CAP).per, 'page read', 'pages read')}</Key>
            <Change value={views} say={(by) => (by > 0 ? `+${full(by)} ${plural(by, 'page')}` : null)} />
          </div>
          <div class="sheets" data-cut-part="sheets"><Drawing painting={sheets} data={views} /></div>
        </div>
      {/if}
    </div>
    <div class="people" data-cut-from data-cut-part="hats"><Drawing painting={crowd} data={people} touch /></div>
  </div>
</Poster>

<style>
  .crowd { --hero-fit: 60cqi; --hero-max: min(29rem, 46svh); flex: 1; display: flex; gap: 32px; min-height: max(660px, calc(100svh - 190px)); }
  .hero { flex: 1 1 0; min-width: 0; margin-top: -0.4rem; }
  .words { position: relative; z-index: 2; flex: none; width: min(34cqi, 480px); display: grid; align-content: start; gap: 14px; }
  .words b { font-weight: 700; }
  .paper { display: grid; gap: 8px; margin-top: 4px; }
  .unit { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .sheets { height: 132px; }
  .people { position: absolute; inset: auto 0 0; height: 54%; }
  .phone { display: none; }
  @media (max-width: 820px) {
    .crowd { --hero-fit: calc(100cqi - 2 * var(--pad)); --hero-max: 14rem; flex-direction: column; gap: 14px; min-height: 0; padding-bottom: 540px; }
    .hero { flex: none; margin: 0; }
    .words { width: auto; }
    .people { height: 545px; }
    .wide { display: none; }
    .phone { display: inline; }
  }
</style>
