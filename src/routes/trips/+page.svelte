<script lang="ts">
  // Trips — the contents page, a WORKBENCH (decision 8, 2026-12-12: Trips
  // left the notebook). TitleBand ("Where next?") with the count and the next
  // departure, then bands: the guided start (v8: where, when, who, pace, from
  // your notes — then the research, as it happens), with "Or just tell the
  // planner…" folded under it as the free-text path; the trips still to come
  // as cards, and the trips already been as a ledger.
  import { goto } from '$app/navigation';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import { countWord, dateSpan, dayCount, splitTrips, stampDate, tripName, whenFrom } from '$lib/components/trips/notes/notes';
  import GuidedStart from '$lib/components/trips/start/GuidedStart.svelte';

  let { data } = $props();

  const split = $derived(splitTrips(data.trips, data.today));
  const next = $derived(split.ahead[0] ?? null);

  let busy = $state(false);
  let message = $state<string | null>(null);
  let opening = $state('');
  let openingEl = $state<HTMLTextAreaElement | null>(null);

  // Prompts that add a line to the opening message, for the things the
  // planner will otherwise have to ask for.
  const PROMPTS = [
    { label: 'Where', text: 'We’re going to ' },
    { label: 'When', text: 'From … to …' },
    { label: 'Who', text: 'Travelling: ' },
    { label: 'Staying', text: 'We’re staying near ' },
    { label: 'Must-sees', text: 'We’d love to see ' },
    { label: 'Travel', text: 'We arrive by … at …' },
  ];
  function addPrompt(text: string) {
    opening = opening.trim() ? `${opening.trimEnd()}\n${text}` : text;
    queueMicrotask(() => {
      openingEl?.focus();
      openingEl?.setSelectionRange(opening.length, opening.length);
    });
  }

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

  const STATUS: Record<string, string> = { draft: 'being planned', planned: 'planned', active: 'under way', done: 'done' };
  const summary = $derived([
    { label: 'Trips', value: String(data.trips.length) },
    { label: 'Coming up', value: String(split.ahead.length) },
    ...(next ? [{ label: `Next away · ${whenFrom(next.startDate, next.endDate, data.today)}`, value: stampDate(next.startDate), sub: tripName(next).name, tone: 'lit' as const, href: `/trips/${next.id}` }] : []),
  ]);
</script>

<svelte:head><title>Trips</title></svelte:head>

<PageFrame type="workbench" path="/trips" footer={['strangeramblings.com/trips', 'The planner reads up, lists what to book, works out the days', 'The owner only']}>
  {#snippet head()}
    <TitleBand
      kicker="Trips"
      title={['Where next?']}
      strap="Tell the planner where you’re going. It reads up on every place, lists what to book and when, and works out the days."
      {summary}
    />
  {/snippet}

  <section class="band" aria-labelledby="new-h">
    <div class="inner">
      <p class="kicker">New</p>
      <h2 id="new-h" class="blk-h">Start a trip</h2>
      <p class="lede">Where, when, who and how busy. The planner reads up on the place, then offers a few ways to do it.</p>
      <GuidedStart family={data.family} />

      <details class="manual">
        <summary>Or just tell the planner…</summary>
        <p class="lede">Write it as you’d say it. The planner assumes what it must, and shows you.</p>
        <div class="card plain opening-card">
          <form class="opening" onsubmit={start}>
            <label class="vh" for="opening">Tell the planner about the trip</label>
            <textarea
              id="opening"
              class="text-input area"
              rows="4"
              bind:this={openingEl}
              bind:value={opening}
              onkeydown={onOpeningKey}
              placeholder="Rome, 27–30 October, two of us, staying near Campo de’ Fiori. We want the Vatican, the Colosseum and good food."
            ></textarea>
            <div class="prompts" aria-label="Add a line about">
              <span class="prompts-k">Add a line:</span>
              {#each PROMPTS as p (p.label)}
                <button type="button" class="chip" onclick={() => addPrompt(p.text)}>+ {p.label}</button>
              {/each}
            </div>
            <div class="go">
              <button class="btn" type="submit" disabled={busy || !opening.trim()}>{busy ? 'Starting…' : 'Start planning →'}</button>
              <span class="hint">or press Ctrl + Enter</span>
              {#if message}<span class="err" role="alert">{message}</span>{/if}
            </div>
          </form>
        </div>
      </details>
    </div>
  </section>

  <section class="band tint" aria-labelledby="ahead-h">
    <div class="inner">
      <p class="kicker">Ahead</p>
      <h2 id="ahead-h" class="blk-h">Coming up</h2>
      {#if split.ahead.length === 0}
        <div class="empty">
          <p class="kicker">Nothing booked in</p>
          <p>Nothing booked in yet. Start one above.</p>
        </div>
      {:else}
        <ul class="cards sr-grid" data-kind="tiles" role="list">
          {#each split.ahead as t, i (t.id)}
            {@const n = tripName(t)}
            {@const days = dayCount(t.startDate, t.endDate)}
            <li>
              <a class="card trip-card" class:t-action={i === 0} class:plain={i !== 0} href="/trips/{t.id}">
                <span class="card-kicker c-when">{whenFrom(t.startDate, t.endDate, data.today)}</span>
                <span class="card-title c-title">{n.name}</span>
                <span class="card-body c-line">{countWord(days)} {days === 1 ? 'day' : 'days'} · {dateSpan(t.startDate, t.endDate)}</span>
                <span class="card-meta c-foot">
                  <span>{n.named ? t.destination : 'not named yet'}</span>
                  <span class="c-status">{t.planVersion ? STATUS[t.status] ?? t.status : 'no plan yet'}</span>
                </span>
              </a>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </section>

  {#if split.been.length}
    <section class="band" aria-labelledby="been-h">
      <div class="inner">
        <p class="kicker">Been</p>
        <h2 id="been-h" class="blk-h">Been and gone</h2>
        <div class="tbl-wrap">
          <table class="tbl compact">
            <thead><tr><th>When</th><th>Trip</th><th>Where</th></tr></thead>
            <tbody>
              {#each split.been as t (t.id)}
                <tr>
                  <td class="nowrap">{dateSpan(t.startDate, t.endDate)}</td>
                  <td><a class="cell-lead been-link" href="/trips/{t.id}">{tripName(t).name}</a></td>
                  <td>{t.destination}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  {/if}
</PageFrame>

<style>
  .vh {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
  .blk-h {
    margin: 0 0 10px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.15;
    letter-spacing: var(--tracking-display);
  }

  /* The free-text path, folded under the guided start. */
  .manual {
    margin-top: 22px;
  }
  .manual summary {
    cursor: pointer;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-control);
    text-transform: uppercase;
    color: var(--text-secondary);
    margin-bottom: 12px;
  }
  .manual summary:hover {
    color: var(--accent-text);
  }
  .opening textarea {
    display: block;
    box-sizing: border-box;
    min-height: 120px;
  }
  .prompts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 14px;
  }
  .prompts-k {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
    margin-right: 4px;
  }
  .go {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 14px;
    margin-top: 16px;
  }
  .hint {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
  }
  .go .err {
    margin: 0;
  }

  /* Trips to come: cards; the next one is the action. */
  .cards {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    --layout-tile-min: var(--layout-card-min);
    gap: var(--tile-gap);
  }
  .trip-card {
    display: flex;
    flex-direction: column;
    height: 100%;
    box-sizing: border-box;
    color: inherit;
    text-decoration: none;
    transition: border-color var(--t-border) var(--ease-out);
  }
  .trip-card:hover {
    border-color: var(--accent);
  }
  .trip-card:hover .c-title {
    color: var(--accent-text);
  }
  .trip-card:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .c-title {
    cursor: inherit;
    margin-bottom: 6px;
  }
  .c-foot {
    justify-content: space-between;
    margin-top: auto;
    padding-top: 14px;
  }
  .c-status {
    color: var(--accent-ink);
  }

  /* Trips already been: a ledger. */
  .been-link {
    text-decoration: none;
  }
  .been-link:hover {
    color: var(--accent-text);
    text-decoration: underline;
  }
  @media (max-width: 760px) {
    .hint {
      display: none;
    }
  }
</style>
