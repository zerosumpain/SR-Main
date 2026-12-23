<script lang="ts">
  // ProofChain — the verification phases as links of a chain strung from the workshop wall to
  // the live site, a house. Snap any link: both ends drop and the house goes dark.
  // Mend it and the chain pulls taut and the lights come on (lib/paint/chain).
  //
  // Phase names are HTML under each link, so they read at any width; the drawing has no text.
  import { chain } from '../../../lib/paint/chain';
  import Living from '../Living.svelte';

  interface Link { id: string; label: string; text: string }
  interface Props {
    links: Link[];
    snapped: string | null;
    selected: string;
    onselect: (id: string) => void;
    onsnap: (id: string | null) => void;
  }
  let { links, snapped, selected, onselect, onsnap }: Props = $props();

  const brokeAt = $derived(snapped ? links.findIndex((l) => l.id === snapped) : -1);
  const at = $derived(links.findIndex((l) => l.id === selected));
  const stateOf = (i: number) => (brokeAt < 0 || i < brokeAt ? 'ok' : i === brokeAt ? 'broken' : 'dead');
</script>

<div class="pc">
  <div class="hung"><Living painting={chain} data={{ n: links.length, broken: brokeAt, selected: at }} says={brokeAt < 0 ? `A chain of ${links.length} links from a workshop wall to a house with its lights on.` : `The chain has snapped at ${links[brokeAt].label}, and the lights in the house are out.`} /></div>

  <ol>
    {#each links as l, i (l.id)}
      <li class={stateOf(i)}><button aria-pressed={l.id === selected} onclick={() => onselect(l.id)}><span class="no">{i + 1}</span><b>{l.label}</b></button></li>
    {/each}
  </ol>

  <div class="er-chips">
    <button class="er-btn" onclick={() => onsnap(snapped === selected ? null : selected)}>{snapped === selected ? 'Mend this link' : `Snap the ${links.find((l) => l.id === selected)?.label ?? ''} link`}</button>
    {#if snapped && snapped !== selected}<button class="er-btn quiet" onclick={() => onsnap(null)}>Mend the chain</button>{/if}
  </div>
</div>

<style>
  .pc { display: grid; gap: 22px; }
  .hung { height: clamp(200px, 27cqi, 400px); margin-inline: calc(-1 * var(--gutter)); }

  ol { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px; }
  li { flex: 1 1 130px; min-width: 0; }
  li button { width: 100%; height: 100%; display: grid; gap: 6px; align-content: start; padding: 12px; border: 0; border-top: 8px solid var(--c-ink); background: none; color: inherit; text-align: left; cursor: pointer; font: inherit; font-size: var(--fs-body); line-height: 1.2; }
  li button:hover { background: var(--p-line); }
  li button[aria-pressed='true'] { background: var(--c-ink); color: var(--c-cream); }
  .no { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(2rem, 3.6cqi, 3.5rem); line-height: 0.9; letter-spacing: var(--tracking-title); }
  .dead b { text-decoration: line-through; }
  .dead button { border-top-color: var(--p-line); }
</style>
