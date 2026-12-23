<script lang="ts">
  // SectionNav — the bar every page sits under, and the chapter strip inside a part.
  //
  // One row: home and the way back, the study's name, the three parts in their own colours,
  // the plain-English / engineering switch, Ask and the theme. It is one row and no more
  // because the posters under it are a window high less this bar. Inside a part a second row
  // lists its chapters as numbered stops. Under about eleven hundred pixels the parts fold
  // into one drawer, which also carries the switch.
  import type { Snippet } from 'svelte';
  import { page } from '$app/state';
  import ThemeToggle from '$lib/components/sr/ThemeToggle.svelte';
  import { app } from '../lib/appState.svelte';
  import { cog } from '../lib/gear';
  import { B, PARTS, href, partById } from '../lib/nav';

  // The way home is the layout's to give: the site's nav test looks for it there.
  let { back }: { back: Snippet } = $props();

  const pathname = $derived(page.url.pathname.replace(/\/$/, ''));
  const atIndex = $derived(pathname === B);
  const currentPart = $derived(PARTS.find((p) => pathname.startsWith(`${B}/${p.id}`))?.id ?? null);
  const part = $derived(currentPart ? partById(currentPart) : null);
  const currentLeaf = $derived(part ? part.leaves.find((l) => pathname === href(part.id, l.slug)) ?? null : null);
  const label = $derived(atIndex ? 'Overview' : currentLeaf ? currentLeaf.label : part ? part.name : 'Contents');

  let menuOpen = $state(false);
  $effect(() => { void pathname; menuOpen = false; });

  // On a phone the chapters are wider than the screen: bring the current one into view.
  let chapters = $state<HTMLElement>();
  $effect(() => {
    void pathname;
    const on = chapters?.querySelector<HTMLElement>('[aria-current]');
    if (chapters && on) chapters.scrollLeft = on.offsetLeft - (chapters.clientWidth - on.offsetWidth) / 2;
  });
</script>

{#snippet voice(long: boolean)}
  <div class="seg" role="group" aria-label="Explain it as">
    <button class:on={app.narrative === 'eli5'} aria-pressed={app.narrative === 'eli5'} onclick={() => (app.narrative = 'eli5')}
            title="Plain English: what it does and why, no jargon">{long ? 'Plain English' : 'Plain'}</button>
    <button class:on={app.narrative === 'research'} aria-pressed={app.narrative === 'research'} onclick={() => (app.narrative = 'research')}
            title="The engineering view: the same points, with the mechanism">Engineering</button>
  </div>
{/snippet}

<div class="bar" data-surface="ink">
  <div class="row">
    <div class="back">{@render back()}</div>
    <a class="er-brand" href={B} aria-label="The Engine Room, overview">
      <svg class="mark" viewBox="-50 -50 100 100" aria-hidden="true"><path d={cog({ n: 10, r: 34, tooth: 13 }, 0, 14)} fill-rule="evenodd" /></svg>
      <span class="b-name">The Engine Room</span>
    </a>

    <nav class="parts" aria-label="Parts">
      {#each PARTS as p (p.id)}
        <a class="part" class:on={currentPart === p.id} style="--c: var(--er-{p.id})" href={href(p.id)} title={p.strap}
           aria-current={currentPart === p.id && !currentLeaf ? 'page' : undefined}>{p.name}</a>
      {/each}
    </nav>

    <div class="tools">
      <div class="wide">{@render voice(false)}</div>
      <button class="ask" onclick={() => (app.askOpen = true)}>Ask it</button>
      <ThemeToggle />
      <button class="burger" onclick={() => (menuOpen = !menuOpen)} aria-expanded={menuOpen} aria-controls="er-drawer">
        <span class="bg-cur">{label}</span>
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M2 5h16M2 10h16M2 15h16" stroke="currentColor" stroke-width="3" /></svg>
      </button>
    </div>
  </div>

  {#if part}
    <nav class="chapters" bind:this={chapters} style="--c: var(--er-{part.id})" aria-label="Chapters in {part.name}">
      <a class="ch" class:on={!currentLeaf} href={href(part.id)} aria-current={!currentLeaf ? 'page' : undefined}>All of {part.name}</a>
      {#each part.leaves as l, i (l.slug)}
        <a class="ch" class:on={currentLeaf?.slug === l.slug} href={href(part.id, l.slug)}
           aria-current={currentLeaf?.slug === l.slug ? 'page' : undefined}><span class="c-no">{i + 1}</span>{l.label}</a>
      {/each}
    </nav>
  {/if}

  {#if menuOpen}
    <button class="scrim" aria-label="Close menu" onclick={() => (menuOpen = false)}></button>
    <nav class="drawer" id="er-drawer" aria-label="All pages">
      <a class="d-top" class:on={atIndex} href={B}>Overview</a>
      {#each PARTS as p (p.id)}
        <div class="d-part" style="--c: var(--er-{p.id})">
          <a class="d-head" class:on={currentPart === p.id && !currentLeaf} href={href(p.id)}><b>{p.name}</b><span>{p.strap}</span></a>
          {#each p.leaves as l, i (l.slug)}
            <a class="d-item" class:on={currentLeaf?.slug === l.slug && currentPart === p.id} href={href(p.id, l.slug)}><span class="c-no">{i + 1}</span>{l.label}</a>
          {/each}
        </div>
      {/each}
      <div class="d-seg">{@render voice(true)}</div>
    </nav>
  {/if}
</div>

<style>
  /* FieldStudyNav is drawn for a paper ground. This is the site's dark chrome. */
  .bar { --text-muted: var(--on-ink-80); --text-primary: var(--chrome-ink); position: relative; background: var(--chrome-bg); border-bottom: 1px solid var(--rule); }
  .row { display: flex; align-items: center; gap: 0 clamp(12px, 1.8vw, 26px); height: 56px; padding: 0 var(--gutter); }
  .back { flex: none; }
  .er-brand { display: inline-flex; align-items: center; gap: 10px; flex: none; text-decoration: none; color: var(--fg); }
  .mark { width: 28px; height: 28px; fill: var(--accent-on-dark); animation: turn 18s linear infinite; }
  @keyframes turn { to { transform: rotate(1turn); } }
  .b-name { font-family: var(--font-display); font-weight: var(--font-display-weight); text-transform: uppercase; font-size: var(--fs-body-lg); letter-spacing: -0.035em; white-space: nowrap; }

  .parts { display: flex; align-self: stretch; }
  .part { display: grid; align-items: center; padding: 0 16px; border-bottom: 5px solid transparent; border-top: 5px solid transparent; text-decoration: none; color: var(--fg);
    font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-body); letter-spacing: -0.02em; }
  .part:hover { border-bottom-color: var(--c); }
  .part.on { background: var(--c); border-color: var(--c); color: var(--chrome-bg); }

  .tools { margin-left: auto; display: flex; align-items: center; gap: 10px; }
  .seg { display: inline-flex; border: 1px solid var(--rule-strong); }
  .seg button { min-height: 30px; padding: 0 12px; border: 0; border-radius: 0; background: none; color: var(--fg-2); font-family: var(--font-mono); font-size: var(--fs-label-xs); white-space: nowrap; cursor: pointer; }
  .seg button:hover { color: var(--fg); }
  .seg button.on { background: var(--chrome-ink); color: var(--chrome-bg); }
  .ask, .burger { display: inline-flex; align-items: center; gap: 10px; min-height: 32px; padding: 0 14px; border: 0; border-radius: 0; background: var(--accent-on-dark); color: var(--chrome-bg); font-family: var(--font-mono); font-size: var(--fs-label-xs); font-weight: 500; white-space: nowrap; cursor: pointer; }
  .ask:hover { background: var(--chrome-ink); }
  .burger { display: none; background: none; color: var(--fg); border: 1px solid var(--rule-strong); }
  .bg-cur { max-width: 28vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .chapters { position: relative; display: flex; height: 41px; box-sizing: border-box; overflow-x: auto; scrollbar-width: none; padding: 0 var(--gutter); border-top: 1px solid var(--rule); }
  .chapters::-webkit-scrollbar { display: none; }
  .ch { flex: none; display: inline-flex; align-items: center; gap: 8px; padding: 0 16px; text-decoration: none; color: var(--fg-2); font-size: var(--fs-body-sm); white-space: nowrap; }
  .ch:first-child { margin-left: -16px; }
  .ch:hover { color: var(--fg); }
  .ch.on { background: var(--c); color: var(--chrome-bg); font-weight: 700; }
  .c-no { font-family: var(--font-mono); font-size: var(--fs-label-xs); }

  .scrim { position: fixed; inset: 0; z-index: 1; background: color-mix(in srgb, var(--chrome-bg) 60%, transparent); border: none; cursor: pointer; }
  .drawer { position: absolute; z-index: 2; top: 100%; left: 0; right: 0; max-height: calc(100dvh - var(--topH, 0px) - 12px); overflow-y: auto; background: var(--chrome-bg); padding: 12px var(--gutter) 24px; display: grid; gap: 14px; }
  .d-top, .d-head b { font-family: var(--font-display); font-weight: var(--font-display-weight); text-transform: uppercase; font-size: var(--fs-display-xs); letter-spacing: -0.035em; line-height: 1; }
  .d-top { padding: 10px 0; color: var(--fg); text-decoration: none; }
  .d-part { display: grid; border-left: 8px solid var(--c); }
  .d-head { display: grid; gap: 4px; padding: 6px 14px 10px; color: var(--fg); text-decoration: none; }
  .d-head span { font-size: var(--fs-body-sm); color: var(--fg-2); }
  .d-item { display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 0 14px; color: var(--fg); font-size: var(--fs-body); text-decoration: none; }
  .d-item.on, .d-head.on { background: var(--c); color: var(--chrome-bg); }
  .d-head.on span { color: inherit; }
  .d-seg { justify-self: start; }
  .d-seg button { min-height: 40px; }

  @media (max-width: 1160px) {
    .parts, .wide { display: none; }
    .burger { display: inline-flex; }
  }
  @media (max-width: 620px) {
    .row { gap: 12px; }
    .b-name, .back :global(.fsn-word) { display: none; }
    .tools { gap: 8px; }
    .ask, .burger { padding: 0 10px; }
  }
</style>
