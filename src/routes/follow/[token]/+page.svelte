<script lang="ts">
  import { onMount } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import FollowMap from '$lib/components/home/FollowMap.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const km = (m: number) => (m < 10_000 ? (m / 1000).toFixed(1) : String(Math.round(m / 1000)));
  const fraction = $derived(data.alongM != null && data.totalM > 0 ? Math.min(1, data.alongM / data.totalM) : 0);
  const timeLeft = $derived.by(() => {
    if (data.timeLeftS == null || data.offRoute) return null;
    const m = Math.round(data.timeLeftS / 60);
    return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
  });
  const seen = $derived.by(() => {
    if (!data.lastFixAt) return 'waiting for the first position';
    const t = new Date(data.lastFixAt);
    return `position at ${t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  });

  const kmText = (m: number | null | undefined) => (m != null ? `${km(m)}` : '—');
  const summary = $derived([
    { label: 'Done', value: kmText(data.alongM), unit: data.alongM != null ? 'km' : null },
    { label: 'Left', value: kmText(data.remainingM ?? data.totalM), unit: 'km' },
    { label: 'Time left', value: timeLeft ?? '—', tone: 'lit' as const },
  ]);

  // Every 15 s — the rate the walker's phone sends at. A link that has ended
  // turns into the 404 page on the next refresh, which is the point.
  onMount(() => {
    const timer = setInterval(() => void invalidateAll(), 15_000);
    return () => clearInterval(timer);
  });
</script>

<svelte:head>
  <title>{data.name} · {data.routeName}</title>
  <meta name="robots" content="noindex, nofollow" />
</svelte:head>

<!-- A live map view: a WORKBENCH (decision 1). Public by token, so there is
     no "one level up" to offer a reader with no account. -->
<PageFrame type="workbench" path="/follow" navBack={false} footer={['strangeramblings.com/follow', 'Live while the walk lasts']}>
  {#snippet head()}
    <TitleBand kicker="Live" title={[`${data.name} is on ${data.routeName}`]} strap="{seen}. This page updates itself and stops working when the walk ends." {summary} />
  {/snippet}

  <section class="band tight">
    <div class="inner">
      <FollowMap route={data.route} position={data.position} label="{data.name}'s position on {data.routeName}" />
      <div class="bar" role="progressbar" aria-label="How far along the route" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(fraction * 100)}>
        <span style:width="{Math.max(2, fraction * 100)}%"></span>
      </div>
      {#if data.offRoute}
        <p class="note warn">Off the route — about {Math.round((data.offRouteM ?? 0) / 10) * 10} m from the line.</p>
      {/if}
    </div>
  </section>
</PageFrame>

<style>
  .bar {
    height: 6px;
    margin-top: 12px;
    background: var(--line-hair);
    border-radius: 0;
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    background: var(--accent);
  }
</style>
