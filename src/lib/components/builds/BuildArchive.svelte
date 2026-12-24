<script lang="ts">
  // Every build the site has made: sandbox apps, explainers, Forge runs, apps
  // filed from chat, and the changes Develop used to make. Two things here exist
  // nowhere else: the record of how often a build finishes, and the route from
  // a finished build to a card on /projects.
  import { invalidateAll } from '$app/navigation';
  import PromoteModal from '$lib/builds/PromoteModal.svelte';
  import { bucketLabel, bucketOf, outcomeNote, type BuildBucket } from '$lib/builds/build-status';
  import { laneOf, type LaneStat } from '$lib/builds/lane-stats';
  import { publishedLink } from '$lib/builds/published-link';

  interface ArchiveRow {
    id: string; title: string | null; prompt: string; status: string; outcome: string | null;
    planStatus: string | null; origin: string | null; gitTargetConfig: unknown;
    publishedSlug: string | null; projectSlug: string | null; serveConfig: unknown;
    cardTitle: string | null; cardBlurb: string | null; cardTag: string | null;
    iterationCount: number; tokensUsed: number | null; createdAt: string | Date;
    /** A change to the site, made by Develop before 2026-12-24: kept to read. */
    site: boolean;
  }

  let { rows, lanes, member = false }: { rows: ArchiveRow[]; lanes: LaneStat[]; member?: boolean } = $props();

  /** Enough to find a recent one; the rest on asking. */
  const PAGE = 20;
  let filter = $state('all');
  let all = $state(false);
  let promoting = $state<ArchiveRow | null>(null);
  let removing = $state<string | null>(null);
  let notice = $state('');

  const LANE_NAMES: Record<LaneStat['lane'], string> = { repo: 'Change request', app: 'Sandbox app', studio: 'Studio' };

  const published = (b: ArchiveRow) => Boolean(b.publishedSlug || b.projectSlug);
  const filters = $derived([
    { id: 'all', label: 'Every ending', count: rows.length },
    { id: 'published', label: 'Published', count: rows.filter(published).length },
    ...(['delivered', 'proposed', 'capped', 'stopped', 'failed', 'registered'] as const).map((id) => ({
      id: id as string,
      label: bucketLabel(id),
      count: rows.filter((b) => bucketOf(b) === id).length,
    })),
  ].filter((f) => f.id === 'all' || f.count));
  const visible = $derived(
    rows.filter((b) => filter === 'all' || (filter === 'published' ? published(b) : bucketOf(b) === filter)),
  );

  const laneRow = (b: ArchiveRow) => laneOf({ origin: b.origin, gitTargetConfig: b.gitTargetConfig });
  const sourceOf = (b: ArchiveRow): string => {
    if (b.site) return 'Develop';
    if (b.origin === 'chat' || b.origin === 'hermes') return 'From chat';
    if (b.origin === 'forge') return 'Forge';
    return LANE_NAMES[laneRow(b)];
  };
  const day = (value: string | Date) =>
    new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const toneOf = (bucket: BuildBucket) =>
    bucket === 'delivered' ? 'good' : bucket === 'failed' ? 'urgent' : bucket === 'running' ? 'steady' : 'quiet';

  /** A repo build's page already lives in the repo; only its card is missing. */
  const promoteKind = (b: ArchiveRow): 'app' | 'repo' => (laneRow(b) === 'repo' ? 'repo' : 'app');
  /**
   * A card names a page in THIS repo, so only a build that targets this repo can
   * have one. The Forge is a repo build too, but it drives the game repo, so the
   * button there could only produce a card for a page that does not exist here.
   */
  const cardable = (b: ArchiveRow) => {
    const config = b.gitTargetConfig as { repoUrl?: unknown } | null;
    return typeof config?.repoUrl === 'string' && config.repoUrl.includes('SR-Main');
  };
  const canPromote = (b: ArchiveRow) =>
    !['queued', 'pending'].includes(b.status) &&
    (promoteKind(b) === 'repo' ? cardable(b) && !b.projectSlug : !b.publishedSlug);

  async function removeBuild(b: ArchiveRow) {
    // Deleting the row does not delete the files it published. Those live under
    // data/jkai-projects and are copied to the VPS, so a delete here would
    // leave a public page with nothing left in the database able to take it
    // down. Unpublish first; that is what unpublish is for.
    if (publishedLink(b.publishedSlug) && !publishedLink(b.publishedSlug)?.external) {
      notice = 'Unpublish this build before deleting it, or its published files stay on the site with nothing left to remove them.';
      return;
    }
    if (!confirm(`Delete "${b.title ?? 'this build'}"? Its files and history go with it.`)) return;
    removing = b.id;
    try {
      const response = await fetch(`/api/jkai/builds/${b.id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Delete failed');
      notice = 'Build deleted.';
      await invalidateAll();
    } catch {
      notice = 'Could not delete that build.';
    } finally {
      removing = null;
    }
  }

  async function unpublish(b: ArchiveRow) {
    if (!confirm(`Remove the published files for "${b.publishedSlug}"? The build itself is kept.`)) return;
    removing = b.id;
    try {
      const response = await fetch(`/api/jkai/builds/${b.id}/unpublish`, { method: 'POST' });
      notice = response.ok ? 'Unpublished.' : 'Could not unpublish that build; its files are still live.';
      if (response.ok) await invalidateAll();
    } catch {
      notice = 'Could not reach the server; the build is still published.';
    } finally {
      removing = null;
    }
  }

  async function copyLink(b: ArchiveRow) {
    const link = publishedLink(b.publishedSlug) ?? publishedLink(b.projectSlug);
    if (!link) return;
    const href = link.external ? link.href : `${location.origin}${link.href}`;
    try {
      await navigator.clipboard.writeText(href);
      notice = 'Link copied.';
    } catch {
      notice = href;
    }
  }
</script>

<div class="head">
  <div>
    <h2>Every build</h2>
    <p>A finished app can become a card on Projects.</p>
  </div>
  {#if rows.length}
    <label>
      <span>Show</span>
      <select class="text-input" aria-label="Show builds that ended as" bind:value={filter}>
        {#each filters as f (f.id)}<option value={f.id}>{f.label} ({f.count})</option>{/each}
      </select>
    </label>
  {/if}
</div>

{#if lanes.some((l) => l.total > 0)}
  <details>
    <summary>How often a build finishes</summary>
    <!-- Focusable, or a keyboard cannot scroll nine columns on a narrow screen. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="tbl-wrap" tabindex="0" role="region" aria-label="How often a build finishes, by kind">
      <table class="tbl">
        <thead>
          <tr><th scope="col">Kind</th><th scope="col">Ran</th><th scope="col">Delivered</th><th scope="col">Pull request open</th><th scope="col">Usual rounds</th><th scope="col">Hit its limit</th><th scope="col">Stopped</th><th scope="col">Published</th><th scope="col">Never ran</th></tr>
        </thead>
        <tbody>
          {#each lanes as l (l.lane)}
            <tr>
              <th scope="row">{LANE_NAMES[l.lane]}</th>
              <td class="num">{l.ran} of {l.total}</td>
              <td class="num">{l.successRate === null ? 'None ran' : `${l.delivered} (${l.successRate}%)`}</td>
              <td class="num">{l.proposed}</td>
              <td class="num">{l.medianIterations ?? 'None'}</td>
              <td class="num">{l.capped}</td>
              <td class="num">{l.stopped}</td>
              <td class="num">{l.published}</td>
              <td class="num">{l.neverRan}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <p class="note">The percentage counts only builds that ran. Usual rounds is the middle value for the ones that delivered.</p>
  </details>
{/if}

<p class="notice" role="status">{notice}</p>

{#if !visible.length}
  <p class="none">{rows.length ? 'None ended that way.' : 'There are no builds.'}</p>
{:else}
  <ul>
    {#each all ? visible : visible.slice(0, PAGE) as b (b.id)}
      {@const bucket = bucketOf(b)}
      {@const files = publishedLink(b.publishedSlug)}
      {@const link = files ?? publishedLink(b.projectSlug)}
      <li>
        <div class="from"><span>{sourceOf(b)}</span> <span>{day(b.createdAt)}</span></div>
        <div class="what">
          <h3>{#if member}{b.title ?? 'Untitled build'}{:else}<a href="/jkai/builds/{b.id}">{b.title ?? b.prompt.slice(0, 70)}</a>{/if}</h3>
          {#if b.prompt}<p class="line">{b.prompt.slice(0, 180)}</p>{/if}
          <p class="meta">
            <span>{b.iterationCount} {b.iterationCount === 1 ? 'round' : 'rounds'}</span>
            {#if outcomeNote(bucket)}<span>{outcomeNote(bucket)}</span>{/if}
            {#if link}<a href={link.href} target={link.external ? '_blank' : undefined} rel={link.external ? 'noopener noreferrer' : undefined}>{link.external ? link.label : 'Open the page'}</a>{/if}
          </p>
          {#if !member && !b.site}
            <p class="acts">
              {#if canPromote(b)}<button class="btn sm" onclick={() => (promoting = b)}>{promoteKind(b) === 'repo' ? 'Add card' : 'Promote'}</button>{/if}
              {#if published(b)}
                <button class="btn sm" onclick={() => (promoting = b)}>Edit card</button>
                <button class="btn sm" onclick={() => copyLink(b)}>Copy link</button>
              {/if}
              {#if files && !files.external}<button class="btn sm" disabled={removing === b.id} onclick={() => unpublish(b)}>Unpublish</button>{/if}
              <button class="btn sm danger" disabled={removing === b.id} onclick={() => removeBuild(b)}>Delete</button>
            </p>
          {/if}
        </div>
        <span class="end t-{toneOf(bucket)}">{bucketLabel(bucket)}</span>
      </li>
    {/each}
  </ul>
  {#if visible.length > PAGE}
    <p class="more"><button type="button" class="btn" aria-expanded={all} onclick={() => (all = !all)}>{all ? 'Show fewer' : `Show all ${visible.length}`}</button></p>
  {/if}
{/if}

{#if promoting}
  <PromoteModal
    build={promoting}
    kind={promoteKind(promoting)}
    onClose={() => (promoting = null)}
    ondone={async () => { promoting = null; notice = 'Card saved.'; await invalidateAll(); }}
  />
{/if}

<style>
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    justify-content: space-between;
    gap: 10px 20px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--line-strong);
  }
  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
  }
  .head p {
    margin: 6px 0 0;
    color: var(--text-secondary);
  }
  .head label {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .head .text-input {
    min-height: 40px;
    padding-block: 6px;
  }
  details {
    border-bottom: 1px solid var(--line);
    padding: 4px 0;
  }
  summary {
    padding: 10px 0;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
    cursor: pointer;
  }
  summary:hover {
    color: var(--accent-text);
  }
  tbody th {
    font-weight: 600;
    letter-spacing: 0;
    text-transform: none;
    color: var(--text-primary);
  }
  .note {
    margin: 10px 0 12px;
  }
  .notice {
    margin: 12px 0 0;
    color: var(--text-secondary);
  }
  .notice:empty {
    display: none;
  }
  .none {
    margin: 14px 0 0;
    color: var(--text-secondary);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: grid;
    grid-template-columns: 116px minmax(0, 1fr) auto;
    align-items: start;
    gap: 4px 20px;
    padding: 14px 0;
    border-bottom: 1px solid var(--line);
  }
  .from {
    padding-top: 2px;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  .from span {
    display: block;
  }
  .what {
    min-width: 0;
  }
  h3 {
    margin: 0;
    font-family: inherit;
    font-size: var(--fs-body);
    font-weight: 600;
    line-height: 1.35;
    letter-spacing: 0;
    text-transform: none;
    overflow-wrap: anywhere;
  }
  h3 a {
    color: inherit;
    text-decoration: none;
  }
  h3 a:hover {
    color: var(--accent-text);
  }
  .line {
    margin: 3px 0 0;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    margin: 4px 0 0;
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .meta a {
    color: var(--accent-ink);
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 10px 0 0;
  }
  .more {
    margin: 16px 0 0;
  }
  .end {
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .end.t-good {
    color: var(--good);
  }
  .end.t-urgent {
    color: var(--error);
  }
  .end.t-steady {
    color: var(--accent-ink);
  }
  :is(a, summary, .text-input, .tbl-wrap):focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (max-width: 760px) {
    .head label,
    .head .text-input {
      flex: 1 1 100%;
      min-height: 44px;
    }
    li {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .from span {
      display: inline;
    }
    .from span + span {
      margin-left: 8px;
    }
    .what {
      grid-column: 1 / -1;
      grid-row: 2;
    }
    .acts .btn {
      min-height: 44px;
    }
  }
</style>
