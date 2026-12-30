<script lang="ts">
  // One run as a tile: its question, what came of it and where it stands.
  import type { RunCard } from '$lib/research/view.server';
  import { fullDate, plainWords, wayWords, whenWords } from '$lib/research/words/board';

  let { card }: { card: RunCard } = $props();
</script>

<article class="tile">
  <p class="top">
    <span>{wayWords(card)}</span>
    {#if card.newCount}<strong>{card.newCount} new</strong>{/if}
  </p>
  <h3><a href={card.href}>{card.topic}</a></h3>
  {#if card.summary}<p class="text">{plainWords(card.summary)}</p>{/if}
  <p class="meta">
    <span>{card.sentence}</span>
    <span title={fullDate(card.completedAt ?? card.createdAt)}>{whenWords(card.completedAt ?? card.createdAt)}</span>
  </p>
</article>

<style>
  .tile {
    position: relative;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    height: 100%;
    min-width: 0;
    padding: 16px 18px;
    border-radius: var(--radius-card);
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
  .top strong {
    color: var(--accent-text);
  }
  h3 {
    margin: 10px 0 8px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.14;
    letter-spacing: var(--tracking-display);
    text-transform: none;
    overflow-wrap: anywhere;
  }
  h3 a {
    color: var(--text-primary);
    text-decoration: none;
  }
  /* The link covers the tile. */
  h3 a::after {
    content: '';
    position: absolute;
    inset: 0;
  }
  .text {
    display: -webkit-box;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    -webkit-box-orient: vertical;
    overflow: hidden;
    margin: 0 0 12px;
    font-size: var(--fs-body-sm);
    line-height: 1.45;
    overflow-wrap: anywhere;
  }
  .meta {
    display: grid;
    gap: 2px;
    margin: auto 0 0;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
</style>
