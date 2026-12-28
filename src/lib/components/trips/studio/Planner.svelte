<script lang="ts">
  /**
   * The planner, one press away on every view: a bar at the foot of the page
   * that opens a drawer at the side (a sheet on a phone). What it offers comes
   * back as cards in the thread. The page does the sending.
   */
  import { tick } from 'svelte';
  import type { Proposal, Question } from '$lib/trips/decisions';
  import type { ProposalGroupView } from '$lib/trips/decisions-view';
  import type { DecisionDesk } from '$lib/trips/decisions-desk.svelte';
  import type { TripMessage } from '$lib/trips/model';
  import ProposalGroup from '../decisions/ProposalGroup.svelte';
  import QuestionCard from '../decisions/QuestionCard.svelte';

  let {
    open = $bindable(false),
    draft = $bindable(''),
    messages: shown,
    pending,
    sending,
    quick,
    turnQuestions,
    turnGroups,
    desk,
    today,
    problem,
    previewId,
    onPreview: preview,
    onSend: send,
  }: {
    open?: boolean;
    draft?: string;
    messages: TripMessage[];
    pending: string | null;
    sending: boolean;
    quick: string[];
    turnQuestions: Question[];
    turnGroups: ProposalGroupView[];
    desk: DecisionDesk;
    today: string;
    problem: string | null;
    previewId: string | null;
    onPreview: (p: Proposal | null) => void;
    onSend: (text: string) => void;
  } = $props();

  let talkEl = $state<HTMLDivElement | null>(null);
  let composer = $state<HTMLTextAreaElement | null>(null);
  let bar = $state<HTMLButtonElement | null>(null);
  const THREAD_TAIL = 4;
  let showAll = $state(false);
  const waiting = $derived(turnQuestions.length + turnGroups.reduce((n, g) => n + g.proposals.length, 0));

  function close() {
    open = false;
    void tick().then(() => bar?.focus());
  }
  // Opened, or something new said: the newest message in view, ready to type.
  $effect(() => {
    void shown.length;
    void pending;
    if (open && talkEl) talkEl.scrollTop = talkEl.scrollHeight;
  });
  $effect(() => {
    if (open) composer?.focus();
  });
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send(draft);
    }
  }
  const timeOf = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && open) close(); }} />

{#if !open}
  <button class="bar" type="button" bind:this={bar} onclick={() => (open = true)}>
    <span>Tell the planner…</span>{#if waiting}<span class="n">{waiting} new</span>{/if}
  </button>
{:else}
  <button class="scrim" type="button" tabindex="-1" aria-label="Close the planner" onclick={close}></button>
  <div class="drawer" role="dialog" aria-labelledby="talk-h">
    <header>
      <h2 id="talk-h">The planner</h2>
      <button class="btn sm" type="button" onclick={close}>Close</button>
    </header>
<div class="messages" bind:this={talkEl}>
  {#if !shown.length && !pending}
    <p class="aside">Tell the planner about the trip — where and when, where you’re staying, who’s going and what you want to do. It assumes what it must, and shows you.</p>
  {/if}
  {#if shown.length > THREAD_TAIL}
    <button class="dx-link earlier-msgs" type="button" aria-expanded={showAll} onclick={() => (showAll = !showAll)}>{showAll ? 'Show only the latest' : `Show the whole conversation (${shown.length})`}</button>
  {/if}
  {#each showAll ? shown : shown.slice(-THREAD_TAIL) as m (m.id)}
    {#if m.role === 'event'}
      <p class="msg event"><span class="meta">{timeOf(m.createdAt)}</span> Changed directly: {m.text}</p>
    {:else}
      <div class="msg {m.role}">
        <span class="who">{m.role === 'user' ? (m.surface === 'phone' ? 'you, on the phone' : m.surface === 'jkai' ? 'you, through jkai' : 'you') : 'planner'} · {timeOf(m.createdAt)}{m.planVersion ? ` · v${m.planVersion}` : ''}</span>
        <p>{m.text}</p>
        {#if m.research?.length}
          <details class="lookups">
            <summary>Looked up {m.research.length} thing{m.research.length === 1 ? '' : 's'}</summary>
            <ul>
              {#each m.research as r, ri (ri)}
                <li>{r.summary}{#each r.sources as src, si (src.url)}{si ? ', ' : ' — '}<a href={src.url} target="_blank" rel="noopener noreferrer">{src.title ?? new URL(src.url).hostname}</a>{/each}</li>
              {/each}
            </ul>
          </details>
        {/if}
        {#if m.ops.length}<span class="ops">{m.ops.length} change{m.ops.length === 1 ? '' : 's'} to the plan</span>{/if}
      </div>
    {/if}
  {/each}
  {#if pending}
    <div class="msg user"><span class="who">you · now</span><p>{pending}</p></div>
    <p class="msg event thinking" role="status">The planner is thinking<span class="dots" aria-hidden="true">…</span></p>
  {/if}
  {#if !pending && (turnQuestions.length || turnGroups.length)}
    <div class="turn" role="group" aria-label="What the planner offered">
      {#each turnQuestions as q (q.id)}<QuestionCard {q} {desk} {today} />{/each}
      {#each turnGroups as g (g.groupId)}
        <ProposalGroup heading={g.heading} groupId="turn-{g.groupId}" proposals={g.proposals} {desk} {previewId} onPreview={preview} />
      {/each}
    </div>
  {/if}
</div>
{#if quick.length}
  <div class="quick">
    {#each quick as q (q)}<button class="btn sm" type="button" disabled={sending} onclick={() => send(q)}>{q}</button>{/each}
  </div>
{/if}
    {#if problem}<p class="dx-err" role="alert">{problem}</p>{/if}
<form class="composer" onsubmit={(e) => { e.preventDefault(); send(draft); }}>
  <textarea class="text-input area" rows="3" bind:this={composer} bind:value={draft} onkeydown={onKey} placeholder="Tell the planner… “make Thursday lighter”, “somewhere for dinner near the flat”, “we land at 10:40”" aria-label="Tell the planner"></textarea>
  <div class="composer-go">
    <span class="hint">Enter to send · Shift + Enter for a new line</span>
    <button class="cta" type="submit" disabled={sending || !draft.trim()}>{sending ? 'Sending…' : 'Send'}</button>
  </div>
</form>
  </div>
{/if}

<style>
  .bar {
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 30;
    display: flex;
    align-items: center;
    gap: 14px;
    max-width: calc(100vw - 32px);
    padding: 13px 20px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-pill);
    background: var(--surface-card);
    color: var(--text-primary);
    font-family: var(--font-body);
    font-size: var(--fs-body-sm);
    cursor: pointer;
  }
  .bar:hover {
    border-color: var(--text-primary);
  }
  .bar:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .n {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--accent-text);
  }
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 40;
    border: 0;
    background: var(--scrim, color-mix(in srgb, var(--code-bg) 55%, transparent));
    cursor: default;
  }
  .drawer {
    position: fixed;
    inset: 0 0 0 auto;
    z-index: 41;
    display: flex;
    flex-direction: column;
    gap: 12px;
    box-sizing: border-box;
    width: min(460px, 100vw);
    padding: 18px 20px;
    border-left: 1px solid var(--line-strong);
    background: var(--bg);
    color: var(--text-primary);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    letter-spacing: var(--tracking-display);
  }
  .messages {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }
  .lookups a {
    color: var(--accent-ink);
  }
  .msg {
    max-width: 100%;
  }
  .msg p {
    margin: 0;
    white-space: pre-wrap;
    line-height: 24px;
    color: var(--text-primary);
  }
  .who {
    display: block;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.06em;
    color: var(--text-ghost);
    line-height: 20px;
  }
  .msg.user {
    align-self: flex-end;
    max-width: 88%;
    padding-left: 12px;
    border-left: 2px solid var(--accent-ink);
  }
  .msg.user p {
    color: var(--text-secondary);
  }
  .msg.user .who {
    color: var(--accent-ink);
  }
  .msg.assistant .who {
    color: var(--text-muted);
  }
  .msg.event {
    margin: 0;
    padding-left: 12px;
    border-left: 2px dotted var(--line-strong);
    font-size: var(--fs-label-xs);
    line-height: 18px;
    color: var(--text-muted);
  }
  .msg.event .meta {
    font-family: var(--font-mono);
  }
  .thinking .dots {
    display: inline-block;
    animation: blink 1.2s steps(4) infinite;
  }
  .ops {
    display: inline-block;
    margin-top: 4px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--accent-ink);
  }
  .lookups {
    margin-top: 4px;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  .lookups summary {
    cursor: pointer;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
  }
  .lookups ul {
    margin: 4px 0 0;
    padding-left: 16px;
  }
  .earlier-msgs {
    align-self: flex-start;
  }
  .turn {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 6px 0 4px;
  }
  .quick {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 6px 16px 0;
  }
  .composer {
    padding: 10px 16px 14px;
    border-top: 1px solid var(--line-hair);
  }
  .composer textarea {
    display: block;
    box-sizing: border-box;
    min-height: 72px;
  }
  .composer-go {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    margin-top: 8px;
  }
  .hint {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
  }
  @media (max-width: 760px) {
    .bar {
      right: 12px;
      left: 12px;
      bottom: 12px;
      justify-content: space-between;
    }
    .drawer {
      inset: 8dvh 0 0;
      width: auto;
      border-left: 0;
      border-top: 1px solid var(--line-strong);
    }
    .hint {
      display: none;
    }
  }
  @media print {
    .bar,
    .scrim,
    .drawer {
      display: none;
    }
  }
</style>
