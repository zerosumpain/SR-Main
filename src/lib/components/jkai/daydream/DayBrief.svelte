<script lang="ts">
  // What the day comes down to, at the top of the report: the headline, at most
  // three things with why and what to do, each answered where it stands, then what
  // came of yesterday's and everything that was weighed and left out, with why.
  // The words are the ones the morning message carried (`$lib/today/brief.ts`).
  import { onMount } from 'svelte';
  import { goto, invalidateAll } from '$app/navigation';
  import { postThought } from '$lib/daydream/feed-client';
  import { askHref, passAsk } from '$lib/nav/go';
  import { CAME_WORDS, FROM_WORDS, pointsWords, type Brief, type Came } from '$lib/today/brief';
  import { dueWords, type WaitingAnswer } from '$lib/today/waiting';
  import type { BriefingMatter } from '$lib/briefing/types';

  type Now = { came: Came; answers: WaitingAnswer[]; version: string | null };
  interface Props {
    /** The day it is about, in words. */
    label: string;
    headline: string;
    brief?: Brief | null;
    now?: Record<string, Now>;
    /** From the day's record, for a day whose brief is no longer kept. */
    kept?: BriefingMatter[] | null;
  }
  let { label, headline, brief = null, now = {}, kept = null }: Props = $props();

  const matters = $derived<BriefingMatter[]>(brief?.matters ?? kept ?? []);
  const passed = $derived((brief?.weighed ?? []).filter((w) => w.came !== 'picked'));
  const before = $derived((brief?.before ?? []).filter((b) => b.came !== 'unknown'));
  const made = $derived(brief ? new Date(brief.at) : null);

  // What an answer came back with: its words, and what can be pressed next (an undo).
  let after = $state<Record<string, { message: string; answers: WaitingAnswer[]; version: string | null }>>({});
  let busy = $state<string | null>(null);
  let failed = $state<{ id: string; message: string } | null>(null);

  const answersOf = (id: string): WaitingAnswer[] => after[id]?.answers ?? now[id]?.answers ?? [];
  // The way on comes first: jkai's when it said it could, his own otherwise.
  const ordered = (m: BriefingMatter): WaitingAnswer[] => {
    const all = answersOf(m.id);
    const first = all.find((a) => (m.by === 'jkai' ? a.op === 'ask' : a.tone === 'yes')) ?? all[0];
    return first ? [first, ...all.filter((a) => a !== first)] : [];
  };

  async function toJkai(m: BriefingMatter, a: WaitingAnswer) {
    const ask = `${a.ask}${m.next ? ` The first step you gave me: ${m.next}` : ''}`;
    passAsk(ask);
    await goto(askHref(ask));
  }

  async function press(m: BriefingMatter, a: WaitingAnswer) {
    if (busy) return;
    failed = null;
    if (a.op === 'ask') return void (await toJkai(m, a));
    busy = `${m.id}:${a.op}`;
    const verdict = a.op.startsWith('feedback:') ? a.op.slice('feedback:'.length) : null;
    try {
      if (verdict) {
        const r = await postThought({ action: 'feedback', id: m.id.slice('note:'.length), verdict });
        if (!r.ok) throw new Error();
        // The other answer is the way back: a verdict can be turned round, not taken off.
        const back = (now[m.id]?.answers ?? []).filter((x) => x.op.startsWith('feedback:') && x.op !== a.op);
        after[m.id] = { message: verdict === 'useful' ? 'Done.' : 'Turned down.', answers: back, version: null };
      } else {
        const version = after[m.id]?.version ?? now[m.id]?.version;
        const res = await fetch('/api/needs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: m.id, op: a.op, ...(version ? { version } : {}) }) });
        const out = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string; item?: { answers?: WaitingAnswer[]; version?: string | null } | null };
        if (!res.ok || out.ok === false) throw new Error(out.message ?? out.error);
        const next = (out.item?.answers ?? []).filter((x) => x.text === undefined && !x.faceId);
        after[m.id] = { message: out.message || 'Done.', answers: next, version: out.item?.version ?? null };
        if (a.ask) return void (await toJkai(m, a));
      }
      await invalidateAll();
    } catch (err) {
      failed = { id: m.id, message: (err instanceof Error && err.message) || 'That was not saved. Press it again.' };
    } finally {
      busy = null;
    }
  }

  // A shut <details> prints shut.
  let weighed = $state<HTMLDetailsElement>();
  onMount(() => {
    let mine = false;
    const open = () => { if (weighed && !weighed.open) mine = weighed.open = true; };
    const shut = () => { if (weighed && mine) mine = weighed.open = false; };
    window.addEventListener('beforeprint', open);
    window.addEventListener('afterprint', shut);
    return () => {
      window.removeEventListener('beforeprint', open);
      window.removeEventListener('afterprint', shut);
    };
  });
</script>

<div class="day">
  <header>
    <p class="when">{label}</p>
    <h1>{headline}</h1>
  </header>

  {#if matters.length}
    <ol class="matters" data-n={matters.length}>
      {#each matters as m, i (m.id)}
        {@const came = now[m.id]?.came}
        {@const over = came === 'done' || came === 'no' || came === 'later'}
        <li class="matter" class:first={i === 0} class:over data-ground={i === 0 && !over ? 'cream' : undefined}>
          <p class="top">
            <span class="num">{i + 1}</span>
            {#if over && came}<span class="state">{#if came === 'done'}<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 8.5 6.2 13 14 3.5" fill="none" stroke="currentColor" stroke-width="2.4" /></svg>{/if}{CAME_WORDS[came]}</span>
            {:else if m.due}<span class="state">{dueWords(m.due, new Date())}</span>{/if}
          </p>
          <h2>{#if m.href}<a href={m.href}>{m.title}</a>{:else}{m.title}{/if}</h2>
          <p class="why">{m.why}</p>
          {#if m.next}<p class="next"><b>{m.by === 'jkai' ? 'jkai can' : 'Next'}</b> {m.next}</p>{/if}
          {#if after[m.id]}<p class="said" role="status">{after[m.id].message}</p>{/if}
          {#if failed?.id === m.id}<p class="said bad" role="alert">{failed.message}</p>{/if}
          {#if answersOf(m.id).length}
            <div class="acts">
              {#each ordered(m) as a, k (a.op)}
                <button type="button" class={k === 0 && !after[m.id] ? 'cta sm' : 'btn sm'} disabled={!!busy} aria-label="{a.label}: {m.title}" onclick={() => press(m, a)}>{busy === `${m.id}:${a.op}` ? (a.busy ?? 'Saving') : a.label}</button>
              {/each}
            </div>
          {/if}
        </li>
      {/each}
    </ol>
  {:else if brief}
    <p class="quiet">Nothing you hold has to be done today. What was weighed is below.</p>
  {/if}

  {#if before.length}
    <p class="before">
      <b>Yesterday</b>
      {#each before as b (b.title)}<span class:open={b.came === 'open'}>{#if b.href}<a href={b.href}>{b.title}</a>{:else}{b.title}{/if}: {CAME_WORDS[b.came].toLowerCase()}</span>{/each}
    </p>
  {/if}

  {#if brief}
    <details class="weighed" bind:this={weighed}>
      <summary>{passed.length ? `${passed.length} more ${passed.length === 1 ? 'was' : 'were'} weighed and left out` : 'How this was decided'}</summary>
      <p class="how">
        {brief.written === 'jkai' ? 'jkai read everything waiting for you, your diary and your trips' : 'jkai did not answer, so these are the highest scores in their own words, decided'}{#if made}{' '}at {made.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })}{/if}.
        {#if brief.missing.length}It could not read: {brief.missing.join(', ')}.{/if}
        {#if brief.refused.length}{brief.refused.length} more it wrote {brief.refused.length === 1 ? 'was' : 'were'} thrown out by the checks: {brief.refused.join('; ')}.{/if}
      </p>
      {#if passed.length}
        <ul>
          {#each passed as w (w.id)}
            <li>
              <span class="score" title={pointsWords(w.points)}>{w.score}</span>
              <div>
                {#if w.href}<a href={w.href}>{w.title}</a>{:else}<b>{w.title}</b>{/if}
                <p>{w.why ?? (w.came === 'unread' ? 'Below the ones it chose from.' : 'No reason given.')}</p>
              </div>
              <span class="from">{FROM_WORDS[w.from]}</span>
            </li>
          {/each}
        </ul>
      {/if}
    </details>
  {/if}
</div>

<style>
  .day {
    display: grid;
    gap: clamp(18px, 2.4vw, 30px);
    min-width: 0;
  }
  .when {
    margin: 0 0 6px;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  h1 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: clamp(2.25rem, 5.4vw, 5rem);
    line-height: 0.98;
    letter-spacing: var(--tracking-title);
    text-transform: none;
    color: var(--text-primary);
    overflow-wrap: anywhere;
    text-wrap: balance;
  }
  .matters {
    display: grid;
    gap: 14px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .matters[data-n='2'] {
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  }
  .matters[data-n='3'] {
    grid-template-columns: minmax(0, 2fr) minmax(0, 1.25fr) minmax(0, 1.25fr);
  }
  .matter {
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: clamp(16px, 1.8vw, 26px);
  }
  .matter:not([data-ground]) {
    background: var(--surface-card);
  }
  .top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    margin: 0;
    font-size: var(--fs-label);
  }
  .num {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1;
  }
  .state {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 700;
  }
  h2 {
    margin: 14px 0 10px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: clamp(1.375rem, 1.9vw, 1.75rem);
    line-height: 1.1;
    letter-spacing: var(--tracking-display);
    text-transform: none;
    color: inherit;
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }
  .first h2 {
    font-size: clamp(1.75rem, 3vw, 2.75rem);
    line-height: 1.04;
  }
  h2 a {
    color: inherit;
    text-decoration: none;
  }
  h2 a:hover {
    text-decoration: underline;
  }
  .why,
  .next,
  .said {
    margin: 0 0 12px;
    font-size: var(--fs-body);
    line-height: 1.45;
    overflow-wrap: anywhere;
  }
  .first .why {
    font-size: var(--fs-body-lg);
  }
  .next {
    padding-top: 12px;
    border-top: 1px solid var(--line-hair);
  }
  .said {
    font-weight: 700;
  }
  .bad {
    color: var(--error);
  }
  .over h2,
  .over .why,
  .over .next {
    color: var(--text-secondary);
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: auto;
    padding-top: 6px;
  }
  .quiet {
    margin: 0;
    font-size: var(--fs-body-lg);
  }
  .before {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 20px;
    margin: 0;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .before b,
  .before .open {
    color: var(--text-primary);
  }
  .before a,
  .weighed a {
    color: inherit;
  }
  .weighed summary {
    padding: 10px 0;
    font-size: var(--fs-body-sm);
    font-weight: 700;
    cursor: pointer;
  }
  .weighed summary:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .how {
    margin: 4px 0 14px;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
    color: var(--text-secondary);
  }
  .weighed ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .weighed li {
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr) auto;
    gap: 4px 14px;
    padding: 12px 0;
    border-top: 1px solid var(--line-hair);
    font-size: var(--fs-body-sm);
    line-height: 1.4;
  }
  .weighed li p {
    margin: 2px 0 0;
    color: var(--text-secondary);
  }
  .score {
    font-family: var(--font-display);
    font-size: var(--fs-body-lg);
    font-variant-numeric: tabular-nums;
  }
  .from {
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  @media (max-width: 1080px) {
    .matters[data-n='3'] {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .matters[data-n='3'] .first {
      grid-column: 1 / -1;
    }
  }
  @media (max-width: 700px) {
    .matters[data-n] {
      grid-template-columns: minmax(0, 1fr);
    }
    .weighed li {
      grid-template-columns: 34px minmax(0, 1fr);
    }
    .from {
      grid-column: 2;
    }
  }
  @media (hover: none) {
    .acts button {
      min-height: 44px;
    }
  }
  @media print {
    .acts {
      display: none;
    }
    .matter {
      break-inside: avoid;
    }
  }
</style>
