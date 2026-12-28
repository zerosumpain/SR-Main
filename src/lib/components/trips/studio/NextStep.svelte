<script lang="ts">
  /**
   * What to do next, and only that: the first of the five things between an
   * idea and a trip that is not done, with the control that does it. It is the
   * onboarding, and it stays useful after: when the list is done it says so.
   */
  import type { DecisionDesk } from '$lib/trips/decisions-desk.svelte';
  import type { Step, StepKey, View } from '../line/trip-line';
  import { nextStep } from '../line/trip-line';

  let {
    steps,
    desk,
    family,
    startDate,
    endDate,
    openParts,
    firstOpen,
    book,
    building,
    onGo,
    onAsk,
  }: {
    steps: Step[];
    desk: DecisionDesk;
    family: Array<{ id: string; name: string }>;
    startDate: string;
    endDate: string;
    openParts: number;
    firstOpen: { date: string; weekday: string } | null;
    /** The most urgent thing to book. */
    book: { title: string; why: string } | null;
    building: boolean;
    onGo: (v: View) => void;
    onAsk: (text: string) => void;
  } = $props();

  // A step put off stays put off while the page is open; the next one shows.
  let later = $state<StepKey[]>([]);
  const step = $derived(nextStep(steps.filter((s) => !later.includes(s.key))));
  const at = $derived(step ? steps.findIndex((s) => s.key === step.key) : steps.length);
  const LATER: StepKey[] = ['who', 'stay', 'gaps'];

  let who = $state<string[]>([]);
  let other = $state('');
  let stayName = $state('');
  async function saveWho() {
    const named = other.split(/,| and /).map((n) => n.trim()).filter(Boolean);
    const travellers = [...family.filter((m) => who.includes(m.id)).map((m) => ({ name: m.name, age: null, personId: m.id })), ...named.map((name) => ({ name, age: null, personId: null }))];
    if (travellers.length) await desk.patchBrief({ field: 'travellers', travellers }, 'Who is going');
  }
  async function saveStay() {
    const name = stayName.trim();
    if (name) await desk.patchBrief({ field: 'stay', id: null, name, placeQuery: name, fromDate: startDate, toDate: endDate }, `Staying: ${name}`);
  }
  const TITLE: Record<StepKey, string> = { who: 'Who is going?', shape: 'Choose a plan', stay: 'Where are you staying?', gaps: 'Fill the gaps', book: 'Book ahead' };
</script>

<section class="next" data-ground="orange" aria-labelledby="next-h">
  <ol class="track" aria-label="Planning so far">
    {#each steps as s, i (s.key)}<li class:done={s.done} class:now={i === at} title={s.label}><span class="dx-vh">{s.label}: {s.done ? 'done' : i === at ? 'next' : 'to do'}</span></li>{/each}
  </ol>
  {#if !step}
    <h2 id="next-h">{steps.every((s) => s.done) ? 'All set' : 'That will do for now'}</h2>
    <p>{steps.every((s) => s.done) ? 'Every day has a plan and there is nothing left to book. Anything you change is checked against the rest.' : 'The rest can wait. Open any day to change it.'}</p>
    {#if later.length}<button class="btn sm" type="button" onclick={() => (later = [])}>Show me what is left</button>{/if}
  {:else}
    <h2 id="next-h">{TITLE[step.key]}</h2>
    {#if step.key === 'who'}
      <p>The planner allows for children’s ages and what people like.</p>
      <form onsubmit={(e) => { e.preventDefault(); void saveWho(); }}>
        <div class="chips">
          {#each family as m (m.id)}<button class="btn sm" type="button" aria-pressed={who.includes(m.id)} onclick={() => (who = who.includes(m.id) ? who.filter((x) => x !== m.id) : [...who, m.id])}>{m.name}</button>{/each}
        </div>
        <label>Anyone else <input class="text-input" bind:value={other} placeholder="Names, with commas" /></label>
        <button class="cta" type="submit" disabled={!!desk.busy || (!who.length && !other.trim())}>{desk.busy === 'brief' ? 'Saving…' : 'Save'}</button>
      </form>
    {:else if step.key === 'shape'}
      {#if building}
        <p><span class="dx-pulse" aria-hidden="true"></span> The planner is reading up on the place. The ways to do it appear here when it is ready, and it carries on if you leave.</p>
      {:else if steps.find((s) => s.key === 'shape')?.done === false}
        <p>Each one is a whole trip, checked against opening times and the walks between. Pick the nearest and change it from there.</p>
        <div class="acts">
          <button class="cta" type="button" disabled={!!desk.busy} onclick={() => { const el = document.getElementById('pg-shapes'); if (el) el.scrollIntoView({ block: 'start' }); else void desk.request({ kind: 'shapes', target: {} }, 'shapes', 'next'); }}>{desk.busy === 'shapes' ? 'Working them out…' : 'See the plans'}</button>
        </div>
      {/if}
    {:else if step.key === 'stay'}
      <p>Each day starts and ends there, so the walks and times come out right. A street or an area will do.</p>
      <form onsubmit={(e) => { e.preventDefault(); void saveStay(); }}>
        <label><span class="dx-vh">Where you’re staying</span><input class="text-input" bind:value={stayName} placeholder="Hotel, address or area" /></label>
        <button class="cta" type="submit" disabled={!!desk.busy || !stayName.trim()}>{desk.busy === 'brief' ? 'Finding it…' : 'Save'}</button>
      </form>
    {:else if step.key === 'gaps'}
      <p>{openParts === 1 ? 'One morning or afternoon is' : `${openParts} mornings and afternoons are`} still open. The planner can fill them from what it found, and you can undo it.</p>
      <div class="acts">
        <button class="cta" type="button" disabled={!!desk.busy} onclick={() => desk.request({ kind: 'day', target: { date: null }, variant: 'fuller' }, 'day:all:fuller', 'next')}>{desk.busy === 'day:all:fuller' ? 'Working it out…' : 'Fill them for me'}</button>
        {#if firstOpen}<button class="btn" type="button" onclick={() => onGo(firstOpen.date)}>I’ll choose, from {firstOpen.weekday}</button>{/if}
      </div>
    {:else if step.key === 'book'}
      <p>{#if book}<strong>{book.title}</strong> first. {book.why}{/if}</p>
      <div class="acts"><button class="cta" type="button" onclick={() => onGo('book')}>See what to book</button></div>
    {/if}
    {#if desk.problem && (desk.problem.where === 'next' || desk.problem.where === 'brief')}<p role="alert"><strong>{desk.problem.text}</strong></p>{/if}
    {#if desk.note?.where === 'next'}<p role="status">{desk.note.text}</p>{/if}
    <p class="foot">
      {#if LATER.includes(step.key)}<button class="link" type="button" onclick={() => (later = [...later, step.key])}>Later</button>{/if}
      <button class="link" type="button" onclick={() => onAsk('')}>Or tell the planner</button>
    </p>
  {/if}
</section>

<style>
  .next {
    display: flex;
    flex-direction: column;
    gap: 12px;
    box-sizing: border-box;
    height: 100%;
    padding: 22px;
    border-radius: var(--radius-card);
  }
  .track {
    display: flex;
    gap: 6px;
    margin: 0 0 6px;
    padding: 0;
    list-style: none;
  }
  .track li {
    flex: 1;
    height: 8px;
    box-sizing: border-box;
    border: 1px solid var(--p-text);
  }
  .track .done {
    background: var(--p-text);
  }
  .track .now {
    background: var(--p-mark);
  }
  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-sm);
    line-height: 1.05;
    letter-spacing: var(--tracking-display);
  }
  p {
    margin: 0;
    font-size: var(--fs-body);
    line-height: 1.45;
  }
  form {
    display: grid;
    gap: 12px;
    justify-items: start;
  }
  form label {
    display: grid;
    gap: 4px;
    width: 100%;
    font-size: var(--fs-label);
  }
  .chips,
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .foot {
    display: flex;
    gap: 18px;
    margin-top: auto;
    padding-top: 6px;
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    font-size: var(--fs-label);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .link:focus-visible {
    outline: 2px solid var(--p-text);
    outline-offset: 2px;
  }
</style>
