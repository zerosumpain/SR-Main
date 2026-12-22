<script lang="ts">
  /**
   * The frame the welcome and app-install pages share. Each is a small
   * WORKBENCH (decision 1): the system's PageFrame (site bar, grain, ink
   * footer, theme), a TitleBand that says where you are, then one band whose
   * single column holds the page's step cards.
   *
   * Before 2026-12-12 this frame drew its own hero and `w-*` card / button /
   * input classes. Those are now the system's `.card`, `.cta` / `.btn`,
   * `.text-input` and `.note`; what is left here is only what is genuinely the
   * welcome pages' own: the numbered step (`.w-num`), the numbered how-to list
   * (`.w-how`), the checkbox row and the QR well. They are `:global` under
   * `.welcome` because the cards are written in the pages, and Svelte would
   * prune a scoped selector with no match here.
   *
   * The site bar is HealthShell's, which reads the viewer and their reach
   * itself — so the pages no longer pass `isOwner` / `reach` down.
   */
  import type { Snippet } from 'svelte';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';

  let {
    path,
    kicker,
    title,
    lede = null,
    children,
  }: {
    /** Rendered after `strangeramblings.com`, e.g. `/welcome`. */
    path: string;
    kicker: string;
    title: string;
    lede?: string | null;
    children: Snippet;
  } = $props();
</script>

<PageFrame type="workbench" {path} footer={['strangeramblings.com' + path, 'Family and friends']}>
  {#snippet head()}
    <TitleBand {kicker} title={[title]} strap={lede} />
  {/snippet}
  <section class="band welcome">
    <div class="inner">
      <div class="stack w-col">
        {@render children()}
      </div>
    </div>
  </section>
</PageFrame>

<style>

  /* A step's number, beside its card title. */
  .welcome :global(.w-num) {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-body-lg);
    line-height: 1;
    color: var(--accent-text);
    min-width: 2ch;
    font-variant-numeric: tabular-nums;
  }
  .welcome :global(.w-title-row) {
    display: flex;
    align-items: baseline;
    gap: 12px;
  }

  /* A numbered how-to: the number, then the sentence. */
  .welcome :global(.w-how) {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 10px;
  }
  .welcome :global(.w-how li) {
    display: flex;
    gap: 12px;
    align-items: baseline;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
    line-height: 1.5;
  }

  /* Forms */
  .welcome :global(.w-field) {
    display: flex;
    flex-direction: column;
  }
  .welcome :global(.w-field .field-label) {
    margin-bottom: 6px;
  }
  .welcome :global(.w-field .text-input) {
    width: 100%;
    box-sizing: border-box;
  }
  .welcome :global(.text-input[aria-invalid='true']) {
    border-color: var(--error);
  }
  .welcome :global(textarea.text-input) {
    min-height: 5rem;
    resize: vertical;
  }
  .welcome :global(.w-check) {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .welcome :global(.w-check input) {
    width: 1.1rem;
    height: 1.1rem;
    accent-color: var(--text-primary);
  }

  /* A QR code is read by a camera: it keeps a light well in both themes so
     the code's dark modules stay dark on light, as a scanner expects. */
  .welcome :global(.w-qr) {
    align-self: center;
    border: 1px solid var(--line-strong);
    padding: 8px;
    background: var(--chrome-ink);
    line-height: 0;
  }
  .welcome :global(.w-qr img) {
    width: min(260px, 70vw);
    height: auto;
    image-rendering: pixelated;
  }
  /* A step card: its parts spaced by the card, not each by its own margin. */
  .welcome :global(.card) {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .welcome :global(.card > :is(.card-head, .note, .err, .card-body)) {
    margin: 0;
  }
  .welcome :global(.card .card-body + .card-body) {
    margin-top: 0;
  }
</style>
