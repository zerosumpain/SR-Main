<script lang="ts">
  // Layout for The Engine Room: the bar, the theme, the Ask dock, and what the colours of
  // the front page's posters mean to this study's own components.
  //
  // Every page hangs on components/kit/Wall, which is the front page's wall
  // ($lib/components/now/Posters). That sets the grounds (ink, cream, orange, petrol, pale,
  // olive, sky) and, on each, --p-text, --p-soft, --p-mark, --p-mark2 and --p-line. The rules
  // under "grounds" below hand those to the names the study's components already read (--fg,
  // --tone, --rule and so on), so a component is right on any ground without being told.
  //
  // The bar and the Ask dock are not on the wall. They stand on the site's own chrome and
  // page grounds, and take the same names from data-surface.
  //
  // The Ask dock answers from this study's own corpus, which lib/retrieval.server.ts builds
  // from the same facts and copy the pages render.
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { app } from './lib/appState.svelte';
  import { B, PARTS } from './lib/nav';
  import SectionNav from './components/SectionNav.svelte';
  import AskModel from './components/AskModel.svelte';
  import { stampSiteTheme, useSiteTheme } from '$lib/theme/site-theme.svelte';

  let { children } = $props();

  // The site theme (night by default). Not SrScope: its `.sr-page` fence would let the
  // system's vocabulary (.kicker, .lede, .note, .card…) restyle the study's own classes of
  // the same names, so the study takes only the theme class and the <html> stamp.
  const theme = useSiteTheme();
  const night = $derived((theme?.value ?? 'night') === 'night');
  $effect(() => {
    stampSiteTheme(night ? 'night' : 'day');
    return () => stampSiteTheme(null);
  });

  const part = $derived(PARTS.find((p) => page.url.pathname.startsWith(`${B}/${p.id}`))?.id ?? null);
  // The posters are a window high less this bar, and the server has to know how high that is:
  // the stylesheet below says so, until this has measured it.
  let topH = $state(0);

  // Key is versioned: v1 auto-saved the old 'research' default for everyone who ever
  // visited, so honouring it would silently keep the old default for returning readers.
  onMount(() => {
    try {
      const n = localStorage.getItem('er-narrative-2');
      if (n === 'research' || n === 'eli5') app.narrative = n;
    } catch { /* ignore */ }
    app.mounted = true;
  });
  $effect(() => { if (app.mounted) { try { localStorage.setItem('er-narrative-2', app.narrative); } catch { /* ignore */ } } });

  function onkey(e: KeyboardEvent) { if (e.key === 'Escape' && app.askOpen) app.askOpen = false; }
</script>

<svelte:window onkeydown={onkey} />

<div class="er" class:sr-dark={night} data-part={part ?? undefined} data-surface="paper" style:--topH={topH ? `${topH}px` : 'var(--site-nav-height)'} style:--site-nav-height={topH ? `${topH}px` : undefined}>
  <div class="topstack" bind:clientHeight={topH}><SectionNav /></div>

  <main class="content">
    {@render children()}
  </main>

  {#if app.askOpen}
    <button class="ask-scrim" aria-label="Close" onclick={() => (app.askOpen = false)}></button>
    <div class="ask-dock" role="dialog" aria-modal="true" aria-label="Ask the system">
      <header class="ask-dock-head" data-surface="ink">
        <span class="adh-title">Ask the system</span>
        <span class="adh-sub">answers from this study only</span>
        <button class="adh-close" onclick={() => (app.askOpen = false)} aria-label="Close">
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M3 3L17 17M17 3L3 17" stroke="currentColor" stroke-width="3.5" /></svg>
        </button>
      </header>
      <div class="ask-dock-body"><AskModel /></div>
    </div>
  {/if}
</div>

<style>
  /* Inside a part: the bar's row and the chapters' (SiteHeader's --bar and --bar-2). */
  .er[data-part] { --site-nav-height: 76px; }
  @media (max-width: 900px), (pointer: coarse) { .er[data-part] { --site-nav-height: 84px; } }

  :global(body) { margin: 0; }

  .er {
    /* The three parts as marks on the bar, which is dark in both themes. */
    --er-daydream: var(--accent-ink-on-dark);
    --er-build: var(--accent-on-dark);
    --er-app: color-mix(in srgb, var(--good) 62%, var(--chrome-ink));
    --er-ease: cubic-bezier(0.2, 0.9, 0.2, 1);
    position: relative; min-height: 100vh; background: var(--bg); color: var(--text-primary); font-family: var(--font-body);
  }

  /* ───────────────────────── grounds ─────────────────────────
     What a poster's five colours are to this study's components. Words are always --fg or
     --fg-2; --tone is a mark, and fills things. --you means one thing: where I come in. */
  .er :global([data-ground]) {
    --fg: var(--p-text); --fg-2: var(--p-soft); --fg-3: var(--p-soft);
    --ground: var(--p-ground); --rule: var(--p-line); --rule-strong: var(--p-text);
    --wash: color-mix(in srgb, var(--p-text) 9%, var(--p-ground)); --lift: color-mix(in srgb, var(--p-text) 9%, var(--p-ground));
    --tone: var(--p-mark); --tone-text: var(--p-text); --you: var(--p-mark2); --fail: var(--c-burnt);
  }
  .er :global(:is([data-ground='orange'], [data-ground='pale'])) { --fail: var(--c-rust); }
  /* Posters looks for .sr-page to know that it is day, and this study has none (see above). */
  .er:not(.sr-dark) :global(.posters) { --c-turned-mark: var(--c-orange); --c-turned-mark2: var(--c-pale); }

  /* The bar and the dock. */
  .er[data-surface='paper'] {
    --fg: var(--text-primary); --fg-2: var(--text-secondary); --fg-3: var(--text-muted);
    --rule: var(--line); --rule-strong: var(--line-strong); --wash: var(--surface-sunken); --ground: var(--bg); --you: var(--accent-ink);
  }
  .er :global([data-surface='ink']) {
    --fg: var(--chrome-ink); --fg-2: var(--on-ink-80); --fg-3: var(--on-ink-70);
    --rule: var(--on-ink-16); --rule-strong: var(--on-ink-45); --wash: var(--on-ink-05); --ground: var(--chrome-bg); --you: var(--accent-ink-on-dark);
    color: var(--fg);
  }

  /* ───────────────────────── motion contract ─────────────────────────
     Every drawing is finished as served; with reduced motion, it stays exactly as served. */
  @media (prefers-reduced-motion: reduce) {
    .er :global(*), .er :global(*::before), .er :global(*::after) { animation: none !important; }
  }

  /* ───────────────────────── shared words ─────────────────────────
     The wall's own classes (.say, .sub, .label, .title) are the rule. These are for the
     study's code, names and lists, which the front page has no need of. */
  .er :global(.er-code) { font-family: var(--font-mono); font-size: max(0.88em, var(--fs-label-xs)); font-weight: 500; overflow-wrap: anywhere; }
  .er :global(a) { color: inherit; }
  .er :global(:focus-visible) { outline: 3px solid var(--fg); outline-offset: 3px; }
  /* A button on a poster: a slab in the text's colour, or its outline. */
  .er :global(.er-btn) { display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-height: 46px; box-sizing: border-box; padding: 0 18px; border: 2px solid var(--fg); border-radius: 0; background: var(--fg); color: var(--ground);
    font-family: var(--font-mono); font-size: var(--fs-label); font-weight: 500; line-height: 1.2; text-decoration: none; cursor: pointer; }
  .er :global(.er-btn:hover), .er :global(.er-btn.quiet) { background: none; color: var(--fg); }
  .er :global(.er-btn.quiet:hover), .er :global(.er-btn.quiet[aria-pressed='true']), .er :global(.er-btn.quiet[aria-selected='true']) { background: var(--fg); color: var(--ground); }
  .er :global(.er-btn:disabled) { opacity: 0.55; cursor: default; }

  /* A plain list of things that each have a name: a rule, the name, a sentence. */
  .er :global(.er-list) { list-style: none; margin: 0; padding: 0; border-bottom: 2px solid var(--p-line); }
  .er :global(.er-list > li) { display: grid; gap: 4px; padding: 14px 0 16px; border-top: 2px solid var(--p-line); }
  .er :global(.er-list b), .er :global(.er-name) { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-xs); line-height: 1.1; letter-spacing: -0.03em; }
  .er :global(.er-list b::first-letter), .er :global(.er-name::first-letter) { text-transform: uppercase; }
  /* For a name that keeps its own small letter, like iPhone. */
  .er :global(.er-name.as-is::first-letter) { text-transform: none; }
  .er :global(.er-list p) { margin: 0; font-size: var(--fs-body); line-height: 1.45; }
  .er :global(.er-chips) { display: flex; flex-wrap: wrap; gap: 8px; }

  .topstack { position: sticky; top: 0; z-index: 30; }
  .content { position: relative; z-index: 1; min-width: 0; }

  /* ───────────────────────── Ask ───────────────────────── */
  .ask-scrim { position: fixed; inset: 0; z-index: 70; background: color-mix(in srgb, var(--chrome-bg) 60%, transparent); border: none; cursor: pointer; }
  .ask-dock { position: fixed; z-index: 71; top: 0; right: 0; height: 100vh; height: 100dvh; width: min(520px, 100vw); background: var(--bg); display: flex; flex-direction: column; }
  .ask-dock-head { display: flex; align-items: center; gap: 12px; padding: 14px 18px; background: var(--chrome-bg); }
  .adh-title { font-family: var(--font-display); font-weight: var(--font-display-weight); text-transform: uppercase; font-size: var(--fs-display-xs); letter-spacing: -0.035em; color: var(--fg); }
  .adh-sub { font-size: var(--fs-label); color: var(--fg-2); }
  .adh-close { margin-left: auto; min-width: 44px; min-height: 44px; display: grid; place-items: center; background: none; border: none; color: var(--fg); cursor: pointer; }
  .ask-dock-body { flex: 1; min-height: 0; padding: 14px 18px 16px; display: flex; flex-direction: column; }
</style>
