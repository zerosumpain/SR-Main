<script lang="ts">
  /**
   * The bar on every /jkai page, the same in the three applications that draw
   * one (SR-Main, SR-Jkai-Core and SR-Workflows each hold a copy of this file).
   *
   * It is the site's own bar (`SiteHeader`) with two tools of jkai's: one usage
   * figure, and day or night on jkai's own switch. The strip is the room's, as
   * everywhere else; the chat, which is in no room, has none. A page with pages
   * of its own (Intel, Codegraph, Sources) adds a menu, and only a page two
   * levels down adds a way back. On a phone the tab bar below is the strip.
   */
  import { page } from '$app/state';
  import SiteHeader from '../SiteHeader.svelte';
  import { hub, closeHubMenu, toggleHubMenu } from '$lib/jkai/hub-bus.svelte';
  import { useJkaiTheme } from '$lib/jkai/jkai-theme.svelte';
  import type { Ground } from '$lib/now/palette';
  import { formatGbp } from '$lib/utils/cost-format';
  import type { CodexUsageView } from '$lib/llm/usage-meter';
  import { subscriptionMeter, type OpencodeGoUsageView } from '$lib/llm/opencode-go-meter';
  import { SECTIONS, parentHref, parentLabel, roomFor, visibleRooms, wearsRooms } from '$lib/nav/site-nav';

  let {
    spendTodayUsd = null,
    credit = null,
    codex = null,
    opencodeGo = null,
    defaultModelId = null,
    buildVersion = null,
    member = false,
    memberHome = '/jkai/intel',
    memberReach = [],
    ground,
  }: {
    /** Today's model spend. Left out by an app that cannot read it: no usage figure. */
    spendTodayUsd?: number | null;
    /** Live OpenRouter balance, or null when it could not be read. */
    credit?: { remainingUsd: number; totalUsd: number; usedUsd: number } | null;
    /** ChatGPT subscription position, or null with no Codex login on the host. */
    codex?: CodexUsageView | null;
    /** The OpenCode Go allowance, or null with no key or no reading. */
    opencodeGo?: OpencodeGoUsageView | null;
    /** The model that answers a thread with no pin of its own. */
    defaultModelId?: string | null;
    /** Shown at the foot of the page menu. */
    buildVersion?: string | null;
    /** Somebody other than the owner: no usage figure, and only what they may open. */
    member?: boolean;
    /** Where a member's hub starts: the first jkai page their permissions open. */
    memberHome?: string;
    /** The pages a member's permissions open (`reachablePages`). */
    memberReach?: readonly string[];
    /** The colour this page opens in, for the lit cell. Cream where it is not said. */
    ground?: Ground;
  } = $props();

  /** The page's room-mates, as on the rest of the site. */
  const cells = $derived(
    wearsRooms(!member, memberReach)
      ? (visibleRooms(!member, memberReach).find((r) => r.id === roomFor(page.url.pathname)?.id)?.items ?? [])
      : [],
  );

  // ── The one usage figure ────────────────────────────────────────────────
  // Whichever is being used up: a subscription model spends quota, not money,
  // so while one is answering the figure is what is left of the tightest
  // window. Any other model spends money, so it is today's spend. The rest is
  // on the page it opens.
  const meter = $derived(subscriptionMeter({ codex, opencodeGo }, hub.modelId ?? defaultModelId, Date.now()));
  const usage = $derived(
    meter
      ? { figure: `${Math.round(meter.remainingPercent)}%`, word: `${meter.windowLabel.toLowerCase()} left`, title: meter.title, out: meter.limitReached }
      : {
          figure: formatGbp(spendTodayUsd ?? 0),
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
    { href: '/jkai/develop', label: 'Builds' },
    { href: '/jkai/builds', label: 'Builds' },
    { href: '/jkai/codegraph', label: 'Codegraph' },
    { href: '/jkai/canvas', label: 'Workflows' },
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
    // Past an address with no nav row of its own: /jkai/canvas/<slug>/about goes to Workflows.
    let below = path;
    let href = parentHref(below);
    while (href && href !== '/jkai' && !NAV_HREFS.has(href)) {
      below = href;
      href = parentHref(below);
    }
    return href && href !== '/jkai' ? { href, label: parentLabel(below) ?? 'Back' } : null;
  });

  /** The menu row this page is under: the longest that fits, so Search is not lit on Sources. */
  const currentRow = $derived.by(() => {
    const path: string = page.url.pathname;
    return groups
      .flatMap((g) => g.rows.map((row) => row.href))
      .filter((href) => path === href || (href !== '/jkai' && path.startsWith(`${href}/`)))
      .sort((a, b) => b.length - a.length)[0];
  });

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

<div class="hub-hdr">
  <SiteHeader isOwner={!member} reach={memberReach} back={backTo} items={cells} {ground}>
    {#snippet right()}
      {#if groups.length}
        <div class="menu-wrap" data-hub-menu>
          <button type="button" class="nav-tool menu-btn" aria-expanded={menuOpen} aria-haspopup="menu" onclick={toggleHubMenu}>
            <span class="menu-word">{pageMenu?.label ?? 'Pages'}</span>
            <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="M1.5 3.5 5 7l3.5-3.5" fill="none" stroke="currentColor" stroke-width="2.4" /></svg>
          </button>
          {#if menuOpen}
            <div class="menu" role="menu">
              {#each groups as group (group.heading)}
                <div class="menu-group">
                  <div class="menu-heading">{group.heading}</div>
                  {#each group.rows as row (row.href + row.label)}
                    <a class="menu-row" href={row.href} aria-current={row.href === currentRow ? 'page' : undefined} title={row.title} onclick={closeHubMenu} role="menuitem">
                      <span class="menu-label">{row.label}</span>
                      {#if row.meta}<span class="menu-meta" class:warn={row.warn}>{row.meta}</span>{/if}
                    </a>
                  {/each}
                </div>
              {/each}
              {#if buildVersion}<div class="build-version">Build {buildVersion}</div>{/if}
            </div>
          {/if}
        </div>
      {/if}
      {#if !member && spendTodayUsd !== null}
        <a class="nav-tool usage" class:out={usage.out} href="/admin/ops/costs" title={usage.title}>{usage.figure}<span class="usage-word">{usage.word}</span></a>
      {/if}
      {#if theme}
        <button type="button" class="nav-tool" onclick={() => theme.set(other)} aria-label={`Switch to ${other}`} title={`Switch to ${other}`}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="3" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" /></svg>
        </button>
      {/if}
    {/snippet}
  </SiteHeader>
</div>

<style>
  .hub-hdr {
    flex: none;
    position: relative;
    /* Over the page's own drawers and sheets, under the grain. */
    z-index: 60;
    padding-top: env(safe-area-inset-top);
    background: var(--chrome-bg);
  }
  /* It holds the bar, so it rises with it while a menu is open. */
  .hub-hdr:has(:global(:is(.nav-map, .jkai-menu.open))) {
    z-index: 90;
  }
  .menu-word {
    display: inline-block;
  }
  .menu-word::first-letter {
    text-transform: uppercase;
  }
  .usage {
    font-variant-numeric: tabular-nums;
  }
  .usage-word {
    font-weight: 400;
  }
  @media (max-width: 1100px) {
    .usage-word {
      display: none;
    }
  }
  /* The subscription has run out and calls are being refused. */
  .hub-hdr .usage.out {
    color: var(--accent-on-dark);
  }

  .menu-wrap {
    position: relative;
  }
  /* A slab of the bar's own cream, as the site's other menus are. */
  .menu {
    position: absolute;
    right: 0;
    top: 100%;
    z-index: 50;
    width: 260px;
    max-height: calc(100dvh - 120px);
    overflow-y: auto;
    padding: 6px 0;
    background: var(--chrome-ink);
    color: var(--chrome-bg);
  }
  .menu-heading,
  .build-version {
    padding: 10px 14px 6px;
    font-family: var(--font-body);
    font-size: var(--fs-label);
    font-weight: 400;
    line-height: 1.3;
    letter-spacing: 0;
  }
  .menu-row {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 1px;
    box-sizing: border-box;
    min-height: 40px;
    padding: 6px 14px;
    text-decoration: none;
    color: inherit;
  }
  .menu-label {
    font-family: var(--font-display);
    font-size: var(--fs-body);
    font-weight: var(--font-display-weight, 800);
    line-height: 1.1;
    letter-spacing: -0.03em;
  }
  .menu-meta {
    font-family: var(--font-body);
    font-size: var(--fs-label);
    font-weight: 400;
    line-height: 1.3;
    letter-spacing: 0;
  }
  /* A backlog over its limit. */
  .menu-meta.warn {
    font-weight: 700;
  }
  .menu-row:hover,
  .menu-row:focus-visible,
  .menu-row[aria-current='page'] {
    outline: none;
    color: var(--chrome-ink);
    background: var(--chrome-bg);
  }
  .menu-row[aria-current='page']:focus-visible {
    outline: 3px solid var(--accent-on-dark);
    outline-offset: -3px;
  }

  /* The tools of these pages need the width; WildMind is in the menu too. */
  @media (max-width: 1100px) {
    .hub-hdr :global(.roomy .hdr-wild) {
      display: none;
    }
  }
  @media (max-width: 799px) {
    /* The tab bar at the foot has the places. */
    .hub-hdr :global(:is(.hdr-cells, .hdr-wild)),
    .usage-word {
      display: none;
    }
    .hub-hdr :global(.site-nav-bar .hdr-back.in-strip) {
      display: inline-flex;
    }
    /* Short of room, the menu's word gives way before the way back does. */
    .hub-hdr :global(.hdr-right) {
      flex-shrink: 1;
    }
    .menu-wrap,
    .menu-btn {
      min-width: 0;
      max-width: 100%;
    }
    .hub-hdr :global(.nav-tool.menu-btn) {
      gap: 4px;
      padding: 0 6px;
    }
    .menu-btn svg {
      flex: none;
    }
    .menu-word {
      overflow: hidden;
      text-overflow: ellipsis;
      line-height: 1.4;
    }
    .menu {
      position: fixed;
      top: calc(env(safe-area-inset-top) + var(--bar));
      left: 0;
      right: 0;
      width: auto;
    }
  }
</style>
