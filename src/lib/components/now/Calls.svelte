<script lang="ts">
  // Yesterday's calls to AI models, the number made out of that many marks.
  // The figure is in the sentence as well, for a reader who cannot see the
  // drawing; without JavaScript it is simply set large.
  import { MARK_CAP, marks } from '$lib/now/marks';
  import { eachWords, full, plural, tally } from '$lib/now/maths';
  import { useStage } from '$lib/now/stage.svelte';
  import Drawing from './Drawing.svelte';
  import Fact from './Fact.svelte';
  import Figure from './Figure.svelte';
  import Key from './Key.svelte';
  import Poster from './Poster.svelte';

  let { calls }: { calls: { yesterday: number; week: number } | null } = $props();

  const stage = useStage();
  const n = $derived(calls?.yesterday ?? 0);
  const { per } = $derived(tally(n, MARK_CAP));
  /** How far apart they were, on average, over the whole of yesterday. */
  const gap = $derived.by(() => {
    if (n < 2) return null;
    const s = Math.round(86_400 / n);
    const [min, sec] = [Math.floor(s / 60), s % 60];
    if (s < 1) return 'one more often than every second';
    if (min >= 90) return `one every ${Math.round(min / 60)} hours`;
    return `one every ${[min && `${min} ${plural(min, 'minute')}`, sec && `${sec} ${plural(sec, 'second')}`].filter(Boolean).join(' ')}`;
  });
</script>

<Poster id="calls" ground="ink" label="Calls to AI models, yesterday" tall={false} quiet={calls ? null : "I don't know how many calls there were, so I won't draw any."}>
  {#snippet key()}{#if n}<Key colour="mark" w={18} h={8} turn={-45}>{eachWords('mark', per, 'call', 'calls')}</Key>{/if}{/snippet}
  <div class="marks" data-cut-from data-cut-to="number">
    {#if stage?.live}<Drawing painting={marks} data={n} touch />{:else}<Figure value={n} hero />{/if}
  </div>
  <div class="foot">
    {#if n}
      <p class="say"><b>{full(n)}</b> {plural(n, 'time')} yesterday the site asked a model something, and this number is made out of {n === 1 ? 'that one call' : per === 1 ? 'every one of them' : 'them all'}. {#if gap}They light up ten marks a second. Yesterday they came {gap}, on average.{/if}</p>
    {:else}
      <p class="say">The site did not ask a model anything yesterday. It must have known it all already.</p>
    {/if}
    <Fact value={calls?.week}>{plural(calls?.week, 'call')} in the week to midnight{(calls?.week ?? 0) >= 14 ? `, or about ${full(Math.round((calls?.week ?? 0) / 7))} a day` : ''}</Fact>
  </div>
</Poster>

<style>
  .marks { --hero-max: min(30rem, 60svh); height: max(clamp(260px, 38cqi, 600px), calc(100svh - 332px)); }
  .foot { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: 20px 60px; }
  .say { flex: 2 1 520px; }
  .say b { font-weight: 700; }
  .foot :global(.fact) { flex: 1 1 260px; }
  @media (max-width: 820px) {
    .marks { height: 56cqi; }
    .foot > :global(*) { flex-basis: 100%; }
  }
</style>
