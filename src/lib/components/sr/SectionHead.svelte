<script lang="ts">
  // THE section head — one of them. It merges the two that had drifted apart:
  // the /health original (`shell/SectionHead`, title 28–46px, strap 40ch) and
  // the daydream fork (24–40px, 44ch, an `aside` slot). The sizes are the
  // health ones, now tokens (`--fs-title-section`); the fork's `aside` stays,
  // because a head that owns a control (a CTA, a toggle) is a real need.
  //
  // A lettered kicker (`C / FORECAST · 90 DAYS`) belongs to REPORT pages only
  // (decision 2). On a workbench pass a plain kicker — lettering a tool's
  // panels implies an argument it is not making.
  //
  // The headline is an ARRAY OF LINES: where it folds is a typographic choice,
  // and passing a `<br>` through a prop would mean `{@html}` on copy.
  import type { Snippet } from 'svelte';
  import { registerContents } from './Layout.svelte';

  interface Props {
    kicker: string;
    title: string[];
    strap?: string | null;
    /** On an ink band: the kicker goes accent-on-dark and the strap cream. */
    dark?: boolean;
    /** Ignored since decision 11 (text fills its column); kept so callers still compile. */
    strapCh?: number;
    /** h2 unless the page needs another level. */
    level?: 2 | 3;
    id?: string;
    aside?: Snippet;
  }

  let { kicker, title, strap = null, dark = false, level = 2, id, aside = undefined }: Props = $props();

  // Inside a Layout, a top-level head is listed in the page's contents (the
  // index / reader layouts' rail) and gets an id to link to.
  // svelte-ignore state_referenced_locally
  const anchor = level === 2 ? registerContents({ id, label: title.join(' '), kicker }) : id;
</script>

<div class="sh sr-grid" data-kind="cols" class:dark class:split={!!(strap || aside)}>
  <div class="sh-left">
    <p class="sh-kicker">{kicker}</p>
    <svelte:element this={level === 3 ? 'h3' : 'h2'} class="sh-title" id={anchor}>
      {#each title as line, i (i)}{#if i > 0}<br />{/if}{line}{/each}
    </svelte:element>
  </div>
  {#if strap || aside}
    <div class="sh-right">
      {#if strap}<p class="sh-strap">{strap}</p>{/if}
      {#if aside}<div class="sh-aside">{@render aside()}</div>{/if}
    </div>
  {/if}
</div>

<style>
  /* Decision 11: text fills its column. The head is two columns (title,
     then strap) and the strap fills its column; to shorten a line, narrow the
     column, never cap the text. One column under 900px. */
  .sh {
    display: grid;
    --cols: 1;
    align-items: end;
    gap: 18px clamp(28px, 4vw, 64px);
    margin-bottom: var(--head-gap);
  }
  .sh.split {
    --cols: 2;
  }
  @media (max-width: 900px) {
    .sh.split {
      grid-template-columns: minmax(0, 1fr); --cols: 1;
    }
  }
  .sh-left {
    min-width: 0;
  }
  .sh-kicker {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    letter-spacing: var(--tracking-kicker);
    text-transform: var(--case-label);
    color: var(--text-secondary);
    margin: 0 0 14px;
  }
  .dark .sh-kicker {
    color: var(--accent-on-dark);
  }
  .sh-title {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-title-section);
    line-height: var(--lh-title);
    letter-spacing: var(--tracking-heading);
    word-spacing: 0.05em;
    text-transform: var(--case-title);
    margin: 0;
  }
  .sh-right {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
  }
  .sh-strap {
    font-size: var(--fs-body-sm);
    line-height: var(--lh-strap);
    color: var(--text-secondary);
    text-wrap: pretty;
    margin: 0;
  }
  .dark .sh-strap {
    color: var(--on-ink-70);
  }
  .sh-aside {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
</style>
