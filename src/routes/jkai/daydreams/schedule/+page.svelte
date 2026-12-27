<script lang="ts">
  import type { PageData } from './$types';
  import { invalidateAll } from '$app/navigation';
  import DayLanes from '$lib/components/jkai/daydream/schedule/DayLanes.svelte';
  import HabitRow from '$lib/components/jkai/daydream/schedule/HabitRow.svelte';
  import LookHours from '$lib/components/jkai/daydream/schedule/LookHours.svelte';
  import Pace from '$lib/components/jkai/daydream/flow/Pace.svelte';
  import LoadErrorCard from '$lib/components/jkai/daydream/hub/LoadErrorCard.svelte';
  import { FIRED_WORDS, HABITS_MAX, type Habit } from '$lib/daydream/habits/habits';
  import { stamp } from '$lib/daydream/format';

  let { data }: { data: PageData } = $props();
  const s = $derived(data.schedule);
  let adding = $state(false);
  const nameOf = (id: string) => s?.habits.find((h) => h.id === id)?.name ?? 'A habit you have deleted';
  const blank = (): Habit => ({ id: `own-${Date.now().toString(36)}`, name: '', on: true, when: { kind: 'settled', minutes: 15, km: 5, match: '' }, ask: '', perDay: 2, ring: false });
  let fresh = $state(blank());

  // One he has pressed for is looked at by the worker within a couple of minutes.
  $effect(() => {
    if (!s?.asked) return;
    const t = setInterval(() => void invalidateAll(), 15_000);
    return () => clearInterval(t);
  });
</script>

{#if !s}
  <section class="band"><div class="inner"><LoadErrorCard kicker="The schedule did not load" message={data.error ?? ''} /></div></section>
{:else}
  <section class="band" aria-labelledby="today">
    <div class="inner">
      <h2 id="today">Today</h2>
      <DayLanes looks={s.looks} habits={s.habits} fired={s.fired} now={s.nowPart} today={s.today} />
    </div>
  </section>

  <section class="band" aria-labelledby="habits">
    <div class="inner">
      <h2 id="habits">Habits</h2>
      <p class="lead">A habit is a moment, and what daydream thinks about when it comes. They are watched for from 06:00 to 23:00. When nothing you have bears on the moment it asks no model and costs nothing, unless you have said what to think about or are 40 km or more from home: then it always looks.</p>
      <ul class="rows">
        {#each s.habits as h (h.id)}
          <li><HabitRow habit={h} last={s.fired.find((f) => f.habit === h.id) ?? null} asked={s.asked === h.id} /></li>
        {/each}
      </ul>
      {#if adding}
        <div class="new"><HabitRow habit={fresh} last={null} asked={false} isNew ondone={() => { adding = false; fresh = blank(); }} /></div>
      {:else if s.habits.length < HABITS_MAX}
        <button type="button" class="cta" onclick={() => (adding = true)}>Add a habit</button>
      {/if}

      {#if s.fired.length}
        <details class="log">
          <summary>What set a look off in the last two weeks ({s.fired.length})</summary>
          <ul>
            {#each s.fired as f (`${f.habit}${f.key}${f.at}`)}
              <li><span class="dim">{stamp(f.at)}</span> <strong>{nameOf(f.habit)}</strong>{#if f.about && f.about !== nameOf(f.habit)}: {f.about}{/if}. {FIRED_WORDS[f.came]}{#if f.rang}, and rang your phone{/if}.</li>
            {/each}
          </ul>
        </details>
      {/if}
    </div>
  </section>

  <section class="band" aria-labelledby="looks">
    <div class="inner">
      <h2 id="looks">Looks by the clock</h2>
      <p class="lead">These run through their hours whatever you are doing. The first three go at the pace below.</p>
      <ul class="rows">
        {#each s.looks as l (l.name)}<li><LookHours look={l} /></li>{/each}
      </ul>
    </div>
  </section>

  {#if s.tracker}
    <section class="band" aria-label="Pace"><div class="inner"><Pace tracker={s.tracker} on={data.enabled} /></div></section>
  {/if}
{/if}

<style>
  .band {
    --band-y-section: 28px;
  }
  h2 {
    margin: 0;
    font-size: var(--fs-display-xs);
  }
  .lead {
    max-width: 68ch;
    margin: 8px 0 0;
    line-height: 1.55;
    color: var(--text-secondary);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .rows {
    margin: 14px 0 18px;
    border-top: 1px solid var(--line-strong);
  }
  .rows > li {
    border-bottom: 1px solid var(--line);
  }
  .new {
    border: 1px solid var(--line-strong);
    background: var(--surface-card);
    padding: 0 clamp(14px, 2vw, 22px);
  }
  .log {
    margin-top: 20px;
  }
  .log summary {
    min-height: 44px;
    align-content: center;
    cursor: pointer;
    color: var(--text-secondary);
  }
  .log summary:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .log li {
    padding: 7px 0;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .dim {
    color: var(--text-secondary);
    font-size: var(--fs-body-sm);
  }
</style>
