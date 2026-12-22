<script lang="ts">
  // Night ↔ paper, for every page that has moved onto the design system. It
  // only renders where a site theme exists (inside the root layout), and only
  // a themed PageFrame mounts it, so it never offers a switch that does
  // nothing. The label names the ground you would GO to, as /health's does.
  import { useSiteTheme } from '$lib/theme/site-theme.svelte';

  let { onchange }: { onchange?: (next: 'day' | 'night') => void } = $props();

  const theme = useSiteTheme();
  const next = $derived(theme?.value === 'day' ? 'night' : 'day');
</script>

{#if theme}
  <button
    type="button"
    class="sr-theme"
    aria-label={next === 'day' ? 'Switch to the paper theme' : 'Switch to the night theme'}
    title={next === 'day' ? 'Paper' : 'Night'}
    onclick={() => {
      theme.set(next);
      onchange?.(theme.value);
    }}
  >
    <span class="sr-theme-glyph" aria-hidden="true"></span>
    <span class="sr-theme-word">{next === 'day' ? 'Light' : 'Night'}</span>
  </button>
{/if}

<style>
  /* It sits in the ink bar, so it speaks the bar's register: cream alphas and
     the accent partner for on-dark, never a paper token. */
  .sr-theme {
    display: inline-flex;
    align-items: center;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-chip);
    text-transform: var(--case-control);
    color: var(--on-ink-70);
    background: transparent;
    border: 1px solid var(--on-ink-30);
    border-radius: var(--radius-control);
    padding: 5px 10px;
    cursor: pointer;
    white-space: nowrap;
    transition:
      color var(--t-colour) var(--ease-out),
      border-color var(--t-border) var(--ease-out);
  }
  .sr-theme:hover {
    color: var(--chrome-ink);
    border-color: var(--accent-on-dark);
  }
  /* On a phone the bar has no room for the word: a drawn half-filled square
     (no emoji) stands in for it, and the aria-label still names the switch. */
  .sr-theme-glyph {
    display: none;
    width: 12px;
    height: 12px;
    border: 1px solid currentColor;
    background: linear-gradient(90deg, currentColor 50%, transparent 50%);
  }
  @media (max-width: 560px) {
    .sr-theme {
      padding: 5px 7px;
    }
    .sr-theme-glyph {
      display: block;
    }
    .sr-theme-word {
      display: none;
    }
  }
  .sr-theme:focus-visible {
    outline: var(--focus-w) solid var(--accent-on-dark);
    outline-offset: 2px;
  }
</style>
