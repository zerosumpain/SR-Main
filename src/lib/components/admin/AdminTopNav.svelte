<script lang="ts">
  import DesignCog from '$lib/components/DesignCog.svelte';
  import { page } from '$app/state';

  import { placeOf, reachableSections } from '$lib/nav/admin-nav';
  import { sectionMark, totalMark, type Attention } from './attention';
  import AttentionMark from './AttentionMark.svelte';
  import JkaiMenu from '../JkaiMenu.svelte';
  import RoomMenu from '../RoomMenu.svelte';
  import ThemeToggle from '$lib/components/sr/ThemeToggle.svelte';
  import { homeHoverOpen, mapHoverLeave } from '$lib/nav/nav-map.svelte';
  import { JKAI_ITEM, visibleItems } from '$lib/nav/site-nav';

  let { attention = {} }: { attention?: Attention } = $props();

  const path = $derived(page.url.pathname);
  /** The jkai cell every bar carries; a showcase visitor gets it only where their grants reach. */
  const jkaiCell = $derived(
    visibleItems([JKAI_ITEM], !!page.data.isOwner, (page.data.navReach as string[] | undefined) ?? [])[0] ?? null,
  );
  // The owner sees every section; an admin-showcase visitor only the pages
  // their grants open (root layout's `navReach`).
  const sections = $derived(reachableSections(page.data.isOwner ? null : ((page.data.navReach as string[] | undefined) ?? [])));
  /** The overview is the wordmark's cell, so the strip holds the other seven. */
  const overview = $derived(sections.find((s) => s.id === 'overview'));
  const strip = $derived(sections.filter((s) => s.id !== 'overview'));
  const here = $derived(placeOf(path, sections));

  /**
   * The way back, for a page BELOW the tabs: a post editor, a datastore
   * collection, one person. It goes to the tab that owns the page.
   *
   * A page that is itself a tab has no back cell. Its parent is /admin, which
   * the wordmark beside it already is. Admin asks its own manifest and not
   * `parentHref()`, which would send /admin/access/security "up" to
   * /admin/access: another section's page.
   */
  const back = $derived.by((): { href: string; label: string } | null => {
    const clean = path.length > 1 ? path.replace(/\/+$/, '') : path;
    if (!here?.item || here.item.href === clean) return null;
    return { href: here.item.href, label: here.item.label };
  });
</script>

<header class="site-nav-bar admin-top-nav">
  <!-- Top-left on every page, sitewide. NOT token-threaded: it leaves admin for
       the public site, where a ?token= is meaningless and would only follow the
       reader around. -->
  <a
    href="/"
    class="admin-home"
    aria-label="Home"
    title="Home"
    onpointerenter={homeHoverOpen}
    onpointerleave={mapHoverLeave}
  >
    <svg viewBox="0 0 16 16" width="15" height="15" fill="none" aria-hidden="true">
      <path
        d="M2 7.2 8 2.2l6 5M3.4 6v7.3h9.2V6"
        stroke="currentColor"
        stroke-width="1.4"
        stroke-linecap="square"
        stroke-linejoin="miter"
      />
    </svg>
  </a>

  <!-- The room this bar is in (Run), and the way to the other four. -->
  <RoomMenu
    {path}
    isOwner={!!page.data.isOwner}
    reach={(page.data.navReach as string[] | undefined) ?? []}
  />

  {#if back}
    <a class="admin-back" href={back.href} title="Back to {back.label}">
      <span class="back-arrow" aria-hidden="true">←</span>
      <span class="back-word">{back.label}</span>
    </a>
  {/if}

  {#if overview}
    <a
      href="/admin"
      class="brand admin-wordmark"
      title="Admin overview"
      aria-current={here?.section.id === 'overview' ? 'page' : undefined}
    >admin<AttentionMark mark={totalMark(attention)} onInk={here?.section.id !== 'overview'} /></a>
  {/if}

  <nav class="admin-sections" aria-label="Admin sections">
    {#each strip as s (s.id)}
      <a href={s.href} class="nav-link" aria-current={here?.section.id === s.id ? 'page' : undefined}>
        {s.label}<AttentionMark mark={sectionMark(s, attention)} onInk={here?.section.id !== s.id} />
      </a>
    {/each}
  </nav>

  <span class="admin-gap" aria-hidden="true"></span>

  {#if jkaiCell}
    <JkaiMenu item={jkaiCell} path={page.url.pathname} />
  {/if}

  <a href="/" class="view-site" aria-label="Back to main site">
    View site
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
      <path d="M2.5 7.5L7.5 2.5M7.5 2.5H3.5M7.5 2.5V6.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="square" />
    </svg>
  </a>

  <!-- Night ↔ paper (D7): the one toggle, at the right end of the bar. -->
  <div class="admin-theme"><ThemeToggle /></div>

  <DesignCog />
</header>

<style>
  /* Admin wears the same cell strip as the site nav: each section is a cell of
     one grid, divided by hairlines, and the current one is cut out with an
     accent seam. Cells own their own padding — .site-nav-bar has none.
     That strip is INK now, so every paper token here is relit the same way
     SiteNav and PageHeader were. */

  /* The first two cells are the ones SiteHeader.svelte carries sitewide: the
     home icon, then the way back. Same shape, same padding rhythm, same
     cream-alpha hairline as every other cell on the ink band. */
  .admin-home,
  .admin-back {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    border-right: 1px solid var(--on-ink-14);
    text-decoration: none;
    white-space: nowrap;
    transition: color 0.2s var(--ease-out), background 0.2s var(--ease-out);
  }

  .admin-home {
    padding: 0 14px;
    color: var(--on-ink-70);
  }
  .admin-home:hover {
    color: var(--chrome-ink);
    background: var(--on-ink-08);
  }
  .admin-home svg {
    display: block;
  }

  .admin-back {
    gap: 7px;
    padding: 0 14px;
    font-family: var(--font-code);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    text-transform: uppercase;
    letter-spacing: var(--tracking-label);
    color: var(--on-ink-55);
  }
  .admin-back:hover {
    color: var(--accent-on-dark);
    background: var(--on-ink-08);
  }
  .back-arrow {
    font-size: var(--fs-label);
    line-height: 1;
  }

  .admin-wordmark {
    flex-shrink: 0;
    font-size: var(--fs-body-sm);
    display: inline-flex;
    align-items: center;
    padding: 0 18px;
    border-right: 1px solid var(--on-ink-14);
    color: var(--chrome-ink);
    text-decoration: none;
  }
  .admin-wordmark::before {
    color: var(--accent-on-dark);
    opacity: 1;
  }
  .admin-wordmark:hover {
    color: var(--chrome-ink);
    background: var(--on-ink-08);
  }
  .admin-wordmark[aria-current='page'] {
    color: var(--text-primary);
    background: var(--bg);
    box-shadow: inset 0 -3px 0 var(--accent);
  }
  .admin-wordmark[aria-current='page']::before {
    color: var(--accent);
  }

  /* Pushes jkai, the theme and the cog to the right, whether or not the strip is drawn. */
  .admin-gap {
    flex: 1 1 0;
  }
  .admin-sections {
    display: flex;
    align-items: stretch;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .admin-sections::-webkit-scrollbar {
    display: none;
  }
  .admin-sections :global(.nav-link) {
    display: inline-flex;
    align-items: center;
    flex: none;
    padding: 0 16px;
    border: none;
    border-right: 1px solid var(--on-ink-14);
    border-radius: 0;
    letter-spacing: var(--tracking-label);
    color: var(--on-ink-55);
    white-space: nowrap;
  }
  .admin-sections :global(.nav-link::after) {
    display: none;
  }
  .admin-sections :global(.nav-link:hover) {
    color: var(--chrome-ink);
    background: var(--on-ink-08);
  }
  .admin-sections :global(.nav-link[aria-current='page']) {
    color: var(--text-primary);
    background: var(--bg);
    box-shadow: inset 0 -3px 0 var(--accent);
  }

  .view-site {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0 18px;
    border-left: 1px solid var(--on-ink-14);
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    text-transform: uppercase;
    letter-spacing: var(--tracking-label);
    color: var(--on-ink-70);
    text-decoration: none;
    transition: color 0.2s var(--ease-out), background 0.2s var(--ease-out);
  }
  .view-site:hover {
    color: var(--chrome-ink);
    background: var(--on-ink-08);
  }

  .admin-theme {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    padding: 0 14px;
    border-left: 1px solid var(--on-ink-14);
  }

  .admin-home:focus-visible,
  .admin-back:focus-visible,
  .admin-wordmark:focus-visible,
  .admin-sections :global(.nav-link:focus-visible) {
    outline: 2px solid var(--accent-on-dark);
    outline-offset: -2px;
  }

  /* `.view-site` goes where the home icon goes, so it is the first to give way. */
  @media (max-width: 1700px) {
    .view-site {
      display: none;
    }
    .admin-sections :global(.nav-link) {
      padding: 0 13px;
    }
  }

  /* Room for a mark on several sections, and a back cell, at once. */
  @media (max-width: 1400px) {
    .admin-sections :global(.nav-link) {
      padding: 0 10px;
    }
  }

  /* Narrower than this the seven sections and a back cell do not all fit, and a
     strip that scrolls hides whichever is last. AdminSubNav's section cell
     takes over at the same width. */
  @media (max-width: 1239px) {
    .admin-sections {
      display: none;
    }
  }

  @media (max-width: 640px) {
    .admin-wordmark {
      padding: 0 12px;
    }
    /* The arrow alone, as SiteHeader's back cell does. */
    .back-word {
      display: none;
    }
    .admin-home,
    .admin-back {
      padding: 0 10px;
    }
    .admin-theme {
      padding: 0 6px;
    }
  }
  /* The smallest phones: the studio is a section of its own in the menu below. */
  @media (max-width: 370px) {
    .admin-top-nav :global(.design-cog) {
      display: none;
    }
  }
</style>
