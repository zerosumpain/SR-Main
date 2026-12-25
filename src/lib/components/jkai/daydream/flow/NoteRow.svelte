<script lang="ts">
  // One note as one line, answerable without opening it. Pressing the title
  // opens the full card underneath.
  import type { Snippet } from 'svelte';
  import AreaGlyph from './AreaGlyph.svelte';
  import NoteAnswer from './NoteAnswer.svelte';
  import { ago, stamp } from '$lib/daydream/format';
  import { feedWaiting } from '$lib/daydream/think/lead';
  import { WAITING_LABEL } from '$lib/daydream/think/relevance';
  import type { FeedNote } from '$lib/daydream/think/notes';
  import type { Reason } from '$lib/daydream/reasons';

  interface Props {
    n: FeedNote;
    open: boolean;
    fresh?: boolean;
    busy?: string | null;
    /** Said in place of the area for the week's one living plan. */
    label?: string | null;
    ontoggle: () => void;
    onrate: (v: 'useful' | 'not_useful') => void;
    onreason: (r: Reason) => void;
    full: Snippet;
  }
  let { n, open, fresh = false, busy = null, label = null, ontoggle, onrate, onreason, full }: Props = $props();

  const waits = $derived(feedWaiting(n));
  const line = $derived((n.summary || n.next || '').split(/\n{2,}/)[0]);
</script>

<li class="item">
  <div class="row">
    <span class="area"><AreaGlyph area={n.channel} size={16} />{label ?? n.channelLabel}</span>
    <div class="main">
      <h3><button type="button" aria-expanded={open} onclick={ontoggle}>{n.title}</button></h3>
      {#if !open}<p class="line">{line}</p>{/if}
      <p class="meta">
        <span title={stamp(n.createdAt)}>{ago(n.createdAt)}</span>
        {#if waits}<span class="waits">{WAITING_LABEL[waits]}</span>{/if}
        {#if n.stale}<span class="past">Probably past its date</span>{/if}
      </p>
    </div>
    {#if !open}<div class="ans"><NoteAnswer {n} {busy} {fresh} {onrate} {onreason} /></div>{/if}
  </div>
  {#if open}<div class="full">{@render full()}</div>{/if}
</li>

<style>
  .item {
    border-bottom: 1px solid var(--line);
  }
  .row {
    display: grid;
    grid-template-columns: 116px minmax(0, 1fr) auto;
    align-items: start;
    gap: 4px 20px;
    padding: 14px 0;
  }
  .area {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding-top: 2px;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  h3 {
    margin: 0;
    font-family: inherit;
    font-size: var(--fs-body-lg);
    font-weight: 700;
    line-height: 1.25;
    letter-spacing: -0.015em;
    text-transform: none;
    color: var(--text-primary);
  }
  h3 button {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: inherit;
    text-align: left;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  h3 button:hover {
    color: var(--accent-text);
  }
  h3 button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  .line {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    margin: 3px 0 0;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    margin: 4px 0 0;
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .waits {
    color: var(--accent-text);
  }
  .past {
    color: var(--warn);
  }
  .ans {
    display: flex;
    justify-content: flex-end;
    padding-top: 2px;
  }
  .full {
    padding-bottom: 18px;
  }
  @media (max-width: 760px) {
    .row {
      grid-template-columns: minmax(0, 1fr);
      gap: 6px;
    }
    .ans {
      justify-content: flex-start;
      padding-top: 6px;
    }
    h3 button {
      min-height: 32px;
    }
  }
</style>
