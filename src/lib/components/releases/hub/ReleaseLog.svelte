<script lang="ts">
  // THE LOG, for the owner: every release under its day, the session it was
  // built in over it, and its evidence inside it.
  //
  // It reads the SAME URL params as the public half, so a filter typed on one
  // is the same link on the other: the two differ in how much comes back, not
  // in how you ask.
  //
  // What a release opens to is owner-only for one reason: commit prose quotes
  // the data that provoked the change. That is how a personal phone number
  // reached the public internet on 2026-07-29. Shas, file paths and the raw diff
  // never cross to the anonymous payload, and the loader is what stops them, not
  // this template. A release's evidence is only in the page once it is opened.
  import { full, plural } from '$lib/now/maths';
  import { chartHref } from '$lib/releases/chart-links';
  import type { ConsoleDay, ConsoleFilters, ConsoleRelease } from '$lib/releases/console';
  import type { ReleaseSessionsBand } from '$lib/releases/sessions.server';
  import { ideasOf, type ShippedIdea } from '$lib/releases/desk';
  import { leadKind } from '$lib/releases/yard';
  import { groupReleaseWork } from './work-groups';
  import Day from './Day.svelte';
  import Entry from './Entry.svelte';
  import KindTag from './KindTag.svelte';
  import RawDetail from './RawDetail.svelte';
  import SessionLine from './SessionLine.svelte';

  interface Props {
    items: ConsoleRelease[];
    days: Record<string, ConsoleDay>;
    filters: ConsoleFilters;
    hasMore: boolean;
    sessions: ReleaseSessionsBand;
    /** His ideas, by the pull request that built each. */
    ideas: Record<string, ShippedIdea>;
    today: string;
    busy?: boolean;
    /** Re-run the summariser over one release. */
    onRegenerate: (id: number, version: string) => void;
  }
  let { items, days, filters, hasMore, sessions, ideas, today, busy = false, onRegenerate }: Props = $props();

  const dayOf = (d: Date | string) => new Date(d).toISOString().slice(0, 10);
  const timeOf = (d: Date | string) => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

  const byDay = $derived.by(() => {
    const by = new Map<string, ConsoleRelease[]>();
    for (const r of items) (by.get(dayOf(r.deployedAt)) ?? by.set(dayOf(r.deployedAt), []).get(dayOf(r.deployedAt))!).push(r);
    return [...by.entries()].map(([day, list]) => ({ day, count: list.length, groups: groupReleaseWork(list, sessions) }));
  });

  // Keyed by release id and replaced whole, so the template's reads stay reactive.
  let expanded = $state<Record<number, boolean>>({});
  let raw = $state<ConsoleRelease | null>(null);

  /** The kind you filtered by leads, or the release looks like a wrong answer. */
  const kindsOf = (r: ConsoleRelease) => {
    const lead = r.kinds.find((k) => k === filters.kind) ?? leadKind(r.kinds);
    return lead ? [lead, ...r.kinds.filter((k) => k !== lead)] : [];
  };
  function pageHref(page: number): string {
    const href = chartHref(filters, {});
    return page ? href.replace(/(\?[^#]*)?#/, (_, q) => `${q ? `${q}&` : '?'}page=${page}#`) : href;
  }
</script>

{#if items.length === 0}
  <div class="empty"><p class="kicker">Nothing here</p><p>No release matches that. Take a filter off, or look for something else.</p></div>
{:else}
  {#each byDay as d (d.day)}
    <Day day={d.day} {today} count={days[d.day]?.deploys ?? d.count} one="release" churn={days[d.day] ?? null}>
      {#each d.groups as group (group.releases[0].id)}
        <div class="group" class:linked={group.sessions.length > 0}>
          {#each group.sessions as session (session.id)}<SessionLine {session} />{/each}
          {#each group.releases as r (r.id)}
            <Entry
              kinds={kindsOf(r)}
              title={r.title ?? r.commits[0]?.subject ?? r.shortSha}
              summary={r.summary}
              open={expanded[r.id] ?? false}
              ontoggle={() => (expanded = { ...expanded, [r.id]: !expanded[r.id] })}
            >
              {#snippet facts()}
                <b class="repo">{r.repo.split('/').pop()}</b>
                <span>{timeOf(r.deployedAt)}</span>
                <span class="ver">{r.version}</span>
                <span>{full(r.stats.commits ?? 0)} {plural(r.stats.commits ?? 0, 'commit')}</span>
                <span><span class="add">+{full(r.stats.insertions ?? 0)}</span> <span class="del">−{full(r.stats.deletions ?? 0)}</span> in {full(r.stats.files ?? 0)} {plural(r.stats.files ?? 0, 'file')}</span>
                {#each ideasOf(ideas, r.repo, r.stats.prs ?? []) as i (i.href)}<span><a class="link" href={i.href} title={i.title}>Your idea</a>{#if i.worked}. {i.worked}{/if}</span>{/each}
                {#if r.summaryStatus === 'pending'}<span class="tag t-watch">awaiting summary</span>{/if}
                {#if r.summaryStatus === 'failed'}<span class="tag t-urgent">summary failed</span>{/if}
              {/snippet}
              {#if expanded[r.id]}
                {#if r.items.length === 0}
                  <p class="quiet">{r.summaryStatus === 'pending' ? 'Not summarised yet.' : 'Nothing listed: this release changed no code.'}</p>
                {/if}
                {#each r.items as it (it.id)}
                  <section class="change">
                    <h5><KindTag kind={it.kind} />{it.title}</h5>
                    {#if it.summary}<p>{it.summary}</p>{/if}
                    {#if it.includes.length || it.excludes.length}
                      <div class="scope sr-grid" data-kind="tiles" data-fit>
                        {#if it.includes.length}<div><h6>What it includes</h6><ul class="yes">{#each it.includes as line, i (i)}<li>{line}</li>{/each}</ul></div>{/if}
                        {#if it.excludes.length}<div><h6>What it leaves out</h6><ul class="no">{#each it.excludes as line, i (i)}<li>{line}</li>{/each}</ul></div>{/if}
                      </div>
                    {/if}
                    <p class="where">
                      {it.impact === 'user-facing' ? 'User-facing' : 'Internal'}{#if it.confidence === 'low'}, thin evidence{/if}{#if it.surfaces.length}. Seen at {#each it.surfaces as s, i (i)}{i ? ', ' : ''}<code>{s}</code>{/each}{/if}
                    </p>
                    {#if it.files.length || it.commits.length}
                      <details>
                        <summary>Evidence: {it.files.length} {plural(it.files.length, 'file')}, {it.commits.length} {plural(it.commits.length, 'commit')}</summary>
                        <ul class="files">{#each it.commits as c, i (i)}<li><code>{c}</code></li>{/each}{#each it.files as f, i (i)}<li><code>{f}</code></li>{/each}</ul>
                      </details>
                    {/if}
                  </section>
                {/each}

                {#if r.commits.length}
                  <section class="change">
                    <h6>Commits</h6>
                    <ul class="commits">{#each r.commits as c (c.sha)}<li><code>{c.short}</code> {c.subject}</li>{/each}</ul>
                  </section>
                {/if}

                <p class="where">
                  <code title="The commit that went live">{r.shortSha}</code> replaced <code title="The commit before it">{r.prevSha ? r.prevSha.slice(0, 8) : 'nothing'}</code>{#if r.via === 'backfill'}. Read back from git, so its time is approximate{:else}, by {r.via}{/if}{#if r.corrected}. The original stamp was missing, and the diff was repaired against the release before{/if}{#if r.summaryModel}. Summary by {r.summaryModel}{/if}.
                </p>
                {#if r.summaryError}<p class="err">{r.summaryError}</p>{/if}
                <div class="actions">
                  <button type="button" class="btn" onclick={() => (raw = r)}>Full diff detail</button>
                  <button type="button" class="btn" disabled={busy} onclick={() => onRegenerate(r.id, r.version)}>Regenerate summary</button>
                </div>
              {/if}
            </Entry>
          {/each}
        </div>
      {/each}
    </Day>
  {/each}

  {#if filters.page > 0 || hasMore}
    <nav class="pager" aria-label="Pages of the log">
      {#if filters.page > 0}<a class="btn" href={pageHref(filters.page - 1)}>← Newer</a>{:else}<span></span>{/if}
      <span>Page {filters.page + 1}</span>
      {#if hasMore}<a class="btn" href={pageHref(filters.page + 1)}>Older →</a>{:else}<span></span>{/if}
    </nav>
  {/if}

  {#if sessions.unlinkedInWindow > 0}
    <p class="note">{full(sessions.unlinkedInWindow)} more {plural(sessions.unlinkedInWindow, 'session')} ran in these dates with no pull request that reached a release. They are counted in <a class="link" href="/releases/cost">what it cost</a>.</p>
  {/if}
{/if}

{#if raw}<RawDetail release={raw} onclose={() => (raw = null)} />{/if}

<style>
  .group.linked { margin-bottom: 26px; }
  .group.linked:not(:first-child) { margin-top: 26px; }
  .repo { color: var(--text-primary); }
  .ver { font-family: var(--font-mono); font-size: var(--fs-label-xs); }
  .add { color: var(--success); }
  .del { color: var(--error); }

  .change { padding: 18px 0; border-top: 1px solid var(--line-hair); }
  h5 { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin: 0; font-family: var(--font-body); font-size: var(--fs-body); font-weight: 700; line-height: 1.3; }
  h6 { margin: 0 0 6px; font-family: var(--font-body); font-size: var(--fs-label); font-weight: 700; }
  .change p { margin: 8px 0 0; font-size: var(--fs-body-sm); line-height: 1.5; color: var(--text-secondary); overflow-wrap: anywhere; }
  .scope { display: grid; gap: 16px 32px; margin-top: 16px; }
  .change ul { margin: 0; padding: 0; list-style: none; font-size: var(--fs-label); line-height: 1.5; color: var(--text-secondary); }
  .change li { padding: 3px 0; overflow-wrap: anywhere; }
  .scope li { position: relative; padding-left: 20px; }
  .scope li::before { position: absolute; left: 0; font-weight: 700; }
  .yes li::before { content: '+'; color: var(--success); }
  .no li::before { content: '−'; color: var(--text-muted); }
  code { font-family: var(--font-code); font-size: var(--fs-label-xs); color: var(--accent-ink); }
  .change .where, .where { margin: 14px 0 0; font-size: var(--fs-label); line-height: 1.6; color: var(--text-muted); overflow-wrap: anywhere; }
  summary { margin-top: 10px; font-size: var(--fs-label); color: var(--text-secondary); cursor: pointer; }
  summary:hover { color: var(--text-primary); }
  .files { padding-top: 6px; }
  .quiet { margin: 0; font-size: var(--fs-label); color: var(--text-muted); }
  .err { margin: 12px 0 0; font-size: var(--fs-label); color: var(--error); overflow-wrap: anywhere; }
  .actions { margin-top: 18px; }

  .pager { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-top: 44px; padding-top: 18px; border-top: 4px solid var(--text-primary); font-size: var(--fs-label); }
</style>
