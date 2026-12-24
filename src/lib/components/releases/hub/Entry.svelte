<script lang="ts">
  // One line of the log, for either reader: what kind of change, what it is
  // called, what it did. With `ontoggle` the whole line opens.
  import type { Snippet } from 'svelte';
  import KindTag from './KindTag.svelte';

  interface Props {
    /** The kinds it carried, the leading one first. */
    kinds: string[];
    title: string;
    summary?: string | null;
    open?: boolean;
    ontoggle?: () => void;
    /** The facts under it. */
    facts?: Snippet;
    children?: Snippet;
  }
  let { kinds, title, summary = null, open = false, ontoggle, facts, children }: Props = $props();
</script>

<article class="entry" class:open class:opens={!!ontoggle}>
  <div class="line">
    <div class="kinds">{#each kinds.slice(0, 1) as k (k)}<KindTag kind={k} />{:else}<span class="none">No summary</span>{/each}{#if kinds.length > 1}<span class="more" title={kinds.slice(1).join(', ')}>+{kinds.length - 1}</span>{/if}</div>
    <div class="words">
      <h4>{#if ontoggle}<button type="button" aria-expanded={open} onclick={ontoggle}>{title}</button>{:else}{title}{/if}</h4>
      {#if summary}<p class:short={!!ontoggle && !open}>{summary}</p>{/if}
      {#if facts}<div class="facts">{@render facts()}</div>{/if}
    </div>
    {#if ontoggle}<span class="sign" aria-hidden="true"></span>{/if}
  </div>
  {#if children && (open || !ontoggle)}<div class="inside">{@render children()}</div>{/if}
</article>

<style>
  .entry { border-bottom: 1px solid var(--line-strong); }
  .line { position: relative; display: flex; gap: 18px; padding: 15px 0 16px; }
  .kinds { flex: none; display: flex; align-items: flex-start; gap: 7px; width: 8.25rem; padding-top: 1px; }
  .more, .none { padding: 3px 0; font-size: var(--fs-label); line-height: 1.3; color: var(--text-muted); }
  .words { flex: 1; min-width: 0; }
  h4 { margin: 0; font-family: var(--font-body); font-size: var(--fs-body-lg); font-weight: 700; line-height: 1.28; color: var(--text-primary); overflow-wrap: anywhere; }
  button { padding: 0; border: 0; border-radius: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  button::after { content: ''; position: absolute; inset: 0; }
  button:focus-visible { outline: none; }
  button:focus-visible::after { outline: 3px solid var(--accent); outline-offset: -3px; }
  .words p { margin: 4px 0 0; font-size: var(--fs-body-sm); line-height: 1.5; color: var(--text-secondary); overflow-wrap: anywhere; }
  .short { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
  .facts { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; margin-top: 9px; font-size: var(--fs-label); line-height: 1.4; color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .opens .line:hover { background: var(--surface-sunken); }
  .opens .line:hover button { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 0.16em; }
  /* A plus that turns into a minus. */
  .sign { flex: none; width: 15px; height: 15px; margin: 5px 6px 0 0; background: linear-gradient(currentcolor 0 0) center / 100% 2px no-repeat, linear-gradient(currentcolor 0 0) center / 2px 100% no-repeat; }
  .open .sign { background-size: 100% 2px, 0 0; }
  .inside { padding: 0 0 28px calc(8.25rem + 18px); }
  @media (max-width: 760px) {
    .line { flex-wrap: wrap; gap: 8px 12px; }
    .kinds { flex: 1; width: auto; }
    .words { order: 1; flex: 1 0 100%; }
    .inside { padding-left: 0; }
  }
</style>
