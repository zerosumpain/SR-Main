<script lang="ts">
  import { renderCited } from './cite';

  let {
    text,
    sources,
    onSource,
    inline = false,
  }: {
    text: string;
    sources: Array<{ number: number; title: string }>;
    onSource: (number: number) => void;
    inline?: boolean;
  } = $props();

  const titles = $derived(new Map(sources.map((s) => [s.number, s.title])));
  const html = $derived(renderCited(text, titles, inline));

  function pressed(e: MouseEvent) {
    const button = (e.target as Element).closest<HTMLElement>('button[data-cite]');
    if (button) onSource(Number(button.dataset.cite));
  }
</script>

<!-- The buttons inside are real buttons; this only hears which one was pressed. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<svelte:element this={inline ? 'span' : 'div'} class="md" class:inline onclick={pressed}>{@html html}</svelte:element>

<style>
  .md { font-size: var(--fs-body); line-height: 1.62; color: var(--text-primary); overflow-wrap: anywhere; }
  .md.inline { font-size: inherit; line-height: inherit; }
  .md :global(h1),
  .md :global(h2),
  .md :global(h3),
  .md :global(h4) { margin: 1.4rem 0 0.5rem; font-size: var(--fs-body-lg); font-weight: 700; line-height: 1.25; }
  .md :global(> :first-child) { margin-top: 0; }
  .md :global(> :last-child) { margin-bottom: 0; }
  .md :global(p) { margin: 0 0 0.8rem; }
  .md :global(ul),
  .md :global(ol) { margin: 0 0 0.8rem; padding-left: 1.25rem; }
  .md :global(li) { margin-bottom: 0.3rem; }
  .md :global(a) { color: inherit; text-underline-offset: 3px; }
  .md :global(blockquote) { margin: 0 0 0.8rem; padding-left: 12px; border-left: 3px solid var(--line-strong); }
  .md :global(table) { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; margin-bottom: 0.8rem; }
  .md :global(th),
  .md :global(td) { padding: 6px 10px; border: 1px solid var(--line-strong); text-align: left; vertical-align: top; }
  .md :global(pre) { overflow-x: auto; }
  /* A small mark to look at, a 44px tall target to press. */
  .md :global(.cite) {
    position: relative;
    margin: 0 1px;
    min-width: 24px;
    padding: 0 5px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-control);
    background: none;
    color: var(--accent-text);
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    line-height: 1.6;
    vertical-align: baseline;
    cursor: pointer;
  }
  .md :global(.cite::after) { content: ''; position: absolute; left: -1px; right: -1px; top: -12px; bottom: -12px; }
  .md :global(.cite:hover) { background: var(--text-primary); color: var(--bg); }
  .md :global(.cite:focus-visible) { outline: 2px solid var(--accent); outline-offset: 1px; }
</style>
