<script lang="ts">
  // Trips. What is coming up, as coloured posters with how long there is to go,
  // and a way to start another; the start itself (one question at a time, down
  // a Line) opens in place, and is already open when nothing is ahead. Then the
  // trips already been, small.
  import { goto } from '$app/navigation';
  import { tick } from 'svelte';
  import { dayGround } from '$lib/components/trips/line/trip-line';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import { countWord, dateSpan, dayCount, splitTrips, tripName, whenFrom } from '$lib/components/trips/notes/notes';
  import GuidedStart from '$lib/components/trips/start/GuidedStart.svelte';

  let { data } = $props();

  const split = $derived(splitTrips(data.trips, data.today));
  let starting = $state(false);
  const showStart = $derived(starting || !split.ahead.length);
  let startEl = $state<HTMLElement | null>(null);
  function begin() {
    starting = true;
    void tick().then(() => {
      startEl?.scrollIntoView({ block: 'start' });
      (startEl?.querySelector('input') as HTMLElement | null)?.focus({ preventScroll: true });
    });
  }
  const HOW = [
    { ground: 'petrol', title: 'You say where', line: 'Four short questions. Anything in your notes, like flights, is found for you.' },
    { ground: 'olive', title: 'It reads up', line: 'Places, opening times, what to book and how far apart they are.' },
    { ground: 'pale', title: 'You choose', line: 'Two or three whole plans. Pick one, then change any part of any day.' },
  ] as const;

  let busy = $state(false);
  let message = $state<string | null>(null);
  let opening = $state('');

  // v2: a trip starts as a conversation — the opening message is the planner's first turn.
  async function start(e: SubmitEvent) {
    e.preventDefault();
    if (!opening.trim()) return;
    busy = true;
    message = null;
    try {
      const res = await fetch('/api/trips', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: opening }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        message = body.error ?? body.message ?? 'Could not start the trip.';
        return;
      }
      await goto(`/trips/${body.id}`);
    } finally {
      busy = false;
    }
  }
  function onOpeningKey(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      (e.currentTarget as HTMLTextAreaElement).form?.requestSubmit();
    }
  }

  const STATUS: Record<string, string> = { draft: 'Being planned', planned: 'Planned', active: 'Under way', done: 'Done' };
</script>

<svelte:head><title>Trips</title></svelte:head>

<PageFrame type="workbench" path="/trips" footer={['strangeramblings.com/trips', 'The planner reads up, lists what to book, works out the days', 'The owner only']}>
  {#snippet head()}
    <TitleBand kicker="Trips" title={['Where next?']} />
  {/snippet}

  {#if split.ahead.length}
    <section class="band" aria-labelledby="ahead-h">
      <div class="inner">
        <h2 id="ahead-h" class="dx-vh">Coming up</h2>
        <ul class="posters sr-grid" data-kind="tiles">
          {#each split.ahead as t, i (t.id)}
            {@const days = dayCount(t.startDate, t.endDate)}
            <li>
              <a class="poster" data-ground={dayGround(i)} href="/trips/{t.id}">
                <span class="when">{whenFrom(t.startDate, t.endDate, data.today)}</span>
                <span class="name">{tripName(t).name}</span>
                <span class="tail">{countWord(days)} {days === 1 ? 'day' : 'days'}, {dateSpan(t.startDate, t.endDate)}<br />{t.planVersion ? (STATUS[t.status] ?? t.status) : 'No plan yet'}</span>
              </a>
            </li>
          {/each}
          <li>
            <button class="poster new" type="button" aria-expanded={showStart} onclick={begin}>
              <span class="when">Somewhere new</span>
              <span class="name">Start a trip</span>
              <span class="tail">Four short questions</span>
            </button>
          </li>
        </ul>
      </div>
    </section>
  {/if}

  {#if showStart}
    <section class="band start" class:tint={split.ahead.length > 0} aria-labelledby="new-h" bind:this={startEl}>
      <div class="inner sr-grid" data-kind="split" data-ratio="lead">
        <div>
          <h2 id="new-h" class="dx-vh">Start a trip</h2>
          <GuidedStart family={data.family} />
          <details class="manual">
            <summary>Or say it in your own words</summary>
            <form onsubmit={start}>
              <label class="dx-vh" for="opening">Tell the planner about the trip</label>
              <textarea id="opening" class="text-input" rows="4" bind:value={opening} onkeydown={onOpeningKey} placeholder="Rome, 27 to 30 October, two of us, staying near Campo de’ Fiori. We want the Vatican, the Colosseum and good food."></textarea>
              <p class="go">
                <button class="btn" type="submit" disabled={busy || !opening.trim()}>{busy ? 'Starting…' : 'Plan it'}</button>
                {#if message}<span class="dx-err" role="alert">{message}</span>{/if}
              </p>
            </form>
          </details>
        </div>
        <ol class="how" aria-label="How it works">
          {#each HOW as h, i (h.title)}<li data-ground={h.ground}><span class="n" aria-hidden="true">{i + 1}</span><span><strong>{h.title}</strong>{h.line}</span></li>{/each}
        </ol>
      </div>
    </section>
  {/if}

  {#if split.been.length}
    <section class="band" aria-labelledby="been-h">
      <div class="inner">
        <h2 id="been-h" class="blk-h">Been and gone</h2>
        <ul class="been sr-grid" data-kind="tiles">
          {#each split.been as t (t.id)}
            <li><a href="/trips/{t.id}"><strong>{tripName(t).name}</strong><span>{dateSpan(t.startDate, t.endDate)}</span></a></li>
          {/each}
        </ul>
      </div>
    </section>
  {/if}
</PageFrame>

<style>
  ul,
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .posters {
    gap: var(--tile-gap);
  }
  .poster {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    min-height: 260px;
    padding: 20px 22px;
    border: 0;
    border-radius: var(--radius-card);
    font: inherit;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
  }
  .poster .when {
    font-size: var(--fs-body-sm);
  }
  .poster .name {
    margin-top: 6px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-sm);
    line-height: 1.02;
    letter-spacing: var(--tracking-display);
  }
  .poster .tail {
    margin-top: auto;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
  }
  .poster :is(.when, .tail) {
    display: block;
  }
  .poster :is(.when, .tail)::first-letter {
    text-transform: uppercase;
  }
  .poster:hover .name {
    text-decoration: underline;
    text-decoration-thickness: 3px;
    text-underline-offset: 5px;
  }
  .poster:focus-visible {
    outline: 3px solid var(--p-text, var(--accent));
    outline-offset: -8px;
  }
  /* Nothing there yet: the dotted end of the Line. */
  .new {
    border: 2px dashed var(--line-strong);
    background: none;
    color: var(--text-primary);
  }
  .start {
    scroll-margin-top: var(--site-nav-height, 48px);
  }
  .how {
    display: grid;
    gap: var(--tile-gap);
    align-content: start;
  }
  .how li {
    display: flex;
    gap: 16px;
    padding: 18px 20px;
    border-radius: var(--radius-card);
    font-size: var(--fs-body-sm);
    line-height: 1.45;
  }
  .how strong {
    display: block;
    margin-bottom: 2px;
    font-size: var(--fs-body);
  }
  .n {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-sm);
    line-height: 1;
    color: var(--p-mark);
  }
  .manual {
    margin-top: 14px;
  }
  .manual summary {
    cursor: pointer;
    font-size: var(--fs-label);
    color: var(--text-secondary);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .manual textarea {
    margin-top: 12px;
  }
  .go {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 12px 0 0;
  }
  .blk-h {
    margin: 0 0 12px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    letter-spacing: var(--tracking-display);
  }
  .been {
    --layout-tile-min: 220px;
    gap: 0 24px;
  }
  .been a {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 0;
    border-top: 1px solid var(--line-hair);
    color: var(--text-primary);
    text-decoration: none;
    font-size: var(--fs-body-sm);
  }
  .been a:hover strong {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .been span {
    color: var(--text-secondary);
    white-space: nowrap;
  }
</style>
