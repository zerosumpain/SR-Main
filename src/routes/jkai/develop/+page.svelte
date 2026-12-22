<script lang="ts">
  // Develop: ask for a change to this site, then see what wants John and what
  // is being built. The rail holds the build loop's rooms; the archive is the
  // one tab that lives in this page, and its address (?tab=archive) is linked
  // from the build console.
  //
  // Inside `SrScope` so the design system's inputs and buttons apply, but not
  // themed by it: jkai has its own day and night, set by the /jkai layout.
  import { onMount } from 'svelte';
  import { invalidate, replaceState } from '$app/navigation';
  import { page } from '$app/state';
  import DevelopArchive from '$lib/components/builds/DevelopArchive.svelte';
  import DevelopForm from '$lib/components/builds/DevelopForm.svelte';
  import DevelopList from '$lib/components/builds/DevelopList.svelte';
  import OutcomeList from '$lib/components/jkai/daydream/flow/OutcomeList.svelte';
  import DaydreamShell from '$lib/components/jkai/daydream/hub/DaydreamShell.svelte';
  import type { ShellTab } from '$lib/components/jkai/daydream/hub/types';
  import SrScope from '$lib/components/sr/SrScope.svelte';
  import { developRooms } from '$lib/builds/develop-nav';
  import { developSentence, type DaydreamBuilds } from '$lib/builds/develop-rows';

  let { data } = $props();

  const waiting = $derived(data.features.filter((r) => r.group === 'waiting').length);
  const building = $derived(data.features.some((r) => r.group === 'underway'));

  let tab = $state<'features' | 'archive'>(page.url.searchParams.get('tab') === 'archive' ? 'archive' : 'features');
  function openTab(id: string) {
    tab = id === 'archive' ? 'archive' : 'features';
    const url = new URL(page.url);
    if (tab === 'archive') url.searchParams.set('tab', 'archive');
    else url.searchParams.delete('tab');
    replaceState(url, {});
  }
  const tabs = $derived<ShellTab[]>([
    { id: 'features', label: 'Builds', count: data.member ? 0 : waiting, tone: 'action' },
    { id: 'archive', label: 'Archive' },
    ...developRooms(),
  ]);

  // Arrives after the page, and is kept while a refresh fetches it again.
  let daydream = $state<DaydreamBuilds | null>(null);
  $effect(() => {
    let current = true;
    void Promise.resolve(data.daydream).then((v) => { if (current && v) daydream = v; });
    return () => { current = false; };
  });

  // Asks again when he comes back to the tab, and every 20 seconds while
  // something is being built. Never while nobody is looking.
  const refresh = () => { if (document.visibilityState === 'visible') void invalidate('jkai:develop'); };
  onMount(() => {
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  });
  $effect(() => {
    if (!building) return;
    const timer = setInterval(refresh, 20_000);
    return () => clearInterval(timer);
  });
</script>

<svelte:head><title>Develop · jkai</title></svelte:head>

<SrScope themed={false} type="workbench">
  <DaydreamShell
    path="/jkai/develop"
    kicker="jkai · Changes to this site"
    title={['Develop']}
    compactCover
    standfirst={developSentence(data.features, data.member)}
    {tabs}
    active={tab}
    ontab={openTab}
    footer={['strangeramblings.com/jkai/develop', data.member ? 'Look, but not change' : 'Only you can start a build']}
  >
    {#if tab === 'archive'}
      <section class="band">
        <div class="inner"><DevelopArchive rows={data.archive} lanes={data.lanes} member={data.member} /></div>
      </section>
    {:else}
      {#if !data.member}
        <section class="band">
          <div class="inner"><DevelopForm /></div>
        </section>
      {/if}
      <section class="band">
        <div class="inner"><DevelopList rows={data.features} member={data.member} /></div>
      </section>
      {#if !data.member && daydream && (daydream.built.length || daydream.open)}
        <section class="band">
          <div class="inner">
            <div class="dream">
              <h2>Built because of a daydream</h2>
              <a href="/jkai/daydreams/impact">What came of it</a>
            </div>
            {#if daydream.built.length}<OutcomeList list={daydream.built.slice(0, 4)} />{/if}
            {#if daydream.open}
              <p class="open">
                {daydream.built.length ? '' : 'Nothing has shipped yet. '}{daydream.open}
                {daydream.open === 1 ? 'more idea is' : 'more ideas are'} on <a href="/jkai/develop/backlog">the backlog</a>.
              </p>
            {/if}
          </div>
        </section>
      {/if}
    {/if}
  </DaydreamShell>
</SrScope>

<style>
  .band {
    --band-y-section: 28px;
  }
  .dream {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 6px 20px;
    margin-bottom: 12px;
  }
  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
  }
  .dream a,
  .open a {
    color: inherit;
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 4px;
  }
  .dream a:hover,
  .open a:hover {
    color: var(--accent-text);
  }
  .dream a:focus-visible,
  .open a:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .open {
    margin: 14px 0 0;
    color: var(--text-secondary);
  }
</style>
