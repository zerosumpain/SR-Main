<script lang="ts">
  // One run, laid out as one trip is: a rail that opens on a sentence, and one
  // view at a time beside it, named in the address. The page keys this on the
  // run's id, so nothing held here can outlive the run it was read from.
  import { onMount, tick, untrack } from 'svelte';
  import { afterNavigate, invalidateAll, pushState } from '$app/navigation';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import { recipeFor } from '$lib/research/kinds';
  import type { RunView } from '$lib/research/view.server';
  import Answer from './Answer.svelte';
  import Connections from './Connections.svelte';
  import { keepNew, nothingSeen, pollMs, streams } from '$lib/research/words/run';
  import Made from './Made.svelte';
  import News from './News.svelte';
  import Rail from './Rail.svelte';
  import Ran from './Ran.svelte';
  import SourcePanel from './SourcePanel.svelte';
  import Sources from './Sources.svelte';
  import { RunStream } from './stream.svelte';
  import Studio from './Studio.svelte';
  import TakeAway from './TakeAway.svelte';
  import { runViewOf, type PageExtras, type RunViewId, type ViewProps } from './view';

  let { data }: { data: { run: RunView; owner: boolean; page: PageExtras; initialView: RunViewId } } = $props();

  const seen = nothingSeen();
  const run = $derived(keepNew(data.run, seen));
  const QUICK: Record<string, string> = { instant: 'Quick answer', scan: 'Scan', brief: 'Brief' };
  const label = $derived(run.engine === 'steps' ? `${recipeFor(run.kind).label}${run.mode === 'standing' ? ', keeps looking' : ''}` : (QUICK[run.depth] ?? 'Earlier run'));

  let view = $state<RunViewId>(untrack(() => data.initialView));
  let main = $state<HTMLElement | null>(null);
  let answer = $state<ReturnType<typeof Answer>>();

  function go(v: RunViewId, anchor?: string) {
    if (v !== view) pushState(v === 'answer' ? '?' : `?view=${v}`, {});
    view = v;
    void tick().then(async () => {
      if (anchor) {
        answer?.reveal(anchor);
        await tick();
      }
      const target = anchor ? document.getElementById(anchor) : main?.querySelector<HTMLElement>('h2');
      if (anchor) target?.scrollIntoView({ block: 'start' });
      else if (main && (main.getBoundingClientRect().top < 0 || window.innerWidth <= 980)) main.scrollIntoView({ block: 'start' });
      target?.focus({ preventScroll: true });
    });
  }
  // Back, forward and links that name a view: the address says where.
  const fromAddress = () => (view = runViewOf(new URLSearchParams(location.search).get('view')));
  afterNavigate(({ type }) => {
    if (type !== 'enter') fromAddress();
  });

  const stream = new RunStream();
  const streaming = $derived(streams(run));
  $effect(() => {
    if (!streaming) return;
    return untrack(() => stream.open(data.run.id, () => void invalidateAll()));
  });

  const every = $derived(pollMs(run));
  $effect(() => {
    if (!every) return;
    let reading = false;
    const t = setInterval(async () => {
      if (reading || document.visibilityState !== 'visible') return;
      reading = true;
      await invalidateAll().finally(() => (reading = false));
    }, every);
    return () => clearInterval(t);
  });
  // Coming back to the tab: what arrived meanwhile, at once.
  onMount(() => {
    const back = () => document.visibilityState === 'visible' && data.run.live && void invalidateAll();
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  });

  let openNumber = $state<number | null>(null);
  const opened = $derived(run.sources.find((s) => s.number === openNumber) ?? null);
  let opener: HTMLElement | null = null;
  function openSource(number: number) {
    opener = document.activeElement as HTMLElement | null;
    openNumber = number;
  }
  function closeSource() {
    openNumber = null;
    opener?.focus();
  }

  const given: ViewProps = $derived({ run, owner: data.owner, page: data.page, live: stream, go, refresh: invalidateAll, openSource });
</script>

<svelte:window onpopstate={fromAddress} />
<svelte:head><title>{run.topic} — Research</title></svelte:head>

<PageFrame type="workbench" path="/research/{run.id}" footer={['strangeramblings.com/research', label]}>
  {#snippet head()}
    <div class="run-title">
      <TitleBand kicker="Research · {label}" title={[run.topic]} />
    </div>
  {/snippet}

  <section class="band run-band">
    <div class="inner studio sr-grid" data-kind="split" data-ratio="rail">
      <div class="rail"><Rail {...given} {view} /></div>
      <div class="main" bind:this={main}>
        {#if view === 'answer'}<Answer {...given} bind:this={answer} />
        {:else if view === 'new'}<News {...given} />
        {:else if view === 'sources'}<Sources {...given} />
        {:else if view === 'connections'}<Connections {...given} />
        {:else if view === 'studio'}<Studio {...given} />
        {:else if view === 'made'}<Made {...given} /><TakeAway {...given} />
        {:else}<Ran {...given} />{/if}
      </div>
    </div>
  </section>

  {#if opened}
    {#key opened.id}
      <SourcePanel runId={run.id} sourceId={opened.id} number={opened.number} title={opened.title} owner={data.owner} onclose={closeSource} />
    {/key}
  {/if}
</PageFrame>

<style>
  /* A question is a sentence, not a two-word headline. */
  .run-title :global(.tb-title) { font-size: var(--fs-display-sm); overflow-wrap: anywhere; }
  .run-band { padding-top: 24px; padding-bottom: 96px; }
  .studio { --split-aside: 280px; gap: 36px; align-items: start; }
  .rail { position: sticky; top: calc(var(--site-nav-height, 48px) + 16px); max-height: calc(100dvh - var(--site-nav-height, 48px) - 32px); overflow-y: auto; min-width: 0; }
  .main { min-width: 0; scroll-margin-top: calc(var(--site-nav-height, 48px) + 16px); }
  /* On a phone the answer comes before the box and the controls. */
  @media (max-width: 980px) {
    .studio { display: flex; flex-direction: column; align-items: stretch; gap: 20px; }
    .rail { display: contents; }
  }
</style>
