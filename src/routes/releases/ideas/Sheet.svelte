<script lang="ts">
  // One poster of the site page: a flat ground, a headline as wide as it can
  // be, and what it says beside it. The same head as a family on /projects.
  import type { Snippet } from 'svelte';
  import { registerContents } from '$lib/components/sr/Layout.svelte';
  import { emVar, wordEms } from '$lib/design/word-width';

  let { ground, id, title, side, children }: { ground: string; id: string; title: string; side: Snippet; children: Snippet } = $props();
  // svelte-ignore state_referenced_locally
  const anchor = registerContents({ id, label: title, kicker: '' });
</script>

<section class="sheet" data-ground={ground} aria-labelledby={anchor}>
  <div class="in">
    <header>
      <h2 id={anchor} style="--em: {emVar(wordEms(title))}">{title}</h2>
      <div class="side">{@render side()}</div>
    </header>
    {@render children()}
  </div>
</section>

<style>
  .sheet { padding: clamp(28px, 3.4vw, 56px) var(--gutter) clamp(36px, 4.4vw, 72px); }
  .in { container-type: inline-size; max-width: var(--page-max-wide); margin: 0 auto; display: grid; grid-template-columns: minmax(0, 1fr); gap: clamp(24px, 3vw, 44px); }
  header { display: flex; align-items: flex-end; gap: 16px clamp(28px, 4vw, 64px); }
  h2 { flex: none; margin: 0 0 0 -0.04em; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: min(8rem, calc(100cqi * 0.6 / var(--em))); line-height: 0.82; letter-spacing: var(--tracking-title); text-transform: uppercase; white-space: nowrap; }
  .side { flex: 1; min-width: 0; display: grid; gap: 8px; }
  .side :global(p) { margin: 0; font-size: var(--fs-body-lg); line-height: 1.4; }
  .side :global(.soft) { font-size: var(--fs-body); color: var(--p-soft); }
  @media (max-width: 820px) {
    header { flex-direction: column; align-items: stretch; }
    h2 { font-size: min(5rem, calc(100cqi * 0.98 / var(--em))); }
  }
</style>
