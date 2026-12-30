<script lang="ts">
  // The question box: what to know, five ways to find out, and what each takes.
  import { deserialize } from '$app/forms';
  import { goto } from '$app/navigation';
  import { RESEARCH_KINDS, type ResearchKind } from '$lib/research/types';
  import { recipeFor } from '$lib/research/kinds';
  import { GROUNDING_OPTIONS, groundingOption, type Grounding } from '$lib/deepdive/grounding';
  import { badLink, lines, refusal, sites, timeWords } from '$lib/research/words/board';

  interface Tier {
    depth: string;
    label: string;
    budgetMs: number | null;
    searches: boolean;
  }
  let { tiers, timings, owner }: { tiers: Tier[]; timings: Record<string, { p50Ms: number | null; n: number }>; owner: boolean } = $props();

  const QUICK: Record<string, { name: string; gets: string }> = {
    instant: { name: 'Quick answer', gets: 'A short answer from what the model already knows.' },
    scan: { name: 'Scan', gets: 'One round of searching, written up with its sources.' },
    brief: { name: 'Brief', gets: 'A fuller cited write-up, while you wait.' },
  };

  const ways = $derived([
    ...tiers
      .filter((t) => t.depth in QUICK)
      .map((t) => ({ id: t.depth, ...QUICK[t.depth], takes: timeWords(timings[t.depth], t.budgetMs) })),
    ...(owner
      ? [
          { id: 'once', name: 'Look into it', gets: 'Reads widely, tests what it finds and says what is still open.', takes: `${timeWords(timings.investigation, null)}. You can close the page` },
          { id: 'standing', name: 'Keep looking', gets: 'Does the same, then comes back to see what has changed.', takes: 'Until the date you give, or until you stop it' },
        ]
      : []),
  ]);

  const EVERY = [
    { hours: 6, words: 'Every 6 hours' },
    { hours: 24, words: 'Every day' },
    { hours: 72, words: 'Every 3 days' },
    { hours: 168, words: 'Every week' },
  ];

  let topic = $state('');
  let way = $state('brief');
  let kind = $state<ResearchKind>('knowledge');
  let grounding = $state<Grounding>('off');
  let goals = $state('');
  let links = $state('');
  let files = $state('');
  let mode = $state<'open' | 'bounded' | 'exclusive'>('open');
  let include = $state('');
  let exclude = $state('');
  let days = $state<number | null>(null);
  let every = $state(24);
  let until = $state('');

  let starting = $state(false);
  let error = $state<string | null>(null);

  const long = $derived(way === 'once' || way === 'standing');
  const searches = $derived(long || !!tiers.find((t) => t.depth === way)?.searches);

  async function driveIds(): Promise<string[] | null> {
    if (!owner || !long || !files.trim()) return [];
    const form = new FormData();
    form.set('files', files);
    const res = await fetch('?/files', { method: 'POST', headers: { 'x-sveltekit-action': 'true' }, body: form });
    const out = deserialize(await res.text());
    if (out.type === 'success') return (out.data as { ids: string[] }).ids;
    error = out.type === 'failure' ? String(out.data?.error) : 'The Drive files could not be looked up.';
    return null;
  }

  async function start(e?: Event) {
    e?.preventDefault();
    if (starting) return;
    const question = topic.trim();
    if (!question) {
      error = 'Type your question first.';
      return;
    }
    const pages = searches ? lines(links) : [];
    const bad = badLink(pages);
    if (bad) {
      error = `"${bad}" is not a web address. Start each one with https://.`;
      return;
    }
    error = null;
    starting = true;
    try {
      const driveFileIds = await driveIds();
      if (!driveFileIds) return;
      const scope = searches
        ? { mode, includeDomains: mode === 'open' ? [] : sites(include), excludeDomains: sites(exclude), seedUrls: [], recency: days ? { days } : null }
        : null;
      const shared = { topic: question, goals: lines(goals), links: pages, scope };
      const body = long
        ? {
            ...shared,
            // Without the depth the server reads this as a Brief.
            depth: 'investigation',
            mode: way,
            kind,
            driveFileIds,
            ...(way === 'standing' ? { cadenceHours: every, endsAt: until ? new Date(`${until}T23:59`).toISOString() : undefined } : {}),
          }
        : { ...shared, depth: way, grounding };
      const res = await fetch('/api/research', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) {
        error = await refusal(res);
        return;
      }
      await goto(`/research/${((await res.json()) as { id: string }).id}`);
    } catch {
      error = 'The server could not be reached. Try again.';
    } finally {
      starting = false;
    }
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) void start(e);
  }
</script>

<form class="ask" onsubmit={start} novalidate>
  <label class="vh" for="question">What do you want to know?</label>
  <textarea id="question" class="question" rows="2" bind:value={topic} onkeydown={onKey} placeholder="Type your question"></textarea>

  <fieldset>
    <legend class="vh">How to find out</legend>
    <div class="ways">
      {#each ways as w (w.id)}
        <label class="pick">
          <input type="radio" name="way" value={w.id} bind:group={way} />
          <span class="name">{w.name}</span>
          <span>{w.gets}</span>
          <span class="takes">{w.takes}</span>
        </label>
      {/each}
    </div>
  </fieldset>

  {#if way === 'instant'}
    <fieldset>
      <legend>Web search</legend>
      <div class="row">
        {#each GROUNDING_OPTIONS as g (g.mode)}
          <label class="pick small">
            <input type="radio" name="grounding" value={g.mode} bind:group={grounding} />
            <span class="name">{g.label}</span>
            <span class="takes">About {g.seconds} seconds, {g.costUsd === 0 ? 'no cash cost' : `about $${g.costUsd.toFixed(2)}`}</span>
          </label>
        {/each}
      </div>
      <p class="why">{groundingOption(grounding).blurb}</p>
    </fieldset>
  {/if}

  {#if long}
    <fieldset>
      <legend>What kind of question is it?</legend>
      <div class="kinds">
        {#each RESEARCH_KINDS as k (k)}
          {@const r = recipeFor(k)}
          <label class="pick small">
            <input type="radio" name="kind" value={k} bind:group={kind} />
            <span class="name">{r.label}</span>
            <span>{r.blurb}</span>
          </label>
        {/each}
      </div>
    </fieldset>
  {/if}

  <details>
    <summary>More</summary>
    <div class="more">
      <label>
        <span>What it should answer, one per line</span>
        <textarea class="text-input area" rows="3" bind:value={goals}></textarea>
      </label>
      {#if searches}
        <label>
          <span>Pages to read first, one web address per line</span>
          <textarea class="text-input area" rows="3" bind:value={links} placeholder="https://example.org/report"></textarea>
        </label>
      {/if}
      {#if long && owner}
        <label>
          <span>Drive files to read first. There is no file picker here: paste each file's link from Drive, or its full path, one per line</span>
          <textarea class="text-input area" rows="3" bind:value={files} placeholder="Notes/plan.pdf"></textarea>
        </label>
      {/if}
      {#if searches}
        <label>
          <span>Where to look</span>
          <select class="text-input" bind:value={mode}>
            <option value="open">Anywhere</option>
            <option value="bounded">Put some sites first</option>
            <option value="exclusive">Only the sites I name</option>
          </select>
        </label>
        {#if mode !== 'open'}
          <label>
            <span>Sites, one per line</span>
            <textarea class="text-input area" rows="3" bind:value={include} placeholder="gov.uk"></textarea>
          </label>
        {/if}
        <label>
          <span>Sites never to use</span>
          <textarea class="text-input area" rows="3" bind:value={exclude}></textarea>
        </label>
        <label>
          <span>Only material from the last so many days</span>
          <input class="text-input" type="number" min="1" bind:value={days} />
        </label>
      {/if}
      {#if way === 'standing'}
        <label>
          <span>How often to look again</span>
          <select class="text-input" bind:value={every}>
            {#each EVERY as o (o.hours)}<option value={o.hours}>{o.words}</option>{/each}
          </select>
        </label>
        <label>
          <span>Until when (a month if left empty)</span>
          <input class="text-input" type="date" bind:value={until} />
        </label>
      {/if}
    </div>
  </details>

  <div class="go">
    <button type="submit" class="cta" disabled={starting}>{starting ? 'Starting…' : 'Start'}</button>
    {#if error}<p class="err" role="alert">{error}</p>{/if}
  </div>
</form>

<style>
  .ask {
    display: grid;
    gap: 18px;
    min-width: 0;
  }
  .vh {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .question {
    box-sizing: border-box;
    width: 100%;
    padding: 12px 14px;
    border: 2px solid var(--text-primary);
    border-radius: var(--radius-field);
    background: var(--bg);
    color: var(--text-primary);
    font: inherit;
    font-size: var(--fs-display-xs);
    line-height: 1.3;
    resize: vertical;
  }
  .question:focus {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend {
    margin-bottom: 8px;
    padding: 0;
    font-size: var(--fs-body-sm);
    font-weight: 700;
  }
  .ways,
  .kinds,
  .row {
    display: grid;
    gap: var(--tile-gap);
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
  .kinds {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .row {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .pick {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-height: 44px;
    padding: 14px 16px;
    border-radius: var(--radius-card);
    background: var(--surface-card);
    font-size: var(--fs-body-sm);
    line-height: 1.4;
    cursor: pointer;
  }
  .pick.small {
    padding: 10px 14px;
  }
  .pick input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }
  .name {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-body-lg);
    line-height: 1.15;
  }
  .takes {
    margin-top: auto;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  .pick:has(input:checked) {
    background: var(--text-primary);
    color: var(--bg);
  }
  .pick:has(input:checked) .takes {
    color: var(--bg);
  }
  .pick:has(input:focus-visible) {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  .why {
    margin: 8px 0 0;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  summary {
    display: flex;
    align-items: center;
    min-height: 44px;
    width: fit-content;
    cursor: pointer;
    font-size: var(--fs-body-sm);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .more {
    display: grid;
    gap: 14px 24px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    padding-top: 8px;
  }
  .more label {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 6px;
    font-size: var(--fs-body-sm);
  }
  .more :global(.text-input) {
    box-sizing: border-box;
    flex: none;
    width: 100%;
    min-height: 44px;
    text-transform: none;
  }
  .go {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px;
  }
  .go .cta {
    min-width: 160px;
    min-height: 48px;
  }
  .go .err {
    margin: 0;
  }
  @media (max-width: 1100px) {
    .ways {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .kinds {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 720px) {
    .ways,
    .kinds,
    .row,
    .more {
      grid-template-columns: minmax(0, 1fr);
    }
    .go .cta {
      width: 100%;
    }
  }
</style>
