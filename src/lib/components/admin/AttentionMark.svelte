<script lang="ts">
  /**
   * The mark beside a section or page that wants looking at. Shape says how
   * much as well as colour: solid is urgent, outlined is waiting for you, and a
   * plain dot is worth a glance.
   */
  import { sayMark, type Mark } from './attention';

  let { mark, onInk = false }: { mark: Mark | null | undefined; onInk?: boolean } = $props();
</script>

{#if mark}
  <span class="mark" data-tone={mark.tone} class:dot={!mark.count} class:ink={onInk} title={sayMark(mark)}>
    <span aria-hidden="true">{mark.count > 9 ? '9+' : mark.count || ''}</span>
    <span class="vh">, {sayMark(mark)}</span>
  </span>
{/if}

<style>
  .mark {
    position: relative;
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    min-width: 20px;
    height: 20px;
    margin-left: 7px;
    vertical-align: middle;
    padding: 0 5px;
    border: 1.5px solid var(--accent);
    border-radius: 100px;
    font-family: var(--font-body);
    font-size: var(--fs-label-xs);
    font-weight: 700;
    line-height: 1;
    letter-spacing: 0;
    font-variant-numeric: tabular-nums;
    color: var(--accent-text);
  }
  .mark.ink {
    border-color: var(--accent-on-dark);
    color: var(--accent-on-dark);
  }
  .mark[data-tone='urgent'],
  .mark.ink[data-tone='urgent'] {
    border-color: var(--error);
    background: var(--error);
    color: var(--bg);
  }
  .mark.dot {
    min-width: 7px;
    width: 7px;
    height: 7px;
    padding: 0;
    border: 0;
    background: var(--text-muted);
  }
  .mark.ink.dot {
    background: var(--on-ink-70);
  }
  .vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  /* One soft ring when something urgent first shows, then still. */
  .mark[data-tone='urgent']::after {
    content: '';
    position: absolute;
    inset: -1.5px;
    border-radius: inherit;
    border: 2px solid var(--error);
    opacity: 0;
    animation: ring 1.1s var(--ease-out) 2;
  }
  @keyframes ring {
    from { opacity: 0.8; transform: scale(1); }
    to { opacity: 0; transform: scale(1.7); }
  }
  @media (prefers-reduced-motion: reduce) {
    .mark::after { animation: none; }
  }
</style>
