<script lang="ts">
  import { isProjectPublic } from '$lib/projects/visibility';
  // Projects — the index of everything built on this site.
  //
  // A REPORT on the design system (docs/design/design-system.md): the ink
  // cover with the bench tallied, then two lettered sections — A, what was
  // built by hand (`$lib/projects/cards.ts`), and B, what an agent built from
  // one prompt. An index is a gallery of links, so each project is one paper
  // tile (`.card.plain`), the same shape for every entry; the bands and the
  // heads are the Report's.
  //
  // It used to read three ways (sentence / place / notes, the landing page's
  // switch). Those views drew their own paper and sky, which cannot follow the
  // site theme; the design system folds them into this one page.
  import type { PageData } from './$types';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import CoverBand from '$lib/components/sr/CoverBand.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import type { StatTile } from '$lib/components/sr/StatDeck.svelte';
  import ShareModal from './ShareModal.svelte';
  import PrivateTeaser from './PrivateTeaser.svelte';
  import { countLockedClick, pickLockedLine, type LockedSaying } from './locked-lines';
  import type { ProjectCard } from '$lib/projects/cards';
  import type { SharePack } from '$lib/projects/share-pack';
  import { resolveProjectCard } from '$lib/jkai/project-card';
  import { countEntries, toEntries, type ProjectEntry } from '$lib/projects/views';

  let { data }: { data: PageData } = $props();
  let projects = $state(data.projects);
  let removing = $state<string | null>(null);
  // The project whose secure-share panel is open (owner-only).
  let shareModal = $state<{ key: string; href: string; title: string; shareBase?: string; sharePassword?: true; sharePacks?: readonly SharePack[] } | null>(null);

  // Per-project public/private overlay. Seeded from the server; toggles update
  // it optimistically.
  //
  // A MISSING KEY DOES NOT MEAN PUBLIC. It means public for a hand-built page
  // and PRIVATE for an AI build's slug — `isProjectPublic` is the server's own
  // rule and the only correct reading of an absent row. Assuming public here
  // told the owner a freshly promoted card was live, with no Private chip and a
  // button whose first click read as "make private" when it already was.
  let vis = $state<Record<string, boolean>>({ ...(data.visibility ?? {}) });
  let toggling = $state<string | null>(null);

  const isPub = (key: string) => isProjectPublic(vis, key);
  // The server has already filtered these against the real visibility map —
  // the public's `data.visibility` is empty, so it cannot be filtered here.
  const shownCards = $derived([...data.cards, ...data.ownerCards]);
  // The agent-built cards keep their build id and source beside them, for Remove.
  const builds = $derived(new Map(projects.map((p) => [p.slug!, p])));
  // The public is only ever sent public cards, and its empty map would read an
  // agent build's slug as private, so only the owner's entries ask the map.
  const entries = $derived(toEntries(shownCards, projects.map(agentCard), data.authenticated ? isPub : () => true));
  const counts = $derived(countEntries(entries.hand, entries.agent));

  const showAgent = $derived(projects.length > 0 || data.authenticated);

  // The state of play on the cover: the bench, tallied by kind.
  const deck = $derived<StatTile[]>([
    { label: 'On the bench', value: String(counts.bench), sub: data.authenticated && counts.hidden ? `${counts.hidden} hidden from the public` : 'projects', tone: 'lit' },
    { label: 'Field studies', value: String(counts.studies), sub: 'arguments you operate' },
    { label: 'Games', value: String(counts.games), sub: 'and simulations' },
    { label: 'Tools', value: String(counts.tools), sub: 'each had a job' },
    { label: 'By an agent', value: String(counts.agent), sub: 'one prompt in' },
  ]);

  /** The card's chips, split from its `a · b · c` strip. */
  const chipList = (chips: string) =>
    chips
      .split('·')
      .map((c) => c.trim())
      .filter(Boolean);

  // The public sees private cards LOCKED: the tiles draw them as ordinary
  // links, so one click listener here, ahead of the link, stops the visit and
  // sends the rambler instead. Keyed on href because that is all an anchor
  // carries, on every tile. `teaser` counts up so a second click replays him;
  // the click count (kept for the tab) sets how fed up he is.
  const lockedHrefs = $derived(new Set([...entries.hand, ...entries.agent].filter((e) => e.locked).map((e) => e.href)));
  let teaser = $state(0);
  let saying = $state<LockedSaying | null>(null);
  const recentLines: string[] = [];

  function stopLocked(ev: MouseEvent) {
    const a = (ev.target as Element | null)?.closest?.('a[href]');
    if (!a || !lockedHrefs.has(a.getAttribute('href') ?? '')) return;
    ev.preventDefault();
    ev.stopPropagation();
    saying = pickLockedLine(countLockedClick(), recentLines);
    teaser++;
  }

  async function toggleVisibility(key: string) {
    const next = !isPub(key);
    toggling = key;
    vis = { ...vis, [key]: next }; // optimistic
    try {
      const res = await fetch('/api/projects/visibility', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, isPublic: next }),
      });
      if (!res.ok) vis = { ...vis, [key]: !next }; // revert on failure
    } catch (err) {
      console.error('Failed to toggle visibility:', err);
      vis = { ...vis, [key]: !next };
    } finally {
      toggling = null;
    }
  }

  function formatDate(d: string | Date) {
    return new Date(d).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }

  /**
   * An AI-built project, in the same shape as a hand-written card. This is the
   * join: `resolveProjectCard` already answers heading/blurb/tag, so the only
   * thing left is to name the three fields the manifest adds.
   */
  function agentCard(project: PageData['projects'][number]): ProjectCard {
    const meta = resolveProjectCard(project);
    return {
      key: project.slug!,
      href: `/projects/${project.slug}/`,
      label: `View ${project.title ?? 'project'}`,
      kind: 'AI Built',
      tag: meta.tag || formatDate(project.createdAt),
      title: meta.heading,
      blurb: meta.blurb,
      chips: `${project.iterationsCompleted} iterations`,
      ...('locked' in project && project.locked ? { locked: true as const } : {}),
    };
  }

  // Two kinds of card, two meanings of "remove". An app build was COPIED to
  // /projects, so removing it deletes those files. A change request's page
  // lives in the repo and is deployed — there is nothing to delete, and only
  // the card is withdrawn. Deleting the route is a code change, not a button.
  async function removeProject(buildId: string, slug: string, source: 'repo' | 'build') {
    const question =
      source === 'repo'
        ? `Remove the card for "${slug}"? The page stays in the repo and stays deployed — this only takes it off this index.`
        : `Remove published project "${slug}"? This deletes the public files but keeps the build.`;
    if (!confirm(question)) return;
    removing = buildId;
    try {
      const res = await fetch(
        source === 'repo'
          ? `/api/jkai/builds/${buildId}/project-card`
          : `/api/jkai/builds/${buildId}/unpublish`,
        { method: source === 'repo' ? 'DELETE' : 'POST' },
      );
      if (res.ok) {
        projects = projects.filter((p) => p.id !== buildId);
      }
    } catch (err) {
      console.error('Failed to remove project:', err);
    } finally {
      removing = null;
    }
  }
</script>

<svelte:head>
  <title>Projects — Strange Ramblings</title>
  <meta name="description" content="Things I've built — interactive field studies, games, and data tools. Some by hand, some developed autonomously by AI." />
  <meta property="og:title" content="Projects — Strange Ramblings" />
  <meta property="og:description" content="Things I've built — interactive field studies, games, and data tools. Some by hand, some developed autonomously by AI." />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://strangeramblings.com/projects" />
</svelte:head>

<!-- The owner's controls for one tile. The public gets nothing here at all. -->
{#snippet controls(e: ProjectEntry)}
  {#if data.authenticated}
    {@const build = e.section === 'agent' ? builds.get(e.key) : undefined}
    <div class="card-actions pj-ctl">
      {#if e.ownerOnly}
        <!-- No toggle and no Share: this card has no `project_visibility` key,
             so the toggle would 400, and a share link would hand out the page. -->
        <span class="pill t-urgent">Owner only</span>
      {:else}
        {#if !isPub(e.key)}<span class="pill t-urgent">Private</span>{/if}
        <button
          class="btn sm"
          type="button"
          onclick={() => (shareModal = { key: e.key, href: e.href, title: e.title, shareBase: e.shareBase, sharePassword: e.sharePassword, sharePacks: e.sharePacks })}
          title="Create a secure share link — opens this project for a recipient even while private"
        >
          Share
        </button>
        <button
          class="btn sm"
          type="button"
          aria-pressed={isPub(e.key)}
          onclick={() => toggleVisibility(e.key)}
          disabled={toggling === e.key}
          title={isPub(e.key)
            ? 'Visible to the public — click to make private'
            : 'Hidden from the public — click to make public'}
        >
          {toggling === e.key ? '…' : isPub(e.key) ? 'Public' : 'Private'}
        </button>
      {/if}
      {#if build}
        <button
          class="btn sm danger"
          type="button"
          onclick={() => removeProject(build.id, build.slug!, build.source)}
          disabled={removing === build.id}
        >
          {removing === build.id ? 'Removing…' : build.source === 'repo' ? 'Remove card' : 'Remove'}
        </button>
      {/if}
    </div>
  {/if}
{/snippet}

<!-- One project: a paper tile. The title is the link; its ::after is
     stretched over the tile so the whole tile takes the click, and the
     owner's controls sit above that layer. -->
{#snippet tile(e: ProjectEntry)}
  {@const chips = chipList(e.chips)}
  <li class="card plain pj" class:pj-private={!e.isPublic}>
    <p class="card-kicker pj-kind">
      <span>{e.kind}</span>
      {#if e.product}<span class="tag t-steady">Product</span>{/if}
      {#if e.locked}<span class="tag">Private</span>{/if}
    </p>
    {#if e.tag}<p class="pj-tag">{e.tag}</p>{/if}
    <h3 class="pj-h">
      <a class="card-title pj-link" href={e.href} data-sveltekit-reload={e.separateApp ? '' : undefined} aria-label={e.label} rel={e.external ? 'noopener' : undefined}>{e.title}</a>
    </h3>
    <p class="card-body pj-blurb">{e.blurb}</p>
    {#if chips.length}
      <p class="card-meta"><span class="vh">Notes: </span>{chips.join(' · ')}</p>
    {/if}
    {@render controls(e)}
    <span class="pj-open" aria-hidden="true">{e.external ? 'Open ↗' : 'Open →'}</span>
  </li>
{/snippet}

<PageFrame
  type="report"
  path="/projects"
  footer={['strangeramblings.com/projects', 'Built by hand, and by an agent from one prompt']}
>
  {#snippet head()}
    <CoverBand
      kicker={`Projects · ${data.dateline}`}
      title={['Things', 'I have built']}
      strap="Long-form arguments you can operate rather than read, games, and tools that had a job to do. Some by hand, some by an agent from a single prompt."
      {deck}
    />
  {/snippet}

  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions
       (the click is the link's own; Enter on a link fires it too) -->
  <div onclickcapture={stopLocked}>
    <section class="band" id="by-hand" aria-labelledby="pj-hand-h">
      <div class="inner">
        <SectionHead
          id="pj-hand-h"
          kicker="A / Built by hand"
          title={['The field studies', '& tools']}
          strap="Long-form arguments you can operate rather than read, and a few tools that had a job to do."
        />
        {#if entries.hand.length}
          <ul class="grid pj-grid" role="list">
            {#each entries.hand as e (e.key)}{@render tile(e)}{/each}
          </ul>
        {:else}
          <div class="empty">
            <p class="kicker">Nothing published yet</p>
            <p>The hand-built projects appear here once one is public.</p>
          </div>
        {/if}
      </div>
    </section>

    {#if showAgent}
      <section class="band tint" id="by-agent" aria-labelledby="pj-agent-h">
        <div class="inner">
          <SectionHead
            id="pj-agent-h"
            kicker="B / By an agent"
            title={['Written by', 'an agent']}
            strap="One prompt in, a working page out. The iteration count is how many passes it took."
          />
          {#if entries.agent.length}
            <ul class="grid pj-grid" role="list">
              {#each entries.agent as e (e.key)}{@render tile(e)}{/each}
            </ul>
          {:else}
            <div class="empty">
              <p class="kicker">Nothing here yet</p>
              <p>No agent-built project is on the index. Only the owner sees this section while it is empty.</p>
            </div>
          {/if}
        </div>
      </section>
    {/if}
  </div>
</PageFrame>

{#key teaser}
  {#if teaser && saying}<PrivateTeaser {saying} onDone={() => (teaser = 0)} />{/if}
{/key}

{#if shareModal}
  <ShareModal
    projectKey={shareModal.key}
    href={shareModal.href}
    shareBase={shareModal.shareBase}
    sharePassword={shareModal.sharePassword === true}
    sharePacks={shareModal.sharePacks ?? []}
    title={shareModal.title}
    onClose={() => (shareModal = null)}
  />
{/if}

<style>
  .pj-grid {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  /* A tile: kicker, tag, title, blurb, notes, then the owner's row and the
     "open" mark pinned to the foot so a row of tiles ends on one line. */
  .pj {
    display: flex;
    flex-direction: column;
    transition: border-color var(--t-base) var(--ease-out);
  }
  .pj:hover,
  .pj:focus-within {
    border-color: var(--line-strong);
  }
  /* The owner's view: a card the public cannot see has a dashed edge. */
  .pj-private {
    border-style: dashed;
  }
  .pj-kind {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
  }
  .pj-tag {
    margin: -4px 0 12px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-note);
    color: var(--text-muted);
  }
  .pj-h {
    margin: 0 0 10px;
    font-size: var(--fs-body-lg);
  }
  .pj-link {
    display: inline;
    font-size: inherit;
    text-decoration: none;
  }
  .pj-link::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 1;
  }
  .pj-blurb {
    flex: 1 0 auto;
  }
  .pj-ctl {
    position: relative;
    z-index: 2;
  }
  .pj-open {
    align-self: flex-end;
    margin-top: 14px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--text-muted);
    transition: color var(--t-base) var(--ease-out);
  }
  .pj:hover .pj-open,
  .pj:focus-within .pj-open {
    color: var(--accent);
  }
  .vh {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
