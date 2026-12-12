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

  interface Props {
    kicker: string;
    title: string[];
    strap?: string | null;
    /** On an ink band: the kicker goes accent-on-dark and the strap cream. */
    dark?: boolean;
    /** Measure of the standfirst. */
    strapCh?: number;
    /** h2 unless the page needs another level. */
    level?: 2 | 3;
    id?: string;
    aside?: Snippet;
  }

  let { kicker, title, strap = null, dark = false, strapCh = 40, level = 2, id, aside = undefined }: Props = $props();
</script>

<div class="sh" class:dark>
  <div class="sh-left">
    <p class="sh-kicker">{kicker}</p>
    <svelte:element this={level === 3 ? 'h3' : 'h2'} class="sh-title" {id}>
      {#each title as line, i (i)}{#if i > 0}<br />{/if}{line}{/each}
    </svelte:element>
  </div>
  {#if strap || aside}
    <div class="sh-right" style="max-width: {strapCh}ch">
      {#if strap}<p class="sh-strap">{strap}</p>{/if}
      {#if aside}<div class="sh-aside">{@render aside()}</div>{/if}
    </div>
  {/if}
</div>

<style>
  .sh {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 28px;
    flex-wrap: wrap;
    margin-bottom: var(--head-gap);
  }
  .sh-left {
    min-width: 0;
  }
  .sh-kicker {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    letter-spacing: var(--tracking-kicker);
    text-transform: uppercase;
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
    line-height: var(--lh-display);
    letter-spacing: var(--tracking-display);
    text-transform: uppercase;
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
