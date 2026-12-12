<script lang="ts">
  // Layout chrome for The Engine Room: the design tokens, the top bar, the footer and the
  // Ask dock. Every page below composes full-bleed bands (components/kit/Band.svelte) on top
  // of the tokens declared here.
  //
  // The palette is /health's, re-weighted for a show piece. Measurement sits on ink and
  // argument on paper, the rhythm /health set ("measurement is dark, argument is light").
  // Each of the three parts owns one warm tone from the same family: amber for Daydream,
  // burnt orange for Build and bronze for the App. Petrol, the site's counter-accent, is
  // kept for one meaning only, where I come in. Every tone has a paper-safe and an ink-safe
  // shade, so text in a part's colour clears AA on both grounds. The ratios are in the
  // comments beside each token.
  //
  // The Ask dock answers from this study's own corpus, which lib/retrieval.server.ts builds
  // from the same facts and copy the pages render.
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { app } from './lib/appState.svelte';
  import { REFERENCES } from './lib/references';
  import { B, PARTS } from './lib/nav';
  import SectionNav from './components/SectionNav.svelte';
  import AskModel from './components/AskModel.svelte';
  import FieldStudyNav from '$lib/components/FieldStudyNav.svelte';
  import ThemeToggle from '$lib/components/sr/ThemeToggle.svelte';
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
  let topH = $state(0);

  const part = $derived(PARTS.find((p) => page.url.pathname.startsWith(`${B}/${p.id}`))?.id ?? null);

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

<div class="er" class:sr-dark={night} data-part={part ?? undefined} data-surface="paper" style="--topH:{topH}px">
  <div class="topstack" bind:clientHeight={topH}>
    <div class="fsn-row"><FieldStudyNav /><span class="fsn-theme"><ThemeToggle /></span></div>
    <SectionNav />
  </div>

  <main class="content">
    {@render children()}
  </main>

  <footer class="foot" data-surface="ink">
    <div class="foot-in">
      <div class="foot-brand">
        <svg class="foot-mark" viewBox="0 0 48 48" aria-hidden="true">
          <circle cx="24" cy="24" r="15" fill="none" stroke="currentColor" stroke-width="5" stroke-dasharray="6 3.4" />
          <circle cx="24" cy="24" r="6" fill="currentColor" />
        </svg>
        <p class="foot-title">The Engine Room</p>
        <p class="foot-sub">How three parts of strangeramblings.com work, explained by the code that runs them.</p>
      </div>
      <div class="foot-col">
        <h2 class="foot-h">A personal project</h2>
        <p>This is one person’s site, built in personal time. It’s described here because the engineering is worth
          showing, not because it’s a product. There’s nothing to buy and nothing to sign up for.</p>
      </div>
      <div class="foot-col">
        <h2 class="foot-h">Deliberately incomplete</h2>
        <p>Credentials, keys, personal data, addresses and anything else unsafe to publish are left out by design. Live
          figures are totals only. Names, limits and schedules are read from the running code at each deploy, counts from
          the database every few minutes, and the app’s make-up from its own source.</p>
      </div>
    </div>
    <div class="foot-in foot-base">
      <details class="sources-foot"><summary>Technologies and specifications referenced ({REFERENCES.length})</summary>
        <ul>{#each REFERENCES as r}<li><a href={r.url} target="_blank" rel="noopener">{r.name} ↗</a> {r.what}</li>{/each}</ul>
      </details>
      <p class="foot-disc"><code>/projects/engine-room</code> · Companion studies:
        <a href="/projects/policy-engine">The Policy Engine</a> · <a href="/projects/dfe-data-strategy">Keystone</a> ·
        Built with Claude Code.</p>
    </div>
  </footer>

  {#if app.askOpen}
    <button class="ask-scrim" aria-label="Close" onclick={() => (app.askOpen = false)}></button>
    <div class="ask-dock" role="dialog" aria-modal="true" aria-label="Ask the system">
      <header class="ask-dock-head" data-surface="ink">
        <span class="adh-title">Ask the system</span>
        <span class="adh-sub">answers from this study only</span>
        <button class="adh-close" onclick={() => (app.askOpen = false)} aria-label="Close">✕</button>
      </header>
      <div class="ask-dock-body"><AskModel /></div>
    </div>
  {/if}
</div>

<style>
  :global(body) { margin: 0; }

  /* ───────────────────────── tokens ─────────────────────────
     Folded onto the design system (decision 8): every --er-* name is kept as a private
     alias so the pages read the same, but each now resolves to a site token, so the study
     follows the theme. "Ink" is the chrome ground, which stays dark on both grounds;
     "paper" is the page ground, which is cream by day and near-black at night. The three
     part tones are the accent family mixed off tokens: Build is the accent itself, the
     App a darker bronze of it, Daydream the accent pulled toward the warm gold. Each has
     a fill, a shade for text on the page ground and a shade for text on ink. */
  .er {
    /* grounds */
    --er-ink: var(--chrome-bg);
    --er-ink-2: color-mix(in srgb, var(--chrome-ink) 7%, var(--chrome-bg));
    --er-paper: var(--bg);
    --er-paper-hi: var(--surface-card);
    --er-paper-deep: var(--surface-elevated);
    --er-cream: var(--chrome-ink);
    /* the warm family — fill / page text / ink text */
    --er-amber: color-mix(in srgb, var(--warn) 80%, var(--accent));
    --er-amber-paper: color-mix(in srgb, var(--warn) 55%, var(--text-primary));
    --er-amber-ink: color-mix(in srgb, var(--warn) 70%, var(--chrome-ink));
    --er-orange: var(--accent);
    --er-orange-paper: color-mix(in srgb, var(--accent) 82%, var(--text-primary));
    --er-orange-ink: var(--accent-on-dark);
    --er-bronze: color-mix(in srgb, var(--accent) 58%, var(--text-secondary));
    --er-bronze-paper: color-mix(in srgb, var(--accent) 60%, var(--text-primary));
    --er-bronze-ink: color-mix(in srgb, var(--accent-on-dark) 68%, var(--chrome-ink));
    --er-brown: var(--text-secondary);
    /* petrol means one thing here: where I come in */
    --er-petrol: var(--accent-ink);
    --er-petrol-ink: var(--accent-ink-on-dark);
    --er-fail: var(--error);
    --er-fail-ink: color-mix(in srgb, var(--error) 70%, var(--chrome-ink));
    --er-ease: cubic-bezier(0.22, 1, 0.36, 1);
    --er-measure: 1400px;
    --er-gutter: clamp(16px, 3vw, 44px);

    /* the default part tone is Build's orange; a part page overrides it below */
    --tone: var(--er-orange); --tone-paper: var(--er-orange-paper); --tone-ink: var(--er-orange-ink);

    position: relative; min-height: 100vh; background: var(--er-paper);
    color: var(--fg); font-family: var(--font-body); overflow-x: clip;
  }

  .er :global([data-part='daydream']), .er[data-part='daydream'] { --tone: var(--er-amber); --tone-paper: var(--er-amber-paper); --tone-ink: var(--er-amber-ink); }
  .er :global([data-part='build']), .er[data-part='build'] { --tone: var(--er-orange); --tone-paper: var(--er-orange-paper); --tone-ink: var(--er-orange-ink); }
  .er :global([data-part='app']), .er[data-part='app'] { --tone: var(--er-bronze); --tone-paper: var(--er-bronze-paper); --tone-ink: var(--er-bronze-ink); }

  /* Surfaces set the foreground ramp. Components read only these, so the same component
     works on ink or paper without a prop. */
  .er[data-surface='paper'], .er :global([data-surface='paper']) {
    --fg: var(--text-primary); --fg-2: var(--text-secondary); --fg-3: var(--text-muted);
    --rule: var(--line); --rule-strong: color-mix(in srgb, var(--text-primary) 32%, transparent); --wash: var(--surface-sunken);
    --ground: var(--er-paper); --lift: var(--er-paper-hi);
    --tone-text: var(--tone-paper); --you: var(--er-petrol); --fail: var(--er-fail);
  }
  .er :global([data-surface='ink']) {
    --fg: var(--chrome-ink); --fg-2: var(--on-ink-80); --fg-3: var(--on-ink-55);
    --rule: var(--on-ink-16); --rule-strong: var(--on-ink-45); --wash: var(--on-ink-05);
    --ground: var(--er-ink); --lift: var(--er-ink-2);
    --tone-text: var(--tone-ink); --you: var(--er-petrol-ink); --fail: var(--er-fail-ink);
    color: var(--fg);
  }
  /* A part set INSIDE a surface has to re-resolve the surface's text shade. */
  .er :global([data-surface='paper'] [data-part]), .er :global([data-surface='paper'][data-part]) { --tone-text: var(--tone-paper); }
  .er :global([data-surface='ink'] [data-part]), .er :global([data-surface='ink'][data-part]) { --tone-text: var(--tone-ink); }

  /* ───────────────────────── motion contract ─────────────────────────
     Lines drawn on view: give a path pathLength="1" and data-draw; an ancestor with the
     `shown` attachment arms and then reveals it. --d staggers. Without script, or with
     reduced motion, nothing is armed and every line is simply there. */
  .er :global([data-armed] [data-draw]) { stroke-dasharray: 1; stroke-dashoffset: 1;
    transition: stroke-dashoffset 1.5s var(--er-ease) var(--d, 0s); }
  .er :global([data-armed][data-shown] [data-draw]) { stroke-dashoffset: 0; }
  .er :global([data-armed] [data-pop]) { opacity: 0; transform: scale(0.6); transform-box: fill-box; transform-origin: center;
    transition: opacity 0.5s var(--er-ease) var(--d, 0s), transform 0.7s var(--er-ease) var(--d, 0s); }
  .er :global([data-armed][data-shown] [data-pop]) { opacity: 1; transform: none; }
  .er :global([data-paused]), .er :global([data-paused] *) { animation-play-state: paused !important; }
  @media (prefers-reduced-motion: reduce) {
    .er :global(*), .er :global(*::before), .er :global(*::after) { animation: none !important; }
  }

  /* ───────────────────────── shared type ───────────────────────── */
  .er :global(.er-kicker) { display: block; font-family: var(--font-mono); font-size: var(--fs-label-xs); letter-spacing: 0.18em;
    text-transform: uppercase; color: var(--tone-text); margin: 0 0 12px; }
  .er :global(.er-display) { font-family: var(--font-display); font-weight: var(--font-display-weight); text-transform: uppercase;
    line-height: 0.92; letter-spacing: -0.015em; color: var(--fg); }
  :global(:where(.er .er-display)) { margin: 0; }
  .er :global(.er-display .hl) { color: var(--tone-text); }
  .er :global(.er-lede) { font-size: clamp(17px, 1.5vw, 20px); line-height: 1.55; color: var(--fg-2); margin: 0; }
  .er :global(.er-prose) { font-size: var(--fs-body); line-height: 1.65; color: var(--fg-2); }
  .er :global(.er-prose p) { margin: 0 0 14px; }
  .er :global(.er-prose b) { color: var(--fg); }
  .er :global(.er-prose code), .er :global(.er-code) { font-family: var(--font-mono); font-size: max(0.86em, var(--fs-label-xs));
    background: var(--wash); border: 1px solid var(--rule); padding: 1px 5px; border-radius: 0; color: var(--fg); }
  .er :global(.er-pull) { font-family: var(--font-serif); font-style: italic; font-weight: 400; font-size: clamp(20px, 2.1vw, 28px);
    line-height: 1.35; color: var(--fg); margin: 0; }
  .er :global(a) { color: inherit; }
  .er :global(:focus-visible) { outline: 2px solid var(--you); outline-offset: 2px; }

  /* Kept for any page still on the old helpers. */
  .er :global(.pe-route) { padding: 26px var(--er-gutter) 8px; max-width: 1180px; margin: 0 auto; }
  .er :global(.pe-prose) { font-size: var(--fs-body-sm); line-height: 1.62; color: var(--fg-2); }

  /* ───────────────────────── chrome ───────────────────────── */
  .topstack { position: sticky; top: 0; z-index: 30; }
  .fsn-row { display: flex; align-items: center; background: var(--er-paper); border-bottom: 1px solid var(--line-hair); }
  .fsn-row > :global(.fsn) { flex: 1; min-width: 0; border-bottom: none; }
  .fsn-theme { padding-right: var(--er-gutter); }
  /* The toggle is drawn for the ink site bar; this row is the page ground. */
  .fsn-theme :global(.sr-theme) { color: var(--text-muted); border-color: var(--line-strong); }
  .fsn-theme :global(.sr-theme:hover) { color: var(--text-primary); border-color: var(--accent); }
  .content { position: relative; z-index: 1; min-width: 0; }

  .foot { background: var(--er-ink); padding: clamp(40px, 5vw, 72px) var(--er-gutter) 28px; margin-top: 0; }
  .foot-in { max-width: var(--er-measure); margin: 0 auto; display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1fr); gap: 28px 44px; }
  .foot-mark { width: 40px; height: 40px; color: var(--er-orange-ink); }
  .foot-title { font-family: var(--font-display); font-weight: var(--font-display-weight); text-transform: uppercase; font-size: 26px; line-height: 1; margin: 10px 0 8px; color: var(--fg); }
  .foot-sub { margin: 0; font-size: var(--fs-body-sm); line-height: 1.55; color: var(--fg-3); max-width: 38ch; }
  .foot-h { font-family: var(--font-mono); font-weight: 500; font-size: var(--fs-label-xs); letter-spacing: 0.16em; text-transform: uppercase; color: var(--er-orange-ink); margin: 6px 0 10px; }
  .foot-col p { margin: 0; font-size: var(--fs-label); line-height: 1.6; color: var(--fg-2); }
  .foot-base { grid-template-columns: minmax(0, 1fr); margin-top: 34px; padding-top: 18px; border-top: 1px solid var(--rule); gap: 10px; }
  .foot code { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--fg-2); }
  .foot a { color: var(--er-petrol-ink); }
  .foot-disc { margin: 0; font-size: var(--fs-label-xs); color: var(--fg-3); }
  .sources-foot summary { cursor: pointer; font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.1em; color: var(--fg-3); padding: 4px 0; }
  .sources-foot ul { margin: 10px 0 4px; padding-left: 18px; display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 6px 22px; list-style: square; }
  .sources-foot li { font-size: var(--fs-label-xs); line-height: 1.45; color: var(--fg-3); }
  .sources-foot a { text-decoration: none; border-bottom: 1px dashed currentColor; }
  @media (max-width: 900px) { .foot-in { grid-template-columns: minmax(0, 1fr); } }

  /* ───────────────────────── Ask ───────────────────────── */
  .ask-scrim { position: fixed; inset: 0; z-index: 70; background: color-mix(in srgb, var(--chrome-bg) 55%, transparent); border: none; cursor: pointer; }
  .ask-dock { position: fixed; z-index: 71; top: 0; right: 0; height: 100vh; height: 100dvh; width: min(480px, 100vw);
    background: var(--er-paper); border-left: 1px solid var(--card-border); display: flex; flex-direction: column; }
  .ask-dock-head { display: flex; align-items: baseline; gap: 10px; padding: 16px 18px 14px; background: var(--er-ink); }
  .adh-title { font-family: var(--font-display); font-weight: var(--font-display-weight); text-transform: uppercase; font-size: 18px; color: var(--fg); }
  .adh-sub { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.1em; color: var(--fg-3); }
  .adh-close { margin-left: auto; background: none; border: none; font-size: var(--fs-body-sm); color: var(--fg-3); cursor: pointer; }
  .adh-close:hover { color: var(--fg); }
  .ask-dock-body { flex: 1; min-height: 0; padding: 14px 18px 16px; display: flex; flex-direction: column; }
</style>
