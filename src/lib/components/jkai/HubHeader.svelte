<script lang="ts">
  /**
   * The bar on every /jkai page, the same in both applications that draw one
   * (SR-Main and SR-Jkai-Core each hold a copy of this file).
   *
   * Home, the rooms, one usage figure, day or night, jkai. Everything else is
   * in the site map, which the rooms cell, More on a phone and Ctrl or Cmd+K
   * all open. Only a page with pages of its own (Intel, Codegraph, Sources)
   * adds a menu, and only a page two levels down adds a way back.
   */
  import { page } from '$app/state';
  import JkaiMenu from '../JkaiMenu.svelte';
  import DesignCog from '../DesignCog.svelte';
  import RoomMenu from '../RoomMenu.svelte';
  import { homeHoverOpen, mapHoverLeave } from '$lib/nav/nav-map.svelte';
  import { hub, closeHubMenu, toggleHubMenu } from '$lib/jkai/hub-bus.svelte';
  import { useJkaiTheme } from '$lib/jkai/jkai-theme.svelte';
  import { formatGbp } from '$lib/utils/cost-format';
  import { codexMeters, type CodexUsageView } from '$lib/llm/usage-meter';
  import { JKAI_ITEM, SECTIONS, activeSection, parentHref, parentLabel, visibleItems, visibleRooms, wearsRooms } from '$lib/nav/site-nav';

  let {
    spendTodayUsd,
    credit = null,
    codex = null,
    defaultModelId = null,
    buildVersion = 'development',
    member = false,
    memberHome = '/jkai/intel',
    memberReach = [],
  }: {
    spendTodayUsd: number;
    /** Live OpenRouter balance, or null when it could not be read. */
    credit?: { remainingUsd: number; totalUsd: number; usedUsd: number } | null;
    /** ChatGPT subscription position, or null with no Codex login on the host. */
    codex?: CodexUsageView | null;
    /** The model that answers a thread with no pin of its own. */
    defaultModelId?: string | null;
    buildVersion?: string;
    /** Somebody other than the owner: no usage figure, and only what they may open. */
    member?: boolean;
    /** Where a member's hub starts: the first jkai page their permissions open. */
    memberHome?: string;
    /** The pages a member's permissions open (`reachablePages`). */
    memberReach?: readonly string[];
  } = $props();

  /** The site-wide jkai cell; a member sees it only where their grants reach under it. */
  const jkaiCell = $derived(visibleItems([JKAI_ITEM], !member, memberReach)[0] ?? null);

  // ── The one usage figure ────────────────────────────────────────────────
  // Whichever is being used up: a subscription model spends quota, not money,
  // so while one is answering the figure is what is left of the tightest
  // window. Any other model spends money, so it is today's spend. The rest is
  // on the page it opens.
  const meter = $derived(codexMeters(codex, hub.modelId ?? defaultModelId, Date.now())[0] ?? null);
  const usage = $derived(
    meter
      ? { figure: `${Math.round(meter.remainingPercent)}%`, word: `${meter.windowLabel.toLowerCase()} left`, title: meter.title, out: meter.limitReached }
      : {
          figure: formatGbp(spendTodayUsd),
          word: 'today',
          title: `Spent on models today. ${credit ? `${formatGbp(credit.remainingUsd)} of credit left.` : 'The credit left could not be read.'}`,
          out: false,
        },
  );

  // Day or night. Null outside the /jkai layout, where nothing provides it.
  const theme = useJkaiTheme();
  const other = $derived(theme?.value === 'night' ? 'day' : 'night');

  // ── A page's own menu ───────────────────────────────────────────────────
  const menuOpen = $derived(hub.menuOpen);
  const pageMenu = $derived(hub.pageMenu);
  /** A member with too few pages for the rooms cell gets them as a menu instead. */
  const memberRows = $derived(
    member && !wearsRooms(false, memberReach) ? visibleRooms(false, memberReach).flatMap((r) => r.items) : [],
  );
  const groups = $derived(
    pageMenu
      ? pageMenu.groups
      : memberRows.length > 1
        ? [{ heading: 'Yours', rows: memberRows.map((i) => ({ label: i.label, href: i.href, meta: undefined, title: undefined, warn: false })) }]
        : [],
  );

  /**
   * Every address the manifest names. `parentHref()` walks the PATH, which is
   * wrong where a parent is only a routing segment (/jkai/trace has no page),
   * so a way back is checked against these and can never point at a 404.
   */
  const NAV_HREFS = new Set<string>([...SECTIONS.map((s) => s.rootHref), ...SECTIONS.flatMap((s) => s.items.map((i) => i.href))]);
  /** The surfaces a member can be inside, for their way back: up to the root, no further. */
  const MEMBER_ROOTS = [
    { href: '/jkai/notes', label: 'Notes' },
    { href: '/jkai/intel', label: 'Intel' },
    { href: '/jkai/develop', label: 'Develop' },
    { href: '/jkai/codegraph', label: 'Codegraph' },
  ];

  /** One level up. None where that is /jkai itself: the jkai cell is already that. */
  const backTo = $derived.by(() => {
    const path: string = page.url.pathname;
    if (member) {
      const root = MEMBER_ROOTS.find((r) => path === r.href || path.startsWith(`${r.href}/`));
      if (!root || path === root.href) return path === memberHome ? null : { href: memberHome, label: 'Back' };
      return root;
    }
    if (pageMenu?.back && pageMenu.back.href !== '/jkai') return pageMenu.back;
    const href = parentHref(path);
    if (!href || href === '/jkai') return null;
    if (NAV_HREFS.has(href)) return { href, label: parentLabel(path) ?? 'Back' };
    const section = activeSection(path);
    if (!section || section.rootHref === '/jkai') return null;
    return { href: section.rootHref, label: section.label };
  });

  function isCurrent(href: string): boolean {
    const path: string = page.url.pathname;
    if (href === '/jkai') return path === '/jkai';
    return path === href || path.startsWith(`${href}/`);
  }

  $effect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeHubMenu();
    };
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement | null)?.closest('[data-hub-menu]')) return;
      closeHubMenu();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClick, true);
    };
  });
</script>

<header class="hub-hdr">
  <!-- Top left on every page of the site. The same house SiteHeader draws. -->
  <a class="hdr-home" href="/" aria-label="Home" title="Home" onpointerenter={homeHoverOpen} onpointerleave={mapHoverLeave}>
    <svg viewBox="0 0 16 16" width="15" height="15" fill="none" aria-hidden="true">
      <path d="M2 7.2 8 2.2l6 5M3.4 6v7.3h9.2V6" stroke="currentColor" stroke-width="1.4" stroke-linecap="square" stroke-linejoin="miter" />
    </svg>
  </a>
  <!-- Names the room this page is in and opens the site map. A member with too
       few pages for rooms gets nothing here, and the menu below. -->
  <RoomMenu path={page.url.pathname} isOwner={!member} reach={memberReach} chip />

  {#if backTo}
    <a class="back" href={backTo.href}><span aria-hidden="true">←</span> <span class="back-word">{backTo.label}</span></a>
  {/if}

  {#if groups.length}
    <div class="menu-wrap" data-hub-menu>
      <button type="button" class="menu-btn" aria-expanded={menuOpen} aria-haspopup="menu" onclick={toggleHubMenu}>
        <span class="menu-word">{pageMenu?.label ?? 'Pages'}</span>
        <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="M1.5 3.5 5 7l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.4" /></svg>
      </button>
      {#if menuOpen}
        <div class="menu" role="menu">
          {#each groups as group (group.heading)}
            <div class="menu-group">
              <div class="menu-heading">{group.heading}</div>
              {#each group.rows as row (row.href + row.label)}
                <a class="menu-row" class:current={isCurrent(row.href)} href={row.href} title={row.title} onclick={closeHubMenu} role="menuitem">
                  <span class="menu-label">{row.label}</span>
                  {#if row.meta}<span class="menu-meta" class:warn={row.warn}>{row.meta}</span>{/if}
                </a>
              {/each}
            </div>
          {/each}
          <div class="build-version">Build {buildVersion}</div>
        </div>
      {/if}
    </div>
  {/if}

  <div class="hdr-right">
    {#if !member}
      <a class="usage" class:out={usage.out} href="/admin/ops/costs" title={usage.title}>{usage.figure}<span class="usage-word">{usage.word}</span></a>
    {/if}
    {#if theme}
      <button type="button" class="theme" onclick={() => theme.set(other)} aria-label={`Switch to ${other}`} title={`Switch to ${other}`}>{other === 'day' ? 'Day' : 'Night'}</button>
    {/if}
    {#if jkaiCell}
      <span class="hub-jkai"><JkaiMenu item={jkaiCell} path={page.url.pathname} /></span>
    {/if}
    <span class="hub-design"><DesignCog allowed={!member} /></span>
  </div>
</header>

<style>
  /* The masthead: ink in both themes, cream type, the accent lifted to
     --accent-on-dark. The paper tokens (--text-muted, --line-strong) would be
     ink on ink here. */
  .hub-hdr {
    flex: none;
    position: relative;
    /* Over the page's own drawers and sheets, under the grain. */
    z-index: 60;
    display: flex;
    align-items: center;
    gap: 16px;
    height: 46px;
    padding: 0 0 0 16px;
    background: var(--chrome-bg);
    color: var(--chrome-ink);
    /* So it does not run into a dark page header. */
    border-bottom: 1px solid var(--on-ink-16);
    padding-top: env(safe-area-inset-top);
    box-sizing: content-box;
  }
  .hdr-home {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 40px;
    height: 44px;
    margin: 0 -12px;
    color: var(--on-ink-70);
    transition: color var(--t-colour) var(--ease-out);
  }
  :is(.hdr-home, .back, .menu-btn, .usage, .theme):hover {
    color: var(--accent-on-dark);
  }
  :is(.hdr-home, .back, .menu-btn, .usage, .theme):focus-visible {
    outline: 2px solid var(--accent-on-dark);
    outline-offset: 0;
  }
  .hdr-right {
    display: flex;
    align-items: center;
    align-self: stretch;
    gap: 4px;
    flex: none;
    margin-left: auto;
  }
  /* Words on the band, not boxes: the jkai cell is the one filled thing. */
  :is(.back, .menu-btn, .usage, .theme) {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    padding: 0 8px;
    border: 0;
    border-radius: 0;
    background: none;
    font-family: var(--font-body);
    font-size: var(--fs-label);
    line-height: 1;
    white-space: nowrap;
    text-decoration: none;
    color: var(--on-ink-70);
    cursor: pointer;
    transition: color var(--t-colour) var(--ease-out);
  }
  .menu-word {
    display: inline-block;
  }
  .menu-word::first-letter {
    text-transform: uppercase;
  }
  .menu-btn[aria-expanded='true'] {
    color: var(--accent-on-dark);
  }
  .usage {
    font-variant-numeric: tabular-nums;
    color: var(--chrome-ink);
  }
  .usage-word {
    color: var(--on-ink-55);
  }
  /* The subscription has run out and calls are being refused. */
  .usage.out {
    color: var(--accent-on-dark);
  }
  /* Flush with the bar's right edge and its full height, like the site bar's. */
  .hub-jkai {
    display: flex;
    align-self: stretch;
    margin-left: 6px;
  }
  .hub-design {
    display: flex;
    align-self: stretch;
  }

  .menu-wrap {
    position: relative;
  }
  .menu {
    position: absolute;
    left: 0;
    top: 38px;
    z-index: 50;
    width: 250px;
    max-height: calc(100dvh - 120px);
    overflow-y: auto;
    background: var(--bg);
    border: 1px solid var(--line-strong);
    box-shadow: var(--elev-pop);
  }
  .menu-group {
    border-bottom: 1px solid var(--line-hair);
  }
  .menu-heading {
    padding: 8px 12px 6px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    text-transform: uppercase;
    letter-spacing: var(--tracking-label);
    color: var(--text-muted);
  }
  .menu-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    padding: 7px 12px;
    text-decoration: none;
  }
  .menu-row:hover {
    background: var(--accent-tint-04);
  }
  .menu-row.current {
    background: var(--accent-tint-08);
  }
  .menu-row:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .menu-label {
    font-size: var(--fs-label);
    color: var(--text-primary);
  }
  .menu-meta {
    font-size: var(--fs-label);
    color: var(--text-muted);
    white-space: nowrap;
  }
  /* A backlog over its limit: the accent is "needs you" on this palette. */
  .menu-meta.warn {
    color: var(--accent-text);
  }
  .build-version {
    padding: 7px 12px;
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
  }

  @media (max-width: 799px) {
    .hub-hdr {
      gap: 12px;
    }
    .usage-word {
      display: none;
    }
    :is(.back, .menu-btn, .usage, .theme) {
      min-height: 44px;
    }
    /* The arrow alone: beside a page's own title it says enough. */
    .back-word {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    .menu {
      position: fixed;
      top: calc(env(safe-area-inset-top) + 47px);
      left: 0;
      right: 0;
      width: auto;
      border-width: 0 0 1px;
    }
    .menu-row {
      min-height: 44px;
      align-items: center;
    }
  }
</style>
