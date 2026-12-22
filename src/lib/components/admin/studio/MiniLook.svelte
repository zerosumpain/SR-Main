<script lang="ts">
  // A design in miniature, drawn from its own values: its page, its top bar,
  // its headline and text faces, its highlight colour and its corners.
  import { fontById } from '$lib/design/themes';
  import type { Palette } from '$lib/design/themes';

  interface Props {
    palette: Required<Palette>;
    accent: string;
    display: string;
    body: string;
    weight: number;
    /** Card corners in the design, in px. */
    corners?: number;
    text?: string;
  }
  let { palette, accent, display, body, weight, corners = 0, text = 'The quick brown fox' }: Props = $props();
  const face = (id: string) => fontById(id)?.stack ?? 'inherit';
</script>

<span
  class="mini"
  style="--g: {palette.ground}; --i: {palette.ink}; --c: {palette.chrome}; --a: {accent}; --radius-card: {Math.min(10, corners * 0.7)}px; --font-display: {face(display)}; --font-display-weight: {weight}; --font-body: {face(body)}"
  aria-hidden="true"
>
  <span class="bar"></span>
  <span class="hl">Aa</span>
  {#if text}<span class="tx">{text}</span>{/if}
  <span class="dot"></span>
</span>

<style>
  .mini {
    position: relative;
    display: grid;
    align-content: start;
    gap: 4px;
    width: 100%;
    min-height: 56px;
    padding: 14px 8px 6px;
    box-sizing: border-box;
    overflow: hidden;
    background: var(--g);
    color: var(--i);
    border: 1px solid var(--line-hair);
    border-radius: var(--radius-card);
  }
  .bar {
    position: absolute;
    inset: 0 0 auto 0;
    height: 8px;
    background: var(--c);
  }
  .hl {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 22px;
    line-height: 1;
  }
  .tx {
    font-family: var(--font-body);
    font-size: var(--fs-label-xs);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    opacity: 0.8;
  }
  .dot {
    position: absolute;
    right: 8px;
    top: 20px;
    width: 10px;
    height: 10px;
    border-radius: 100px;
    background: var(--a);
  }
</style>
