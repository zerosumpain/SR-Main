<script lang="ts">
  // ON THE WAY: everything between a yes and live. Pull requests, the ideas John
  // accepted in daydreams and the builds he asked for on Develop, as one list in
  // the order it wants him ($lib/releases/desk does the joining).
  //
  // The page only offers; the server decides. Every button posts what the page
  // saw (the head sha) and the endpoint reads GitHub or the queue again first.
  import { onMount } from 'svelte';
  import { invalidate } from '$app/navigation';
  import CoverBand from '$lib/components/sr/CoverBand.svelte';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import { full, plural } from '$lib/now/maths';
  import { QUIET_DAYS, stillLanding } from '$lib/releases/desk';
  import type { LoadedDesk } from '$lib/releases/desk.server';
  import { sendAct, type DeskAct } from './desk-act';
  import GoneRow from './GoneRow.svelte';
  import Quay from './Quay.svelte';
  import Rooms from './Rooms.svelte';
  import WorkRow from './WorkRow.svelte';

  let { desk }: { desk: LoadedDesk } = $props();

  const you = $derived(desk.work.filter((w) => w.group === 'you'));
  const moving = $derived(desk.work.filter((w) => w.group === 'moving'));
  const line = $derived(desk.work.filter((w) => w.group === 'line'));
  const quiet = $derived(desk.work.filter((w) => w.group === 'quiet'));
  const landing = $derived(desk.gone.filter((g) => stillLanding(g, Date.parse(desk.now))));

  const FIRST = 8;
  let allGone = $state(false);
  let busy = $state(false);
  let outcome = $state<{ ok: boolean; text: string; url?: string } | null>(null);

  const refresh = () => (document.visibilityState === 'visible' && !busy ? invalidate('releases:desk') : Promise.resolve());

  async function act(what: DeskAct): Promise<boolean> {
    busy = true;
    outcome = null;
    outcome = await sendAct(what);
    if (outcome.ok) await invalidate('releases:desk');
    busy = false;
    return outcome.ok;
  }

  // Looks again when he comes back to the tab, and every 30 seconds while checks
  // run or a merge has yet to go live. Never while nobody is looking.
  onMount(() => {
    const seen = () => void refresh();
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  });
  const watching = $derived(landing.length > 0 || moving.some((w) => w.bay === 'checking'));
  $effect(() => {
    if (!watching) return;
    const timer = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(timer);
  });

  const headline = $derived(!desk.github ? 'Pull requests could not be read, so this is not the whole of it.' : you.length ? `${full(you.length)} ${plural(you.length, 'thing needs', 'things need')} you.` : 'Nothing needs you.');
  const footer = $derived(['strangeramblings.com/releases/pulls', `Read at ${new Date(desk.now).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC`, 'Owner only']);
</script>

<PageFrame type="report" path="/releases/pulls" {footer}>
  {#snippet head()}
    <CoverBand
      kicker="Shipped, next"
      title={['On the way']}
      strap="{headline} Here are the pull requests from every repository, the ideas you said yes to and the builds you asked for."
      deck={[
        { label: 'Need you', value: full(you.length), sub: you.length ? you[0].step : 'all clear' },
        { label: 'Moving', value: full(moving.length), sub: 'being built or checked' },
        { label: 'In line', value: full(line.length), sub: 'for Claude Code' },
        { label: 'Landing', value: desk.github ? full(landing.length) : '—', sub: 'merged, not live yet' },
      ]}
    >
      <Quay work={desk.work} />
    </CoverBand>
  {/snippet}
  {#snippet nav()}<Rooms here="pulls" />{/snippet}

  <section class="band" aria-labelledby="you">
    <div class="inner">
      {#each desk.missing as m (m.what)}<p class="say bad" role="alert"><b>{m.what} could not be read.</b> {m.error}</p>{/each}
      <div aria-live="polite">
        {#if outcome}<p class="say" class:bad={!outcome.ok}>{outcome.text}{#if outcome.url}{' '}<a class="link" href={outcome.url} target="_blank" rel="noopener">On GitHub</a>{/if}</p>{/if}
      </div>
      <div class="top"><h2 id="you">Needs you <span>{you.length}</span></h2><a class="btn" href="/jkai/develop">Ask for a change</a></div>
      {#if you.length}
        <ul class="list">{#each you as work (work.key)}<WorkRow {work} now={desk.now} {busy} {act} />{/each}</ul>
      {:else}<p class="none">Nothing to test, merge or tidy up.</p>{/if}

      {#if moving.length}
        <div class="top"><h2>Moving <span>{moving.length}</span></h2></div>
        <ul class="list">{#each moving as work (work.key)}<WorkRow {work} now={desk.now} {busy} {act} />{/each}</ul>
      {/if}

      {#if line.length}
        <div class="top"><h2>In line <span>{line.length}</span></h2><p>Ask Claude Code to work the site queue</p></div>
        <ul class="list">{#each line as work (work.key)}<WorkRow {work} now={desk.now} {busy} {act} />{/each}</ul>
      {/if}

      {#if quiet.length || desk.quietBuilds}
        <details class="quiet">
          <summary><h2>Gone quiet <span>{quiet.length + desk.quietBuilds}</span></h2><span>Untouched for {QUIET_DAYS} days or more</span></summary>
          {#if quiet.length}<ul class="list">{#each quiet as work (work.key)}<WorkRow {work} now={desk.now} {busy} {act} />{/each}</ul>{/if}
          {#if desk.quietBuilds}<p class="none">{full(desk.quietBuilds)} {plural(desk.quietBuilds, 'build')} on <a class="link" href="/jkai/develop">Develop</a> {desk.quietBuilds === 1 ? 'has' : 'have'} stopped or not moved either.</p>{/if}
        </details>
      {/if}
    </div>
  </section>

  {#if desk.gone.length}
    <section class="band tint" aria-label="What was merged lately">
      <div class="inner">
        <SectionHead kicker="A / Merged lately" title={['Gone out,', 'and the way back']} strap="Merged is not live: each says whether its release has been seen. Rolling back opens a pull request that undoes it, and merging that here ships the old behaviour. It undoes code, not a database change." />
        <ul class="list">{#each allGone ? desk.gone : desk.gone.slice(0, FIRST) as gone (gone.pull.id)}<GoneRow {gone} now={desk.now} {busy} {act} />{/each}</ul>
        {#if desk.gone.length > FIRST}<button type="button" class="btn more" aria-expanded={allGone} onclick={() => (allGone = !allGone)}>{allGone ? 'Show fewer' : `Show all ${desk.gone.length}`}</button>{/if}
      </div>
    </section>
  {/if}
</PageFrame>

<style>
  .top { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 12px 20px; padding-bottom: 12px; border-bottom: 4px solid var(--text-primary); }
  .top:not(:first-of-type), .quiet { margin-top: clamp(36px, 4.4vw, 64px); }
  .top p { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  h2 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-title-section); line-height: 0.98; letter-spacing: var(--tracking-title); text-transform: none; }
  h2 span { color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .list { margin: 0; padding: 0; list-style: none; }
  .more { margin-top: 18px; }
  .none { margin: 16px 0 0; color: var(--text-secondary); }
  .say { margin: 0 0 20px; padding: 12px 16px; background: var(--surface-sunken); border-left: 6px solid var(--success); font-size: var(--fs-body-sm); overflow-wrap: anywhere; }
  .say.bad { border-color: var(--error); }
  .quiet summary { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 18px; padding-bottom: 12px; border-bottom: 4px solid var(--text-primary); cursor: pointer; list-style: none; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .quiet summary::-webkit-details-marker { display: none; }
  .quiet summary h2 { color: var(--text-primary); }
  .quiet summary::after { content: '+'; margin-left: auto; font-size: var(--fs-num-md); line-height: 1; color: var(--text-primary); }
  .quiet[open] summary::after { content: '−'; }
</style>
