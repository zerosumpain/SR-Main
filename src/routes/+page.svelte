<svelte:head>
  <title>Strange Ramblings</title>
  <meta name="description" content="The personal site of a data professional: built, tested and shipped by AI agents, and wired to the heartbeat of the person who runs it." />
  <meta property="og:title" content="Strange Ramblings" />
  <meta property="og:description" content="The personal site of a data professional: built, tested and shipped by AI agents, and wired to the heartbeat of the person who runs it." />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://strangeramblings.com" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="Strange Ramblings" />
  <meta name="twitter:description" content="The personal site of a data professional: built, tested and shipped by AI agents, and wired to the heartbeat of the person who runs it." />
</svelte:head>

<script lang="ts">
  // The front page: what is happening right now on the site, in the machines
  // behind it, in the news coming in and to me. A wall of posters, one figure
  // each, in this order, each one cut out of the last as the page is scrolled.
  // Every figure is an aggregate by the rules in $lib/now/now, and each poster
  // is handed only what it prints. Signed in, my desk comes before all of it.
  import { onMount } from 'svelte';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import Agents from '$lib/components/now/Agents.svelte';
  import Ask from '$lib/components/now/Ask.svelte';
  import Calls from '$lib/components/now/Calls.svelte';
  import Closing from '$lib/components/now/Closing.svelte';
  import Cloth from '$lib/components/now/Cloth.svelte';
  import Cover from '$lib/components/now/Cover.svelte';
  import Crowd from '$lib/components/now/Crowd.svelte';
  import Days from '$lib/components/now/Days.svelte';
  import FlapBoard from '$lib/components/now/FlapBoard.svelte';
  import HeartSteps from '$lib/components/now/HeartSteps.svelte';
  import NewsRecord from '$lib/components/now/NewsRecord.svelte';
  import Pipework from '$lib/components/now/Pipework.svelte';
  import Posters from '$lib/components/now/Posters.svelte';
  import Rail from '$lib/components/now/Rail.svelte';
  import Read from '$lib/components/now/Read.svelte';
  import Released from '$lib/components/now/Released.svelte';
  import Sea from '$lib/components/now/Sea.svelte';
  import Valley from '$lib/components/now/Valley.svelte';
  import Walk from '$lib/components/now/Walk.svelte';
  import WayOn from '$lib/components/now/WayOn.svelte';
  import WeatherWindow from '$lib/components/now/WeatherWindow.svelte';
  import { factsFrom } from '$lib/landing/ramblers/facts';
  import { loadRamblerPreference, rambler } from '$lib/landing/ramblers/visibility.svelte';
  import { CUTS } from '$lib/now/cuts';
  import { SLOW } from '$lib/now/cuts/tracks';
  import { NowLive } from '$lib/now/now-live.svelte';
  import { readPulse } from '$lib/now/pulse';
  import type { NowVitals } from '$lib/now/vitals';
  import { prefersReducedMotion } from 'svelte/motion';
  import type Errand from '$lib/components/landing/Errand.svelte';
  import type RailMan from '$lib/components/now/RailMan.svelte';
  import type Resident from '$lib/components/landing/Rambler.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const live = new NowLive();
  const f = $derived(live.figures ?? data.figures);
  // Loaded once with the page and never polled: see the note on HeartSteps.
  let late = $state<NowVitals | null | undefined>();
  const vitals = $derived(data.vitalsNow === undefined ? late : data.vitalsNow);
  onMount(() => {
    void data.vitals?.then((v) => (late = v));
    const { site, machines, news, built } = data.figures;
    // Not one source had answered when the page was sent. Ask again now, not in 30 seconds.
    return live.start({ immediately: site.here === null && !site.day && !machines && !news && !built });
  });

  // The rambler comes once the page is up and has a moment to spare, and not at
  // all to somebody who has tucked him in: he is company, not the page.
  let man = $state.raw<{ rail: typeof RailMan; doors: typeof Resident; run: typeof Errand } | null>(null);
  let settled = $state(false);
  onMount(() => {
    loadRamblerPreference();
    const ready = () => (settled = true);
    if (!('requestIdleCallback' in window)) {
      const t = setTimeout(ready, 600);
      return () => clearTimeout(t);
    }
    const id = requestIdleCallback(ready, { timeout: 2500 });
    return () => cancelIdleCallback(id);
  });
  $effect(() => {
    if (!settled || rambler.hidden || man) return;
    Promise.all([import('$lib/components/now/RailMan.svelte'), import('$lib/components/landing/Rambler.svelte'), import('$lib/components/landing/Errand.svelte')]).then(
      ([a, b, c]) => (man = { rail: a.default, doors: b.default, run: c.default }),
      () => {},
    );
  });

  const updated = $derived(new Date(f.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }));
  const m = $derived(f.machines);
  // Judged once, by when the page was opened. A later poll must not make it go away.
  const pulse = $derived(readPulse(vitals, Date.parse(data.figures.at)));

  // What the rambler may talk about: the same figures the page prints, read as he speaks.
  const ramblerFacts = () => factsFrom({ ...data, figures: f, vitals, bpm: pulse.state === 'fresh' ? pulse.bpm : null });
</script>

<PageFrame type="report" path="/">
  {#if data.Banner}<data.Banner summary={data.syncAttention ?? null} prs={data.mergeablePrs ?? null} />{/if}
  {#if data.desk && data.Desk}<data.Desk {...data.desk} />{/if}
  <Posters cuts={CUTS} pace={SLOW} onward>
    <Rail day={data.day} facts={ramblerFacts} Man={man?.rail} />
    <Cover tagline={data.tagline} here={f.site.here} next={live.next} />
    <Crowd day={f.site.day} here={f.site.here} />
    <Days days={f.site.daily} />
    <Read top={f.site.top} answering={f.site.month !== null} />
    <NewsRecord news={f.news} />
    <FlapBoard talked={f.news?.talked ?? null} />
    <Calls calls={m && { yesterday: m.callsYesterday, week: m.callsWeek }} />
    <Pipework week={m && { models: m.models, calls: m.callsWeek, tokens: m.tokensWeek }} />
    <Cloth runs={m && { week: m.runsWeek, jobs: m.workflows, clean: m.clean }} />
    <Ask dream={data.daydream} jkai={m && { steps: m.jkaiSteps, clean: m.jkaiClean }} />
    <Agents built={f.built} />
    <Sea lines={data.releases?.lines ?? null} tests={data.testLines} />
    <Released releases={data.releases} />
    <WeatherWindow {vitals} />
    <Walk km={data.health?.km ?? null} steps={data.health?.steps ?? null} />
    <HeartSteps {pulse} steps={data.steps} opened={data.figures.at} />
    {#if data.valley}<Valley valley={data.valley} />{/if}
    <Closing next={live.next} {updated} />
    <WayOn posts={data.posts} isOwner={data.isOwner} />
  </Posters>
</PageFrame>
<!-- On the wall he is on the rail. At the doors he gets off, and this is him. -->
{#if man}<man.doors day={data.day} facts={ramblerFacts} />{/if}
<!-- My own jkai lives in the bubble in the corner, and runs back to it when he has something to say. -->
{#if man && data.isOwner && !rambler.hidden && !prefersReducedMotion.current}<man.run />{/if}
