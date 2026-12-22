<script lang="ts">
  // What is happening right now: the site, the machines behind it, the news
  // coming in and me. A wall of posters, one figure each, in this order. Every
  // figure is an aggregate by the rules in $lib/now/now, and each poster is
  // handed only what it prints.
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
  import Read from '$lib/components/now/Read.svelte';
  import Released from '$lib/components/now/Released.svelte';
  import Sea from '$lib/components/now/Sea.svelte';
  import Valley from '$lib/components/now/Valley.svelte';
  import Walk from '$lib/components/now/Walk.svelte';
  import WeatherWindow from '$lib/components/now/WeatherWindow.svelte';
  import { plural } from '$lib/now/maths';
  import { readPulse } from '$lib/landing/sentence';
  import { NowLive } from '$lib/now/now-live.svelte';
  import type { NowVitals } from '$lib/now/vitals';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const live = new NowLive();
  const f = $derived(live.figures ?? data.figures);
  // Loaded once with the page and never polled: see the note on HeartSteps.
  let late = $state<NowVitals | null | undefined>();
  const vitals = $derived(data.vitalsNow === undefined ? late : data.vitalsNow);
  onMount(() => {
    void data.vitals.then((v) => (late = v));
    return live.start();
  });

  const updated = $derived(new Date(f.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }));
  const m = $derived(f.machines);
  // Judged once, by when the page was opened. A later poll must not make it go away.
  const pulse = $derived(readPulse(vitals, Date.parse(data.figures.at)));
  const releasedToday = $derived(data.releases?.days.at(-1)?.count);
  const index = $derived([
    { to: 'crowd', value: f.site.day?.visitors, says: 'came by in a day' },
    { to: 'news', value: f.news?.day, says: `${plural(f.news?.day, 'story', 'stories')} in a day` },
    { to: 'calls', value: m?.callsYesterday, says: `AI ${plural(m?.callsYesterday, 'call')} yesterday` },
    { to: 'cloth', value: m?.runsWeek, says: `${plural(m?.runsWeek, 'job')} run in a week` },
    { to: 'released', value: releasedToday, says: `${plural(releasedToday, 'release')} today` },
    { to: 'me', value: data.steps, says: `my ${plural(data.steps, 'step')} today` },
  ]);
</script>

<svelte:head>
  <title>Now — Strange Ramblings</title>
  <meta name="description" content="Live figures from a personal site: who is reading, what the agents are doing, the news coming in, and where I am." />
</svelte:head>

<PageFrame type="report" path="/now" footer={['strangeramblings.com/now', `Updated ${updated}`, 'Totals only, no names']}>
  <Posters>
    <Cover here={f.site.here} next={live.next} {index} />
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
  </Posters>
</PageFrame>
