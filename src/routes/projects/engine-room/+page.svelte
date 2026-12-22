<script lang="ts">
  // The overview: a wall of posters like the front page's, each one cut out of the last as
  // the page is scrolled. A cover, the loop as five posters (it notices, I decide, ideas
  // join one queue, it builds one, it reaches my pocket), why the figures can be trusted,
  // and the three parts as doors.
  //
  // Every number comes from data.facts (imported from the feature code) or data.live (the
  // database, totals only). The words are lib/story.ts, with an engineering twin for each.
  import Layout from '$lib/components/sr/Layout.svelte';
  import Wall from './components/kit/Wall.svelte';
  import Builds from './components/posters/Builds.svelte';
  import Cover from './components/posters/Cover.svelte';
  import Decides from './components/posters/Decides.svelte';
  import Doors from './components/posters/Doors.svelte';
  import Notices from './components/posters/Notices.svelte';
  import Pocket from './components/posters/Pocket.svelte';
  import Queue from './components/posters/Queue.svelte';
  import Typed from './components/posters/Typed.svelte';
  import { APP } from './lib/app';
  import { OURS } from './lib/paint/cuts';

  let { data } = $props();
  const f = $derived(data.facts);
  const live = $derived(data.live);

  const next = $derived(f.daydream.upcoming[0]);
  const question = $derived(next ? {
    channel: f.daydream.channels.find((c) => c.id === next.channel)?.label ?? next.channel,
    outcome: f.daydream.outcomes.find((o) => o.id === next.outcome)?.label ?? next.outcome,
  } : null);
  const notes = $derived(live.daydream && { noticed: live.daydream.noticed, rated: live.daydream.rated, useful: live.daydream.funnel.useful });

  const figures = $derived({
    daydream: { value: live.daydream?.hitRate == null ? null : Math.round(live.daydream.hitRate * 100), unit: '%', label: 'of the notes I rated were useful' },
    build: { value: live.build?.lessons ?? null, label: 'lessons it has kept from its own builds' },
    app: { value: APP.tabs.length, label: 'tabs on the phone, and a watch app' },
  });
</script>
<svelte:head>
  <title>The Engine Room — Daydream, Build and the App</title>
  <meta name="description" content="A website that thinks about my life while I'm busy, builds the ideas I say yes to, and lives in my pocket. How the three unusual parts of strangeramblings.com work, with every figure read from the running code." />
</svelte:head>
<Layout>
  <Wall cuts={OURS}>
    <Cover />
    <Notices cadence={f.daydream.cadenceMinutes} hours={f.daydream.activeHours} {question} />
    <Decides {notes} days={f.daydream.impactWindowDays} />
    <Queue sources={f.build.ideaSources} deliveries={live.build?.deliveries ?? null} />
    <Builds lanes={live.build?.lanes ?? null} asked={live.build?.deliveries ?? null} gates={f.build.gates.filter((g) => g !== 'cmd' && g !== 'gate')} />
    <Pocket areas={f.app.nativeAreas} pairCodeMinutes={f.app.pairCodeMinutes} tabs={APP.tabs.length} targets={APP.targets.length} />
    <Typed />
    <Doors {figures} cadence={f.daydream.cadenceMinutes} hours={f.daydream.activeHours} />
  </Wall>
</Layout>
