<script lang="ts">
  /**
   * One section of a legal page (/privacy, /tos): a band, a lettered section
   * head (decision 2: lettered kickers on Reports), then the prose at a
   * reading measure. With no `title` it is the document's opening band —
   * prose only.
   */
  import type { Snippet } from 'svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';

  let {
    letter = null,
    kicker = '',
    title = null,
    tint = false,
    children,
  }: { letter?: string | null; kicker?: string; title?: string | null; tint?: boolean; children: Snippet } = $props();
</script>

<section class="band tight" class:tint>
  <div class="inner">
    {#if title}<SectionHead kicker={letter ? `${letter} / ${kicker}` : kicker} title={[title]} />{/if}
    <div class="legal-body">
      {@render children()}
    </div>
  </div>
</section>

<style>
  .legal-body {
    max-width: 68ch;
    font-family: var(--font-body);
    font-size: var(--fs-body);
    line-height: 1.65;
    color: var(--text-secondary);
  }
  .legal-body :global(p),
  .legal-body :global(ul) {
    margin: 0 0 1rem;
  }
  .legal-body :global(p:last-child) {
    margin-bottom: 0;
  }
  .legal-body :global(ul) {
    padding-left: 1.25rem;
    list-style: square;
  }
  .legal-body :global(li) {
    margin-bottom: 0.4rem;
  }
  .legal-body :global(a) {
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 2px;
    overflow-wrap: anywhere;
  }
  .legal-body :global(strong) {
    color: var(--text-primary);
  }
  .legal-body :global(code) {
    font-family: var(--font-code);
    font-size: var(--fs-body-sm);
  }
</style>
