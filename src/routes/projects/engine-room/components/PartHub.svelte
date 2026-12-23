<script lang="ts">
  // PartHub — the three part pages. The part's claim as a poster in the part's own colour,
  // with its drawing standing in it; whatever the part can show live, on the dark page; and
  // its chapters as a row of slabs, each led by the question it answers, so a visitor can
  // pick by curiosity rather than by jargon.
  import type { Snippet } from 'svelte';
  import { partById, href, PARTS, type PartId } from '../lib/nav';
  import { emVar, longestEms } from '$lib/design/word-width';
  import Band from './kit/Band.svelte';
  import HoldStill from '$lib/components/now/HoldStill.svelte';

  interface Props {
    part: PartId;
    /** The hero illustration. It stands on the poster's right, and bleeds off if it likes. */
    art?: Snippet;
    /** The drawing stands on the poster's bottom edge. */
    floor?: boolean;
    /** Live figures, on the band under the hero. */
    children?: Snippet;
    /** Anything after the chapter list. */
    after?: Snippet;
  }
  let { part, art, floor = false, children, after }: Props = $props();
  const p = $derived(partById(part));
  const index = $derived(PARTS.findIndex((x) => x.id === part));
</script>

<Band ground="part" {part} pad="none">
  <div class="hub">
    <div class="hub-words">
      <p class="label">Part {index + 1} of {PARTS.length}: {p.name}</p>
      <h1 class="title hub-title" style="--em: {emVar(longestEms(p.headline))}">{#each p.headline as line, i (i)}<span>{line}</span>{' '}{/each}</h1>
      <p class="say">{p.lede}</p>
      <div class="hub-still"><HoldStill /></div>
    </div>
    {#if art}<div class="hub-art" class:floor>{@render art()}</div>{/if}
  </div>
</Band>

{#if children}<Band ground="ink">{@render children()}</Band>{/if}

<Band ground="cream">
  <header class="ch-head">
    <p class="label">Inside {p.name}</p>
    <h2 class="title">{p.leaves.length} questions, one chapter each</h2>
  </header>
  <ol class="ch-list">
    {#each p.leaves as l, i (l.slug)}
      <li>
        <a class="ch-row" href={href(p.id, l.slug)}>
          <span class="ch-no" aria-hidden="true">{i + 1}</span>
          <span class="ch-ask"><b>{l.ask}</b><span class="label">{l.label}</span></span>
          <span class="ch-blurb">{l.blurb}.<span>{l.instrument}.</span></span>
          <svg class="ch-go" viewBox="0 0 100 80" aria-hidden="true"><path d="M0 26H54V0L100 40L54 80V54H0Z" /></svg>
        </a>
      </li>
    {/each}
  </ol>
  {#if after}{@render after()}{/if}
  {#if index < PARTS.length - 1}
    {@const nxt = PARTS[index + 1]}
    <p class="say ch-onward">Then <a href={href(nxt.id)}>part {index + 2}, {nxt.name}</a>. {nxt.strap}.</p>
  {/if}
</Band>

<style>
  .hub { position: relative; min-height: min(calc(100svh - var(--site-nav-height)), 1000px); display: flex; align-items: stretch; gap: 24px; padding-block: var(--gutter); box-sizing: border-box; }
  .hub-words { position: relative; z-index: 1; container-type: inline-size; flex: 1.15 1 0; min-width: 0; display: flex; flex-direction: column; gap: 22px; }
  .hub-title { --title: min(calc(100cqi / var(--em) * 0.97), 21svh); line-height: 0.88; margin-block: auto 0; }
  .hub-title span { display: block; }
  .hub-art { flex: 1 1 0; min-width: 0; display: grid; align-items: center; }
  .floor { align-items: end; margin-bottom: calc(-1 * var(--gutter)); }

  .ch-head { display: grid; gap: 14px; margin-bottom: clamp(28px, 3.4vw, 52px); }
  .ch-head .title { --title: clamp(2.25rem, 5cqi, 5rem); }
  .ch-list { list-style: none; margin: 0; padding: 0; }
  .ch-row { display: grid; grid-template-columns: minmax(64px, auto) minmax(0, 1.3fr) minmax(0, 1fr) auto; gap: 8px clamp(18px, 2.4cqi, 40px); align-items: center; padding: clamp(18px, 2vw, 30px) var(--gutter); margin-inline: calc(-1 * var(--gutter)); border-top: 4px solid var(--p-text); text-decoration: none; color: inherit; }
  .ch-list li:last-child .ch-row { border-bottom: 4px solid var(--p-text); }
  .ch-row:hover, .ch-row:focus-visible { background: var(--p-text); color: var(--p-ground); }
  .ch-no { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(3.5rem, 7cqi, 7rem); line-height: 0.76; letter-spacing: var(--tracking-title); padding-block: 0.06em; }
  .ch-ask { display: grid; gap: 8px; }
  .ch-ask b { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(1.5rem, 2.5cqi, 2.5rem); line-height: 1; letter-spacing: -0.035em; text-wrap: balance; }
  .ch-blurb { display: grid; gap: 6px; font-size: var(--fs-body); line-height: 1.4; }
  .ch-blurb span { font-size: var(--fs-body-sm); opacity: 0.86; }
  .ch-go { width: clamp(40px, 4.4cqi, 72px); fill: var(--p-mark); transition: transform 0.4s var(--er-ease); }
  .ch-row:hover .ch-go { transform: translateX(10px); }
  .ch-list + .ch-onward, .ch-onward { padding-top: 28px; }
  @container (max-width: 820px) {
    .hub { flex-direction: column; min-height: 0; }
    .hub-title { margin-block: 0; }
    .hub-words, .hub-art { flex: none; }
    .ch-row { grid-template-columns: 56px minmax(0, 1fr); align-items: start; }
    .ch-blurb { grid-column: 2; }
    .ch-go { display: none; }
  }
</style>
