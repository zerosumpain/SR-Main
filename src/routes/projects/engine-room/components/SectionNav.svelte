<script lang="ts">
  // SectionNav — the bar every page sits under, and the chapter strip inside a part.
  //
  // The bar is the site's own (SiteHeader) under this study's name: the three parts are its
  // cells, and the plain-English / engineering switch, Ask and the theme are its tools. Inside
  // a part a second row lists its chapters as numbered stops. On a narrow screen the bar gives
  // the parts a row of their own; inside a part that row is the chapters', and the way back is
  // the way to the other parts.
  import { page } from '$app/state';
  import SiteHeader from '$lib/components/SiteHeader.svelte';
  import { currentIsOwner } from '$lib/nav/page-path';
  import { currentReach } from '$lib/nav/reach';
  import ThemeToggle from '$lib/components/sr/ThemeToggle.svelte';
  import { app } from '../lib/appState.svelte';
  import { cog } from '../lib/gear';
  import { B, PARTS, href, partById } from '../lib/nav';

  const pathname = $derived(page.url.pathname.replace(/\/$/, ''));
  const currentPart = $derived(PARTS.find((p) => pathname.startsWith(`${B}/${p.id}`))?.id ?? null);
  const part = $derived(currentPart ? partById(currentPart) : null);
  const currentLeaf = $derived(part ? part.leaves.find((l) => pathname === href(part.id, l.slug)) ?? null : null);
  const items = PARTS.map((p) => ({ label: p.name, href: href(p.id) }));
  /** The part's colour, on the bar as on its chapters and its posters. */
  const COLOUR = { daydream: 'pale', build: 'orange', app: 'olive' } as const;

  // On a phone the chapters are wider than the screen: bring the current one into view.
  let chapters = $state<HTMLElement>();
  $effect(() => {
    void pathname;
    const on = chapters?.querySelector<HTMLElement>('[aria-current]');
    if (chapters && on) chapters.scrollLeft = on.offsetLeft - (chapters.clientWidth - on.offsetWidth) / 2;
  });
</script>

<div class="bar" class:inside={!!part} data-surface="ink">
  <SiteHeader own={{ label: 'The Engine Room', href: B }} {items} ground={currentPart ? COLOUR[currentPart] : undefined} isOwner={currentIsOwner()} reach={currentReach()}>
    {#snippet mark()}
      <svg class="cog" viewBox="-50 -50 100 100"><path d={cog({ n: 10, r: 34, tooth: 13 }, 0, 14)} fill-rule="evenodd" /></svg>
    {/snippet}
    {#snippet right()}
      <span class="voice" role="group" aria-label="Explain it as">
        <button class="nav-tool" aria-pressed={app.narrative === 'eli5'} onclick={() => (app.narrative = 'eli5')} title="Plain English: what it does and why, no jargon">Plain</button>
        <button class="nav-tool" aria-pressed={app.narrative === 'research'} onclick={() => (app.narrative = 'research')} title="The engineering view: the same points, with the mechanism">Engineering</button>
      </span>
      <button class="nav-tool voice-one" onclick={() => (app.narrative = app.narrative === 'eli5' ? 'research' : 'eli5')}
              aria-label="Explain it in {app.narrative === 'eli5' ? 'engineering terms' : 'plain English'}">{app.narrative === 'eli5' ? 'Plain' : 'Engineering'}</button>
      <button class="nav-tool" onclick={() => (app.askOpen = true)}>Ask it</button>
      <ThemeToggle />
    {/snippet}
  </SiteHeader>

  {#if part}
    <nav class="chapters" bind:this={chapters} style="--c: var(--er-{part.id})" aria-label="Chapters in {part.name}">
      <a class="ch" class:on={!currentLeaf} href={href(part.id)} aria-current={!currentLeaf ? 'page' : undefined}>All of {part.name}</a>
      {#each part.leaves as l, i (l.slug)}
        <a class="ch" class:on={currentLeaf?.slug === l.slug} href={href(part.id, l.slug)}
           aria-current={currentLeaf?.slug === l.slug ? 'page' : undefined}><span class="c-no">{i + 1}</span>{l.label}</a>
      {/each}
    </nav>
  {/if}
</div>

<style>
  .bar { position: relative; background: var(--chrome-bg); }
  /* Not sticky in its own right: the layout's stack is. */
  .bar :global(.site-nav-bar) { position: relative; }
  .cog { fill: var(--accent-on-dark); animation: turn 18s linear infinite; }
  @keyframes turn { to { transform: rotate(1turn); } }
  .voice { display: flex; }
  .bar :global(.site-nav-bar .voice-one) { display: none; }

  /* Numbered stops, under the bar in every part. */
  .chapters { position: relative; display: flex; height: var(--bar-2); box-sizing: border-box; overflow-x: auto; scrollbar-width: none; padding: 0 var(--gutter); }
  .chapters::-webkit-scrollbar { display: none; }
  .ch { flex: none; display: inline-flex; align-items: center; gap: 6px; padding: 0 11px; text-decoration: none; color: var(--fg-2); font-size: var(--fs-nav); white-space: nowrap; }
  .ch:first-child { margin-left: -11px; }
  .ch:hover { color: var(--fg); }
  .ch.on { background: var(--c); color: var(--chrome-bg); font-weight: 700; }
  .c-no { font-family: var(--font-mono); font-size: var(--fs-label-xs); }

  @media (max-width: 1100px) {
    .inside :global(.site-nav-bar.two) { height: var(--bar); }
    .inside :global(.site-nav-bar .hdr-cells) { display: none; }
    .inside :global(.site-nav-bar .hdr-back.in-strip) {
      display: inline-flex;
    }
  }
  @media (max-width: 640px) {
    /* One button that says which it is, and changes it. */
    .voice { display: none; }
    .bar :global(.site-nav-bar .voice-one) { display: inline-flex; }
    /* Inside a part the second row is the chapters', and the cog stands for the name. */
    .inside :global(.site-nav-bar.two .hdr-right) { position: static; }
    .inside :global(.hdr-name.marked .word) { display: none; }
  }
</style>
