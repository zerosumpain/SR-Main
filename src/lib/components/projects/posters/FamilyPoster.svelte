<script lang="ts">
  // One family of projects: its name, a block for each, a tile for each, and
  // the next family's block, which is what the page opens through.
  import type { Snippet } from 'svelte';
  import Track from '$lib/components/now/Track.svelte';
  import { emVar, wordEms } from '$lib/design/word-width';
  import type { ProjectEntry } from '$lib/projects/views';
  import Block from './Block.svelte';
  import { across, type Family } from './posters';
  import Tile from './Tile.svelte';

  interface Props {
    family: Family;
    entries: ProjectEntry[];
    next: Family | null;
    owner: boolean;
    controls: Snippet<[ProjectEntry]>;
  }
  let { family: f, entries, next, owner, controls }: Props = $props();
</script>

<Track id={f.at}>
  <section class="poster pf-poster" data-ground={f.ground} aria-labelledby="{f.at}-t">
    <header>
      <h2 id="{f.at}-t" style="--em: {emVar(wordEms(f.title))}">{f.title}</h2>
      <div class="pf-side">
        <p class="say">{f.says}</p>
        <p class="pf-count"><b>{entries.length}</b><span class="pf-row" aria-hidden="true">{#each entries as e (e.key)}<i></i>{/each}</span></p>
      </div>
    </header>
    {#if entries.length}
      <div class="pf-tiles" class:few={entries.length < 3} role="list" style="--across: {across(entries.length)}">
        {#each entries as e, i (e.key)}<Tile {e} {i} few={entries.length < 3} {owner} {controls} />{/each}
      </div>
    {:else}
      <p class="say">Nothing here yet. Only I can see this poster while it’s empty.</p>
    {/if}
    {#if next}
      <a class="pf-next" href="#{next.at}"><span class="label">Next: {next.title}</span><span class="pf-block" data-cut-from data-cut-part="next"><Block family={next.id} /></span></a>
    {/if}
  </section>
</Track>

<style>
  .pf-poster { --tiles: clamp(10px, 1vw, 16px); box-sizing: border-box; container-type: inline-size; overflow: clip; display: flex; flex-direction: column; gap: clamp(20px, 2.2vw, 34px); min-height: calc(100svh - var(--site-nav-height)); padding: clamp(24px, 2.6vw, 40px) var(--gutter); }
  header { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px clamp(28px, 4vw, 64px); }
  h2 { flex: none; margin: 0 0 0 -0.04em; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: min(9rem, calc((100cqi - 2 * var(--gutter)) * 0.64 / var(--em))); line-height: 0.8; letter-spacing: var(--tracking-title); text-transform: uppercase; white-space: nowrap; padding-bottom: 0.04em; }
  .pf-side { flex: 1; min-width: 0; display: grid; gap: 12px; }
  .pf-count { display: flex; align-items: center; gap: 12px; margin: 0; }
  .pf-count b { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-lg, 2rem); line-height: 1; letter-spacing: var(--tracking-title); }
  .pf-row { flex: 1; display: flex; flex-wrap: wrap; gap: 5px; }
  .pf-row i { width: 16px; height: 16px; background: var(--p-text); }
  .pf-tiles { flex: 1; display: flex; flex-wrap: wrap; align-items: stretch; gap: var(--tiles); }
  /* One or two are only as tall as they need, in the middle of the poster. */
  .few { align-items: center; }
  .pf-next { align-self: flex-end; display: flex; align-items: flex-end; gap: 16px; color: inherit; text-decoration: none; }
  /* It is what the cut opens through. On a page that simply scrolls, what it names is just below. */
  :global([data-plain]) .pf-next { display: none; }
  .pf-next:hover .label { text-decoration: underline; text-decoration-thickness: 3px; text-underline-offset: 0.25em; }
  .pf-block { flex: none; width: 64px; height: 64px; transition: transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.4); }
  .pf-next:hover .pf-block { transform: translateY(-8px); }
  :global([data-cuts]) .pf-poster { padding-bottom: calc(clamp(24px, 2.6vw, 40px) + 100lvh - 100svh); }
  @media (max-width: 820px) {
    header { flex-direction: column; align-items: stretch; }
    h2 { font-size: min(5rem, calc((100cqi - 2 * var(--gutter)) * 0.98 / var(--em))); }
  }
</style>
