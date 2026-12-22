<script lang="ts">
  // A button and the small panel it opens. Closes on Escape, a press outside
  // (in the preview too) and when focus moves on.
  import { untrack, type Snippet } from 'svelte';
  import { useStudio } from './studio.svelte';

  interface Props {
    /** The button's words, and what it is called where they are hidden. */
    button: Snippet;
    label: string;
    /** `cta` for the one that commits. */
    kind?: 'btn' | 'cta';
    disabled?: boolean;
    align?: 'left' | 'right';
    width?: number;
    children: Snippet<[close: () => void]>;
  }
  let { button, label, kind = 'btn', disabled = false, align = 'left', width = 300, children }: Props = $props();
  const studio = useStudio();
  let open = $state(false);
  let root = $state<HTMLDivElement | null>(null);
  let trigger = $state<HTMLButtonElement | null>(null);
  const close = () => {
    open = false;
    trigger?.focus();
  };
  $effect(() => {
    void studio.touched;
    untrack(() => (open = false));
  });
  function onKey(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !open) return;
    e.stopPropagation();
    close();
  }
</script>

<!-- On the window: a row that takes itself away takes the focus with it. -->
<svelte:window onkeydowncapture={onKey} onpointerdown={(e) => open && !root?.contains(e.target as Node) && (open = false)} />

<div class="pop" bind:this={root} onfocusout={(e) => open && e.relatedTarget && !root?.contains(e.relatedTarget as Node) && (open = false)}>
  <button type="button" class="{kind} st-btn" bind:this={trigger} {disabled} aria-expanded={open} aria-label={label} title={label} onclick={() => (open = !open)}>{@render button()}</button>
  {#if open}
    <div class="panel {align}" style="--w: {width}px" role="group" aria-label={label}>{@render children(close)}</div>
  {/if}
</div>

<style>
  .pop {
    position: relative;
    flex: none;
  }
  .panel {
    position: absolute;
    top: calc(100% + 6px);
    z-index: 40;
    width: min(var(--w), 92vw);
    max-height: min(70vh, 640px);
    overflow: auto;
    box-sizing: border-box;
    background: var(--surface-card);
    border: 1px solid var(--line-strong);
  }
  .left {
    left: 0;
  }
  .right {
    right: 0;
  }
  /* A phone: across the screen, under the whole bar, wherever its button is. */
  @media (max-width: 899px) {
    .pop {
      position: static;
    }
    .panel {
      right: 8px;
      left: 8px;
      width: auto;
      max-height: min(60dvh, 640px);
    }
  }
</style>
