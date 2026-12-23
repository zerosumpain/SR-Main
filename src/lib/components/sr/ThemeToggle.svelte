<script lang="ts">
  // Night ↔ paper, for every page that has moved onto the design system. It
  // only renders where a site theme exists (inside the root layout), and only
  // a themed PageFrame mounts it, so it never offers a switch that does
  // nothing. A drawn half-disc, half ink and half paper; the name of the
  // ground you would GO to is its label and its tooltip.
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
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="3" />
      <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
    </svg>
  </button>
{/if}

<style>
  /* It sits in the ink bar, so it speaks the bar's register: never a paper token. */
  .sr-theme {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    box-sizing: border-box;
    width: var(--bar, 44px);
    height: var(--bar, 44px);
    padding: 0;
    border: 0;
    border-radius: 0;
    background: none;
    color: var(--on-ink-80);
    cursor: pointer;
  }
  .sr-theme:hover {
    color: var(--chrome-ink);
    background: var(--on-ink-12);
  }
  .sr-theme svg {
    display: block;
    transition: transform var(--t-fast) var(--ease-out);
  }
  .sr-theme:hover svg {
    transform: rotate(180deg);
  }
  .sr-theme:focus-visible {
    outline: 3px solid var(--accent-on-dark);
    outline-offset: -3px;
  }
  @media (prefers-reduced-motion: reduce) {
    .sr-theme svg {
      transition: none;
    }
  }
</style>
