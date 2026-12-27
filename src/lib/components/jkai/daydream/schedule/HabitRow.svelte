<script lang="ts">
  // One habit: its moment in a sentence, its switch, what it last did, and the
  // form that changes it. The same form makes a new one.
  import { untrack } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import { postThought } from '$lib/daydream/feed-client';
  import { ago } from '$lib/daydream/format';
  import { DAY_NAMES, FIRED_WORDS, KIND_LABEL, isStock, whenWords, type Fired, type Habit, type Kind, type When } from '$lib/daydream/habits/habits';

  let { habit, last, asked, isNew = false, ondone }: { habit: Habit; last: Fired | null; asked: boolean; isNew?: boolean; ondone?: () => void } = $props();

  const copy = (h: Habit): Habit => JSON.parse(JSON.stringify(h));
  /** What he is changing. Null while he is not. */
  let draft = $state<Habit | null>(untrack(() => (isNew ? copy(habit) : null)));
  let busy = $state(false);
  let sure = $state(false);
  let failed = $state<string | null>(null);
  const stock = $derived(isStock(habit.id));
  const id = $derived(`habit-${habit.id}`);

  const START: Record<Exclude<Kind, 'heading'>, When> = {
    settled: { kind: 'settled', minutes: 15, km: 5, match: '' }, home: { kind: 'home', hours: 5 }, diary: { kind: 'diary', minutes: 60, match: '' }, clock: { kind: 'clock', days: [1], at: '08:00' },
  };
  const KINDS = Object.keys(START) as Array<keyof typeof START>;

  async function send(body: Record<string, unknown>): Promise<boolean> {
    busy = true;
    const r = await postThought(body);
    failed = r.ok ? null : (r.error ?? 'That did not work.');
    if (r.ok) await invalidateAll();
    busy = false;
    return r.ok;
  }
  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (draft && (await send({ action: 'save_habit', habit: draft }))) {
      draft = null;
      ondone?.();
    }
  }
  function day(d: number, on: boolean) {
    if (draft?.when.kind === 'clock') draft.when.days = on ? [...draft.when.days, d].sort() : draft.when.days.filter((x) => x !== d);
  }
</script>

<div class="habit" class:off={!habit.on}>
  {#if !isNew}
    <div class="top">
      <div class="says">
        <h3>{habit.name}</h3>
        <p>{whenWords(habit.when)}{habit.ask ? `: “${habit.ask}”` : '.'}</p>
        <p class="dim">
          {habit.ring ? 'May ring your phone.' : 'Waits on the page.'}
          {#if asked}Looking in the next couple of minutes…{:else if last}{FIRED_WORDS[last.came]}, {ago(last.at)}{last.about && last.about !== habit.name ? ` (${last.about})` : ''}.{:else}It has not come up yet.{/if}
        </p>
      </div>
      <label class="switch"><input type="checkbox" role="switch" checked={habit.on} disabled={busy} onchange={(e) => send({ action: 'save_habit', habit: { ...habit, on: e.currentTarget.checked } })} /> {habit.on ? 'On' : 'Off'}<span class="sr-only">, {habit.name}</span></label>
    </div>
    {#if !draft}
      <p class="acts">
        <button type="button" class="link" onclick={() => (draft = copy(habit))}>Change it<span class="sr-only">: {habit.name}</span></button>
        {#if habit.when.kind !== 'heading'}<button type="button" class="link" disabled={busy || asked} onclick={() => send({ action: 'ask_habit', id: habit.id })}>Try it now<span class="sr-only">: {habit.name}</span></button>{/if}
      </p>
    {/if}
  {/if}

  {#if draft}
    <form onsubmit={save}>
      {#if isNew}<h3>A new habit</h3>{/if}
      <label class="line" for="{id}-name">Name <input id="{id}-name" class="text-input" maxlength="60" required bind:value={draft.name} placeholder="At my parents’" /></label>
      {#if !stock}
        <label class="line" for="{id}-kind">When
          <select id="{id}-kind" class="text-input" value={draft.when.kind} onchange={(e) => { if (draft) draft.when = { ...START[e.currentTarget.value as keyof typeof START] }; }}>
            {#each KINDS as k (k)}<option value={k}>{KIND_LABEL[k]}</option>{/each}
          </select>
        </label>
      {/if}

      {#if draft.when.kind === 'settled'}
        <label class="line" for="{id}-min">Minutes there first <input id="{id}-min" class="text-input num" type="number" min="5" max="180" step="5" required bind:value={draft.when.minutes} /></label>
        {#if !stock}<label class="line" for="{id}-match">Only at <input id="{id}-match" class="text-input" maxlength="60" bind:value={draft.when.match} placeholder="Anywhere, or part of a place’s name" /></label>{/if}
        {#if !draft.when.match}
          <label class="line" for="{id}-km">Kilometres from home, at least <input id="{id}-km" class="text-input num" type="number" min="0" max="500" required bind:value={draft.when.km} /></label>
          {#if stock}<p class="dim">Places you have named count however near they are. The distance is for anywhere else.</p>{/if}
        {/if}
      {:else if draft.when.kind === 'home'}
        <label class="line" for="{id}-hours">Hours out, at least <input id="{id}-hours" class="text-input num" type="number" min="1" max="72" required bind:value={draft.when.hours} /></label>
      {:else if draft.when.kind === 'diary'}
        <label class="line" for="{id}-before">Minutes before it starts <input id="{id}-before" class="text-input num" type="number" min="10" max="2880" step="5" required bind:value={draft.when.minutes} /></label>
        <label class="line" for="{id}-title">Only entries that say <input id="{id}-title" class="text-input" maxlength="60" bind:value={draft.when.match} placeholder="Anything" /></label>
      {:else if draft.when.kind === 'clock'}
        <label class="line" for="{id}-at">At <input id="{id}-at" class="text-input num" type="time" required bind:value={draft.when.at} /></label>
        <fieldset>
          <legend>On</legend>
          {#each [1, 2, 3, 4, 5, 6, 0] as d (d)}<label><input type="checkbox" checked={draft.when.days.includes(d)} onchange={(e) => day(d, e.currentTarget.checked)} /> {DAY_NAMES[d].slice(0, 3)}</label>{/each}
        </fieldset>
      {/if}

      <label class="line top-line" for="{id}-ask">Think about <textarea id="{id}-ask" class="text-input" rows="3" maxlength="500" required={!stock} bind:value={draft.ask} placeholder={stock ? 'Leave empty for whatever the moment makes useful' : 'What have I said I would talk to them about?'}></textarea></label>
      <label class="line" for="{id}-per">Looks a day, at most <input id="{id}-per" class="text-input num" type="number" min="1" max="10" required bind:value={draft.perDay} /></label>
      <label class="tick"><input type="checkbox" bind:checked={draft.ring} /> It may ring my phone when it finds something that matters</label>

      {#if failed}<p class="err" role="alert">{failed}</p>{/if}
      <p class="acts">
        <button type="submit" class="cta" disabled={busy}>{busy ? 'Saving…' : isNew ? 'Add it' : 'Save'}</button>
        <button type="button" class="link" onclick={() => { draft = null; sure = false; failed = null; ondone?.(); }}>Cancel</button>
        {#if !isNew}
          {#if sure}<button type="button" class="link bad" disabled={busy} onclick={async () => { if (await send({ action: 'drop_habit', id: habit.id })) draft = null; sure = false; }}>{stock ? 'Yes, put it back' : 'Yes, delete it'}</button>
          {:else}<button type="button" class="link" onclick={() => (sure = true)}>{stock ? 'Put it back to how it came' : 'Delete it'}</button>{/if}
        {/if}
      </p>
    </form>
  {:else if failed}<p class="err" role="alert">{failed}</p>{/if}
</div>

<style>
  .habit {
    padding: 14px 0;
  }
  .top {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 84px;
    gap: 10px 24px;
    align-items: start;
  }
  h3 {
    margin: 0;
    font: inherit;
    font-weight: 600;
    letter-spacing: 0;
    text-transform: none;
  }
  .off h3 {
    color: var(--text-secondary);
  }
  p {
    margin: 3px 0 0;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .dim {
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .err {
    color: var(--error);
  }
  .switch,
  .tick,
  fieldset label {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    font-size: var(--fs-body-sm);
    cursor: pointer;
  }
  .switch input,
  .tick input,
  fieldset input {
    flex: none;
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--accent);
  }
  form {
    display: grid;
    gap: 12px;
    max-width: 680px;
    padding: 14px 0 4px;
  }
  .line {
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr);
    gap: 6px 16px;
    align-items: center;
    font-size: var(--fs-body-sm);
  }
  .top-line {
    align-items: start;
  }
  .line :is(input, select) {
    min-height: 44px;
  }
  .line :is(input, select, textarea) {
    width: 100%;
    box-sizing: border-box;
  }
  .line .num {
    width: 130px;
  }
  textarea {
    resize: vertical;
  }
  fieldset {
    display: flex;
    flex-wrap: wrap;
    gap: 0 18px;
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend {
    float: left;
    width: 220px;
    margin-right: 0;
    padding: 0;
    font-size: var(--fs-body-sm);
    line-height: 44px;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 20px;
  }
  .link {
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 4px;
    cursor: pointer;
  }
  .link:hover:not(:disabled) {
    color: var(--accent-text);
  }
  .link.bad {
    color: var(--error);
  }
  .link:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  @media (max-width: 640px) {
    .line {
      grid-template-columns: minmax(0, 1fr);
    }
    legend {
      width: 100%;
      line-height: 1.5;
    }
  }
</style>
