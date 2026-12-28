<script lang="ts">
  // One note as a tile. The whole of it opens the detail; the quick answers lie
  // along the bottom, under the pointer or the keyboard, and always there on a
  // screen that is touched.
  import AreaGlyph from './AreaGlyph.svelte';
  import NoteAnswer from './NoteAnswer.svelte';
  import { nextStep, progressOf, tileOf } from '$lib/daydream/board';
  import { ago, stamp } from '$lib/daydream/format';
  import { feedWaiting, noteState } from '$lib/daydream/think/lead';
  import type { FeedNote } from '$lib/daydream/think/notes';
  import type { Reason } from '$lib/daydream/reasons';

  interface Props {
    n: FeedNote;
    /** The first tile: twice the size. */
    big?: boolean;
    /** Why it leads, or null. */
    reason?: string | null;
    busy?: string | null;
    /** Answered on this visit. */
    fresh?: boolean;
    onopen: () => void;
    onrate: (v: 'useful' | 'not_useful') => void;
    onreason: (r: Reason) => void;
    onthink: () => void;
    onstop: () => void;
    /** Hand a step of the proposal to jkai. */
    onstep: (index: number) => void;
    /** The press that does what the note suggests. */
    onsolve: () => void;
    onfile: () => void;
  }
  let { n, big = false, reason = null, busy = null, fresh = false, onopen, onrate, onreason, onthink, onstop, onstep, onsolve, onfile }: Props = $props();

  const t = $derived(tileOf(n));
  const step = $derived(nextStep(n));
  const how = $derived(progressOf(n));
  const mine = $derived(!!busy && busy.startsWith(n.id));
  const answered = $derived(t.shape !== 'thinking' && !!noteState(n));
  const sol = $derived(n.solution?.state === 'ready' ? n.solution : null);
  const waits = $derived(!!feedWaiting(n));
  const ground = $derived(t.shape === 'proposal' ? (big ? 'cream' : 'petrol') : undefined);

  function open(e: MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    onopen();
  }
</script>

<article class="tile" class:big class:plain={!ground} data-shape={t.shape} data-ground={ground} id="note-{n.id}">
  <p class="top">
    <span class="area"><AreaGlyph area={n.channel} size={16} />{n.channelLabel}</span>
    <span class="what">{t.label}</span>
  </p>
  <h3><a href="/jkai/daydreams?note={encodeURIComponent(n.id)}" onclick={open}>{n.title}</a></h3>
  <p class="text">{t.text}</p>
  {#if big && n.thinking?.proposal}
    <ul class="why">{#each n.thinking.proposal.reasons.slice(0, 3) as r, i (i)}<li>{r.point}</li>{/each}</ul>
  {/if}
  {#if t.facts.length}
    <dl>{#each t.facts as f (f.k)}<div><dt>{f.k}</dt><dd>{f.v}</dd></div>{/each}</dl>
  {/if}
  {#if t.shape === 'thinking' && how.of}
    <div class="how">
      <span class="bars" role="img" aria-label="{how.done} of {how.of} steps done">{#each n.thinking!.steps as s, i (i)}<i data-s={s.status}></i>{/each}</span>
      <span>{how.at ?? 'Waiting its turn'}</span>
    </div>
  {/if}

  <div class="under" class:stay={answered}>
    <p class="meta"><span title={stamp(n.createdAt)}>{ago(n.createdAt)}</span>{#if reason}<span>{reason}</span>{/if}</p>
    <div class="acts">
      {#if answered}
        <NoteAnswer {n} {busy} {fresh} {onrate} {onreason} />
        {#if n.article}<a class="btn sm read" href={n.article.url} target="_blank" rel="noopener noreferrer">Read the article</a>{/if}
      {:else if t.shape === 'thinking'}
        <button type="button" class="btn sm" disabled={mine} onclick={onstop}>Stop</button>
      {:else}
        {#if step}<button type="button" class="cta sm" disabled={mine} title={step.text} onclick={() => onstep(step.index)}>Have jkai do it</button>
        {:else if waits}<button type="button" class="cta sm" onclick={onopen}>Open it</button>
        {:else if n.stale}<button type="button" class="btn sm" disabled={mine} title="Take it off the list. It does not count against notes like this." onclick={onfile}>File it</button>
        {:else if t.shape === 'lead' && !n.living && !n.article}<button type="button" class="cta sm" disabled={mine} title="jkai looks into it properly and comes back with what to do" onclick={onthink}>Think it through</button>{/if}
        {#if n.article}<a class="cta sm read" href={n.article.url} target="_blank" rel="noopener noreferrer">Read the article</a>{/if}
        {#if sol && !step}<button type="button" class="btn sm" disabled={mine} title={sol.explain} onclick={onsolve}>{sol.label}</button>{/if}
        <button type="button" class="btn sm" disabled={mine} aria-label="Worth knowing: {n.title}" onclick={() => onrate('useful')}>Worth knowing</button>
        <button type="button" class="btn sm" disabled={mine} aria-label="Not this one: {n.title}" onclick={() => onrate('not_useful')}>Not this one</button>
      {/if}
    </div>
  </div>
</article>

<style>
  .tile {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 250px;
    padding: 16px 18px 14px;
    scroll-margin-top: 90px;
  }
  .plain {
    background: var(--surface-card);
  }
  .tile:is(:hover, :focus-within) {
    outline: 2px solid var(--text-primary);
    outline-offset: -2px;
  }
  .top {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 2px 12px;
    margin: 0;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  .area {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .what {
    font-weight: 700;
    color: var(--text-primary);
  }
  h3 {
    margin: 12px 0 8px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.14;
    letter-spacing: var(--tracking-display);
    text-transform: none;
    color: var(--text-primary);
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }
  h3 a {
    color: inherit;
    text-decoration: none;
  }
  /* The link covers the tile; the answers sit above it. */
  h3 a::after {
    content: '';
    position: absolute;
    inset: 0;
  }
  h3 a:focus-visible {
    outline: none;
  }
  h3 a:focus-visible::after {
    outline: 3px solid var(--accent);
    outline-offset: -3px;
  }
  .text {
    display: -webkit-box;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    -webkit-box-orient: vertical;
    overflow: hidden;
    margin: 0 0 14px;
    font-size: var(--fs-body-sm);
    line-height: 1.45;
    color: var(--text-primary);
    overflow-wrap: anywhere;
  }
  .why {
    margin: 0 0 18px;
    padding: 0;
    list-style: none;
    font-size: var(--fs-body-sm);
    line-height: 1.45;
  }
  .why li {
    padding: 9px 0;
    border-top: 1px solid var(--line-hair);
    overflow-wrap: anywhere;
  }
  dl {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 20px;
    margin: 0 0 14px;
  }
  dt {
    font-size: var(--fs-label-xs);
    color: var(--text-secondary);
  }
  dd {
    margin: 0;
    font-weight: 700;
    font-size: var(--fs-body-sm);
    line-height: 1.3;
  }
  .how {
    display: grid;
    gap: 6px;
    margin-bottom: 14px;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  .bars {
    display: flex;
    gap: 4px;
  }
  .bars i {
    flex: 1 1 0;
    height: 6px;
    background: var(--line-strong);
    opacity: 0.35;
  }
  .bars i:is([data-s='done'], [data-s='doing']) {
    background: var(--accent);
    opacity: 1;
  }
  .bars i[data-s='doing'] {
    animation: beat 1.6s ease-in-out infinite;
  }
  @keyframes beat {
    50% {
      opacity: 0.35;
    }
  }
  .under {
    position: relative;
    z-index: 1;
    display: grid;
    align-items: end;
    margin-top: auto;
    pointer-events: none;
  }
  .under > * {
    grid-area: 1 / 1;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    margin: 0;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    opacity: 0;
    transition: opacity var(--t-fast) var(--ease-out);
  }
  .tile:is(:hover, :focus-within) .acts,
  .stay .acts {
    opacity: 1;
    pointer-events: auto;
  }
  .tile:is(:hover, :focus-within) .meta,
  .stay .meta {
    visibility: hidden;
  }
  .read {
    display: inline-flex;
    align-items: center;
    text-decoration: none;
  }
  .big {
    grid-column: span 2;
    grid-row: span 2;
    padding: clamp(18px, 2vw, 28px);
  }
  .big h3 {
    margin: 18px 0 14px;
    font-size: clamp(2rem, 3.4vw, 3.25rem);
    line-height: 1.02;
    letter-spacing: var(--tracking-title);
  }
  .big .text {
    -webkit-line-clamp: 8;
    line-clamp: 8;
    font-size: var(--fs-body-lg);
  }
  .big dd {
    font-size: var(--fs-body-lg);
  }
  /* Nothing hovers on a touch screen: the answers are simply there. */
  @media (hover: none) {
    .under {
      gap: 10px;
    }
    .under > * {
      grid-area: auto;
    }
    .acts {
      opacity: 1;
      pointer-events: auto;
    }
    .tile:is(:hover, :focus-within) .meta {
      visibility: visible;
    }
    .acts :global(button),
    .acts .read {
      min-height: 44px;
    }
  }
  @media (max-width: 700px) {
    .tile {
      min-height: 0;
    }
    .big {
      grid-column: auto;
      grid-row: auto;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .bars i[data-s='doing'] {
      animation: none;
    }
  }
</style>
