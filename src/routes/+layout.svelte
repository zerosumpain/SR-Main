<script lang="ts">
  // Shared tokens first, so app.css can still override deliberately.
  import '$lib/styles/sr-tokens.css';
  import '../app.css';
  import '$lib/styles/reading.css';
  import UmamiTracker from '$lib/components/UmamiTracker.svelte';
  import '$lib/styles/nm-tokens.css';
  // The design system's vocabulary, fenced under .sr-page (PageFrame).
  import '$lib/styles/sr-system.css';
  // The front page's palette and its grounds, for any band or tile.
  import '$lib/styles/sr-grounds.css';
  import '$lib/styles/sr-layouts.css';
  import { onMount, setContext } from 'svelte';
  import { beforeNavigate, onNavigate } from '$app/navigation';
  import { createVitalsStore } from '$lib/vitals/store.svelte';
  import { provideSiteTheme } from '$lib/theme/site-theme.svelte';
  import { page, updated } from '$app/state';
  import { countVisit } from '$lib/nav/nav-map.svelte';
  import { fontsHref, studioCss } from '$lib/design/css';
  import { STUDIO_ROUTE, resolveLayer } from '$lib/design/model';

  const store = createVitalsStore();
  setContext('vitals', store);

  onMount(() => {
    store.startPolling();

    return () => {
      store.stopPolling();
    };
  });

  // A release went live since this tab loaded (svelte.config.js polls for
  // it): make the next link a full page load, so it arrives on the new code
  // rather than rendering new data with the old components.
  beforeNavigate(({ willUnload, to }) => {
    if (updated.current && !willUnload && to?.url) location.href = to.url.href;
  });

  // Subtle cross-fade between pages via the View Transitions API. Falls back to
  // an instant swap where unsupported or when the visitor prefers reduced
  // motion. Crossfade timing lives in app.css (::view-transition-old/new).
  onNavigate((navigation) => {
    // Feed controls update this desk in place; a document-wide crossfade makes
    // every query change look like a refresh, including browser back/forward.
    if (navigation.from?.url.pathname === '/news' && navigation.to?.url.pathname === '/news') return;
    const start = (document as any).startViewTransition?.bind(document) as
      | ((cb: () => Promise<void> | void) => unknown)
      | undefined;
    if (!start) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    return new Promise<void>((resolve) => {
      start(async () => {
        resolve();
        await navigation.complete;
      });
    });
  });

  let { children, data } = $props();

  // One theme state per request, read by every PageFrame below.
  // svelte-ignore state_referenced_locally
  provideSiteTheme(data.siteTheme ?? 'night');

  // The design studio's overrides for this page (/admin/estate/design-system/studio):
  // the sitewide layer and any section or page layer over it. The studio itself
  // keeps the original design, so no design can make it too hard to use to undo.
  const studioPage = $derived.by(() => {
    try {
      return { routeId: page.route?.id ?? '', path: page.url?.pathname ?? '' };
    } catch {
      return { routeId: '', path: '' };
    }
  });
  const studioStyle = $derived.by(() => {
    if (!data.designStudio || studioPage.path === STUDIO_ROUTE) return '';
    const css = studioCss(data.designStudio, studioPage.routeId, studioPage.path);
    return css ? `<style id="sr-studio">${css}</style>` : '';
  });
  const studioFonts = $derived(
    data.designStudio && studioPage.path !== STUDIO_ROUTE ? fontsHref(resolveLayer(data.designStudio, studioPage.routeId, studioPage.path)) : null,
  );

  /**
   * Count the owner's way into an app that is not this one (a project behind
   * its own gateway, WildMind): its pages never run this code, so the press is
   * the only sign of the visit. Everything else is counted by the nav map.
   */
  function countAppVisit(e: MouseEvent) {
    if (!data.isOwner) return;
    const link = (e.target as Element | null)?.closest?.('a[href^="/projects/"], a[href^="/wildmind"]');
    if (link) countVisit(link.getAttribute('href')!);
  }

  /** Leave view-as: the exit endpoint is never emulated, so this always reaches the owner's session. */
  async function exitViewAs() {
    await fetch('/api/admin/access/view-as', { method: 'DELETE' }).catch(() => {});
    window.location.assign('/admin/access');
  }
</script>

<svelte:head>
  <!-- From the studio's fixed font list ($lib/design/themes); Google Fonts is in the CSP already. -->
  {#if studioFonts}<link rel="stylesheet" href={studioFonts} />{/if}
  <!-- Validated by $lib/design/model and knobs before it gets here: hex colours, numbers, fixed choices, font stacks and CSS lengths only. -->
  <!-- eslint-disable-next-line svelte/no-at-html-tags -->
  {@html studioStyle}
</svelte:head>

<svelte:window onclickcapture={countAppVisit} />

<UmamiTracker tag="main" identity={data.analytics ?? null} replay />

<div class="relative z-10 min-h-screen">
  {@render children()}
</div>

{#if data.designTrial && studioPage.path !== STUDIO_ROUTE}
  <!-- Fetched only while the owner is trying a design, so no visitor carries it. -->
  {#await import('$lib/components/admin/studio/TrialBar.svelte') then { default: TrialBar }}
    <TrialBar trial={data.designTrial} />
  {/await}
{/if}

{#if data.viewingAs}
  <div class="view-as-bar" role="status">
    <span class="view-as-label">Viewing as</span>
    <span class="view-as-who">{data.viewingAs.email}</span>
    <span class="view-as-label">{data.viewingAs.kind === 'member' ? 'member' : 'guest · no grants'} · read-only except chat · threads you start are deleted on exit</span>
    <button class="view-as-exit" onclick={exitViewAs}>Exit</button>
  </div>
{/if}

<style>
  /* View-as strip: pinned to the bottom of every page so the owner can never
     mistake an emulated view for their own. Accent ground, because it is a
     state the owner must notice, not chrome. */
  .view-as-bar {
    position: fixed;
    inset: auto 0 0 0;
    z-index: 1000;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    padding: 8px 16px;
    background: var(--accent);
    color: var(--bg);
    font-family: var(--font-mono);
    font-size: 0.8125rem;
  }
  .view-as-label {
    text-transform: uppercase;
    letter-spacing: 0.06em;
    opacity: 0.85;
  }
  .view-as-who {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .view-as-exit {
    margin-left: auto;
    padding: 4px 12px;
    border: 1px solid var(--bg);
    border-radius: 0;
    background: transparent;
    color: var(--bg);
    font: inherit;
    cursor: pointer;
  }
  .view-as-exit:hover {
    background: var(--bg);
    color: var(--accent-text);
  }

  /* The bar's height, and the ONE declaration of it. `src/app.css` used to
     carry a second `--site-nav-height: 56px` at the same specificity, decided
     purely by stylesheet order, while twelve places did arithmetic on the token
     — the front page's posters and the admin sub-nav's sticky
     offset, a blog post's heading scroll-margin. Two values for one measurement is a
     bug waiting for a stylesheet to be reordered. */
  :global(:root) {
    --site-nav-height: 48px;
  }

  /* The nav is a full-bleed cell strip: no page padding, no translucency, no
     blur. Each destination is a cell of one grid divided by hairlines, so the
     strip reads as part of the page's structure rather than as chrome floating
     over it. Cells own their own padding — see SiteNav / PageHeader.
     
     It is INK, and that is the one declaration that docks the editorial system
     into the site. /health's own shell head was already `--text-primary` and
     /jkai's masthead joined it, so a cream strip here left the site
     contradicting itself: the same wordmark on two different grounds depending
     which page you were on. On ink the cell grammar gets BETTER, not worse —
     the current cell is cut out to the page ground, so it now reads as a
     notch of cream punched through the band and continuous with the page
     hanging beneath it.
     
     No bottom rule: the value change from #1a1008 to cream IS the edge, and a
     hairline on top of it only muddies the join. Everything rendered inside
     this strip is written for the dark ground — see SiteNav / PageHeader,
     where every paper token had to be relit. */
  :global(.site-nav-bar) {
    position: sticky;
    top: 0;
    z-index: 30;
    height: var(--site-nav-height);
    padding: 0;
    /* Chrome, not text: --text-primary is ink on paper and turns cream on the
       night ground, which made the bar a cream strip over a dark page. The
       chrome pair is the same #1a1008 / #ede4d4 on paper, so nothing that has
       not moved changes. */
    background: var(--chrome-bg);
    color: var(--chrome-ink);
    border-bottom: none;
    display: flex;
    align-items: stretch;
  }

  /* Paper does not need wayfinding, and an ink band across the top of every
     printed page costs a toner cartridge to say nothing. Only six files in the
     repo carried a print rule and none of them was the nav. */
  @media print {
    :global(.site-nav-bar) {
      display: none;
    }
  }
</style>
