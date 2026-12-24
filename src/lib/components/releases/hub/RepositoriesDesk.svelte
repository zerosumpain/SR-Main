<script lang="ts">
  // WHERE IT LIVES: every repository behind the site, how big it is, what has
  // been spent in it, and the way into its releases.
  //
  // The cover's yard is the count: one container is LINES_EACH lines. A list and
  // not a table, so a phone gets every figure without a sideways swipe.
  import { invalidateAll } from '$app/navigation';
  import CoverBand from '$lib/components/sr/CoverBand.svelte';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import StatDeck, { type StatTile } from '$lib/components/sr/StatDeck.svelte';
  import { full, plural } from '$lib/now/maths';
  import { shortDate } from '$lib/releases/seam';
  import { gbp, type RepositorySpend } from '$lib/releases/spend';
  import type { SOURCE_FOOTPRINT } from 'virtual:sr-source-footprint';
  import Rooms from './Rooms.svelte';

  interface Props {
    footprint: typeof SOURCE_FOOTPRINT;
    spend: RepositorySpend[];
    /** The slugs with a release in the log: only these link to it. */
    released: readonly string[];
  }
  let { footprint, spend, released }: Props = $props();

  type Repository = (typeof footprint.repositories)[number];
  const LINES_EACH = 5000;

  const slugOf = (r: Repository) => r.url.replace(/^https:\/\/github\.com\//, '');
  /** The snapshot is ours, but an href is still only ever a web address. */
  const web = (url: string | undefined) => (url && /^https:\/\//.test(url) ? url : null);
  const hasLog = $derived(new Set(released));
  const linesOf = (r: Repository) => r.code.lines + r.tests.lines + r.documentation.lines;

  // Spend joins on the lowercased repository name; SR-Main's sessions are filed
  // under the site's project slug, which repositoryKey maps to sr-main.
  const spendIndex = $derived(new Map(spend.map((r) => [r.repo, r])));
  const spendOf = (r: Repository) => spendIndex.get(r.name.toLowerCase()) ?? null;
  const listedUsd = $derived(footprint.repositories.reduce((n, r) => n + (spendOf(r)?.costUsd ?? 0), 0));
  // Work credited to a project with no line here (server ops, one-off folders),
  // so the spend still adds up to the whole.
  const outside = $derived.by(() => {
    const listed = new Set(footprint.repositories.map((r) => r.name.toLowerCase()));
    return spend.filter((r) => !listed.has(r.repo));
  });
  const outsideUsd = $derived(outside.reduce((n, r) => n + r.costUsd, 0));

  type SortKey = 'size' | 'spend' | 'updated' | 'name';
  const SORTS: { key: SortKey; label: string }[] = [
    { key: 'size', label: 'Biggest' },
    { key: 'spend', label: 'Most spent' },
    { key: 'updated', label: 'Last changed' },
    { key: 'name', label: 'A to Z' },
  ];
  let sort = $state<SortKey>('size');
  const rows = $derived(
    [...footprint.repositories].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'updated') return (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '');
      if (sort === 'spend') return (spendOf(b)?.costUsd ?? 0) - (spendOf(a)?.costUsd ?? 0);
      return linesOf(b) - linesOf(a);
    }),
  );
  const biggest = $derived(Math.max(1, ...footprint.repositories.map(linesOf)));

  const PARTS = $derived([
    { id: 'code', label: 'Code', paint: 'orange', lines: footprint.categories.code.lines },
    { id: 'tests', label: 'Tests', paint: 'paper', lines: footprint.categories.tests.lines },
    { id: 'documentation', label: 'Documentation', paint: 'pale', lines: footprint.categories.documentation.lines },
  ]);
  const yard = $derived(PARTS.map((p) => ({ ...p, n: Math.round(p.lines / LINES_EACH) })));

  const deck = $derived.by((): StatTile[] => [
    { label: 'Repositories', value: full(footprint.repositories.length), sub: 'archived ones left out' },
    { label: 'Lines of code', value: full(footprint.categories.code.lines), sub: `${full(footprint.categories.tests.lines)} more of tests` },
    { label: 'Spent in them', value: gbp(listedUsd), sub: outside.length ? `and ${gbp(outsideUsd)} elsewhere` : 'at API list prices' },
  ]);

  let busy = $state(false);
  let outcome = $state<{ ok: boolean; text: string } | null>(null);

  async function archive(id: string, name: string) {
    if (!confirm(`Archive ${name} on GitHub? It becomes read-only and leaves this list.`)) return;
    busy = true;
    outcome = { ok: true, text: `Archiving ${name}…` };
    try {
      const res = await fetch('/api/site-footprint/archive', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result?.error || result?.message || `HTTP ${res.status}`);
      outcome = { ok: true, text: `${name} is archived.` };
      await invalidateAll();
    } catch (err) {
      outcome = { ok: false, text: `${name} was not archived: ${err instanceof Error ? err.message : 'the request failed'}` };
    } finally {
      busy = false;
    }
  }
</script>

<PageFrame
  type="report"
  path="/releases/repositories"
  note="Physical lines, comments and blanks included; dependencies, vendored files and build output are not. Source copied into two repositories counts in both. SR-Main is measured from this build and the rest are snapshots{footprint.snapshotAt ? ` taken on ${shortDate(footprint.snapshotAt.slice(0, 10))}` : ''}. Spend is what the Claude Code sessions in each would have cost at API list prices."
  footer={['strangeramblings.com/releases/repositories', `${full(footprint.repositories.length)} repositories`, 'Owner only']}
>
  {#snippet head()}
    <CoverBand kicker="Shipped, from here" title={['Where it lives']} strap="Every repository behind the site, how much is in it, and what has been spent there." {deck}>
      <div class="store">
        <ul class="key">
          <li><b>One container, {full(LINES_EACH)} lines.</b></li>
          {#each PARTS as p (p.id)}<li><i style="background: var(--c-{p.paint})" aria-hidden="true"></i>{p.label} <b>{full(p.lines)}</b></li>{/each}
        </ul>
        <div class="crates" aria-hidden="true">
          {#each yard as p (p.id)}{#each { length: p.n } as _, i (i)}<i style="background-color: var(--c-{p.paint})"></i>{/each}{/each}
        </div>
      </div>
    </CoverBand>
  {/snippet}
  {#snippet nav()}<Rooms here="repositories" />{/snippet}

  <section class="band" aria-labelledby="repos-title">
    <div class="inner">
      <h2 class="visually-hidden" id="repos-title">The repositories</h2>
      <div class="sorts" role="group" aria-label="Order the repositories">
        {#each SORTS as s (s.key)}<button type="button" class="chip" aria-pressed={sort === s.key} onclick={() => (sort = s.key)}>{s.label}</button>{/each}
      </div>
      {#if outcome}<p class="outcome" class:bad={!outcome.ok} role="status">{outcome.text}</p>{/if}

      <ul class="repos">
        {#each rows as r (r.id)}
          {@const s = spendOf(r)}
          <li class="repo-row">
            <div class="who">
              <h3>{#if hasLog.has(slugOf(r))}<a href="/releases?repo={encodeURIComponent(slugOf(r))}#release-log">{r.name}</a>{:else}{r.name}{/if}</h3>
              <p>
                <span>{r.role}</span>
                <a href={r.url} target="_blank" rel="noopener noreferrer" aria-label="{r.name} on GitHub">GitHub</a>
                {#if web(r.liveUrl)}<a href={web(r.liveUrl)} target="_blank" rel="noopener noreferrer" aria-label="Open {r.name} live">Live</a>{/if}
              </p>
            </div>
            <div class="size">
              <div class="bar" aria-hidden="true" style="width: {Math.max(0.4, (linesOf(r) / biggest) * 100)}%">
                {#each [['orange', r.code.lines], ['paper', r.tests.lines], ['pale', r.documentation.lines]] as [paint, n] (paint)}{#if n}<i style="flex-grow: {n}; background: var(--c-{paint})"></i>{/if}{/each}
              </div>
              <p><b>{full(r.code.lines)}</b> code, {full(r.tests.lines)} tests, {full(r.documentation.lines)} docs</p>
            </div>
            <p class="spent">{#if s}<b>{gbp(s.costUsd)}{#if s.partialSessions}<span title="{s.partialSessions} {plural(s.partialSessions, 'session')} used a model with no price">+</span>{/if}</b><br />{full(s.sessions)} {plural(s.sessions, 'session')}{:else}No sessions{/if}</p>
            <p class="when">{#if r.updatedAt}Changed<br /><time datetime={r.updatedAt} title={r.revision ? `at ${r.revision.slice(0, 8)}` : undefined}>{shortDate(r.updatedAt.slice(0, 10))}</time>{:else}This build{/if}</p>
            <div class="act">{#if r.id !== 'main'}<button type="button" class="btn sm" disabled={busy} onclick={() => archive(r.id, r.name)} aria-label="Archive {r.name} on GitHub">Archive</button>{/if}</div>
          </li>
        {/each}
      </ul>

      {#if outside.length}
        <details class="outside">
          <summary><b>{gbp(outsideUsd)}</b> was spent outside these repositories, in {full(outside.length)} other {plural(outside.length, 'place')}</summary>
          <ul>{#each outside as o (o.key)}<li><span>{o.label}</span><b>{gbp(o.costUsd)}</b></li>{/each}</ul>
        </details>
      {/if}
    </div>
  </section>
</PageFrame>

<style>
  .store { margin-top: clamp(20px, 2.4vw, 34px); }
  .key { display: flex; flex-wrap: wrap; gap: 6px 24px; margin: 0 0 14px; padding: 0; list-style: none; font-size: var(--fs-body-sm); color: var(--p-text); font-variant-numeric: tabular-nums; }
  .key li { display: inline-flex; align-items: center; gap: 8px; }
  .key i { width: 22px; height: 10px; }
  .crates { display: flex; flex-wrap: wrap; gap: 3px; padding-bottom: 6px; border-bottom: 6px solid var(--p-text); }
  /* The yard's container, with its ribs. */
  .crates i { width: 20px; height: 12px; background-image: repeating-linear-gradient(90deg, transparent 0 3px, color-mix(in srgb, var(--c-ink) 22%, transparent) 3px 4px); }

  .sorts { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 22px; }
  .outcome { margin: 0 0 18px; padding: 12px 16px; background: var(--surface-sunken); border-left: 6px solid var(--success); font-size: var(--fs-body-sm); overflow-wrap: anywhere; }
  .outcome.bad { border-color: var(--error); }

  .repos { margin: 0; padding: 0; list-style: none; border-top: 4px solid var(--text-primary); }
  .repo-row { display: flex; align-items: flex-start; gap: 14px clamp(16px, 2.2vw, 36px); padding: 15px 0; border-bottom: 1px solid var(--line-strong); font-variant-numeric: tabular-nums; }
  .repo-row p { margin: 0; font-size: var(--fs-label); line-height: 1.5; color: var(--text-secondary); }
  .repo-row b { color: var(--text-primary); }
  .who { flex: 0 0 25%; min-width: 0; }
  h3 { margin: 0; font-family: var(--font-body); font-size: var(--fs-body-lg); font-weight: 700; line-height: 1.28; overflow-wrap: anywhere; }
  h3 a { color: var(--text-primary); text-decoration: underline; text-decoration-color: var(--line-strong); text-decoration-thickness: 2px; text-underline-offset: 0.2em; }
  h3 a:hover { text-decoration-color: currentcolor; }
  .who p { display: flex; flex-wrap: wrap; gap: 0 12px; }
  .who p a { color: var(--accent-ink); text-underline-offset: 3px; }
  .size { flex: 1; min-width: 0; padding-top: 5px; }
  .size p { margin-top: 7px; }
  .bar { display: flex; height: 16px; min-width: 3px; }
  .bar i { flex: 0 1 0; min-width: 0; }
  .spent { flex: 0 0 6.5rem; }
  .spent b { font-size: var(--fs-body); }
  .when { flex: 0 0 4.5rem; }
  .act { flex: 0 0 5.75rem; text-align: right; }

  .outside { margin-top: 26px; font-size: var(--fs-body-sm); }
  .outside summary { cursor: pointer; }
  .outside ul { columns: 260px auto; column-gap: 36px; margin: 14px 0 0; padding: 0; list-style: none; font-size: var(--fs-label); }
  .outside li { display: flex; justify-content: space-between; gap: 12px; padding: 6px 0; border-bottom: 1px solid var(--line-hair); break-inside: avoid; font-variant-numeric: tabular-nums; }
  .outside li span { min-width: 0; overflow-wrap: anywhere; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

  @media (max-width: 860px) {
    .repo-row { flex-wrap: wrap; }
    .who, .size { flex: 1 0 100%; }
    .spent { flex: 1; }
    .crates i { width: 13px; height: 9px; }
    .crates { gap: 2px; }
  }
</style>
