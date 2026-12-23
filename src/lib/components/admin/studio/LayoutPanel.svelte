<script lang="ts">
  // The design studio's Layout: how the page in the preview is arranged,
  // chosen from drawings, and which pages use which.
  import type { LayoutName } from '$lib/layout/layouts';
  import { PROJECTS_VIEWS, type ProjectsView } from '$lib/projects/view-choice';
  import LayoutThumb from './LayoutThumb.svelte';
  import { useStudio, type StudioPage } from './studio.svelte';

  const studio = useStudio();
  const draft = $derived(studio.draft.now);
  const usual = (p: StudioPage) => p.layout ?? (p.route.startsWith('/admin') ? 'column' : 'stream');

  function choose(p: StudioPage, name: string) {
    if (name === usual(p)) delete draft.pageLayouts[p.route];
    else draft.pageLayouts[p.route] = name as LayoutName;
    studio.draft.commit();
  }
  /** Read again each time the preview is drawn. */
  const wall = $derived.by(() => {
    void studio.painted;
    return !!studio.doc?.querySelector('.posters');
  });
  const VIEWS: Record<ProjectsView, string> = { posters: 'Posters', sentence: 'A sentence', place: 'A place', notes: 'Notes' };
  let find = $state('');
  const found = $derived.by(() => {
    const q = find.trim().toLowerCase();
    return q.length < 2 ? [] : studio.data.pages.filter((p) => p.onLayout && (p.name.toLowerCase().includes(q) || p.route.includes(q))).slice(0, 12);
  });
</script>

<section>
  <h3>This page</h3>
  {#if studio.current?.onLayout}
    {@const page = studio.current}
    {@const now = studio.layoutOf(page)}
    <p class="help">How <strong>{page.name}</strong> is arranged. Only this page changes.</p>
    <div class="thumbs sr-grid" data-kind="cols" style="--cols: 2">
      {#each studio.data.layouts as l (l.name)}
        <button type="button" class="thumb" class:on={now === l.name} aria-pressed={now === l.name} onclick={() => choose(page, l.name)} title={l.intent}>
          <LayoutThumb rows={l.rows} weights={l.weights} flow={l.flow} />
          <span class="name">{l.label}</span>
          {#if usual(page) === l.name}<span class="m">The usual one</span>{/if}
        </button>
      {/each}
    </div>
    {#if draft.pageLayouts[page.route]}<button type="button" class="link" onclick={() => choose(page, usual(page))}>Back to the usual layout</button>{/if}
  {:else if studio.path === '/projects'}
    <p class="help">The projects page can be drawn four ways. Pick one to look at it here; nobody else sees it.</p>
    <div class="views" role="group" aria-label="How the projects are drawn">
      {#each PROJECTS_VIEWS as v (v)}
        <button type="button" class:on={studio.projectsView === v} aria-pressed={studio.projectsView === v} onclick={() => (studio.projectsView = studio.projectsView === v ? null : v)}>{VIEWS[v]}</button>
      {/each}
    </div>
    <p class="help">To make one everybody’s, <a href="/admin/content/hero">choose it in Content, Front page</a>. It is not part of a design, so Publish here does not change it.</p>
  {:else if wall}
    <p class="help">{studio.pageName} is a wall of posters, each drawn for its own subject, so there is no layout to choose. What you can change for all of them:</p>
    <p class="ways">
      <button type="button" class="link" onclick={() => (studio.section = 'posters')}>Their colours</button>
      <button type="button" class="link" onclick={() => (studio.section = 'type')}>Their type</button>
      <button type="button" class="link" onclick={() => (studio.section = 'finish')}>Their movement</button>
    </p>
  {:else}
    <p class="help">{studio.pageName} is arranged by hand, so it has no layout to choose.</p>
  {/if}
</section>

<section>
  <h3>Another page</h3>
  <input class="text-input" placeholder="Find a page by name" bind:value={find} aria-label="Find a page" />
  {#if found.length}
    <ul>
      {#each found as p (p.route)}
        <li>
          <span>{p.name}</span>
          <select aria-label="Layout for {p.name}" value={studio.layoutOf(p)} onchange={(e) => choose(p, e.currentTarget.value)}>
            {#each studio.data.layouts as l (l.name)}<option value={l.name}>{l.label}</option>{/each}
          </select>
        </li>
      {/each}
    </ul>
  {:else if find.trim().length > 1}<p class="help">No page with a layout is called that.</p>{/if}
</section>

<section>
  <h3>Which pages use which</h3>
  {#each studio.data.layouts as l (l.name)}
    {@const using = studio.data.pages.filter((p) => p.onLayout && studio.layoutOf(p) === l.name)}
    {#if using.length}
      <details>
        <summary>{l.label} <span class="m">{using.length} page{using.length > 1 ? 's' : ''}</span></summary>
        <ul>
          {#each using as p (p.route)}<li><button type="button" class="link" onclick={() => studio.show(p.route)} disabled={!studio.pathFor(p.route)}>{p.name}</button></li>{/each}
        </ul>
      </details>
    {/if}
  {/each}
</section>

<style>
  section {
    display: grid;
    gap: 10px;
    padding: 16px;
    border-bottom: 1px solid var(--line-hair);
  }
  h3 {
    margin: 0;
    font-size: var(--fs-body);
    font-weight: 600;
  }
  .help {
    margin: 0;
    font-size: var(--fs-label);
    line-height: 1.45;
    color: var(--text-muted);
  }
  .views,
  .ways {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 14px;
    margin: 0;
  }
  .views {
    gap: 6px;
  }
  .views button {
    padding: 6px 10px;
    font: inherit;
    font-size: var(--fs-label);
    color: inherit;
    background: none;
    border: 1px solid var(--line-strong);
    border-radius: 0;
    cursor: pointer;
  }
  .views button.on {
    color: var(--bg);
    background: var(--text-primary);
  }
  .thumbs {
    gap: 8px;
  }
  /* Doubled class: admin's pressed-button styles must not repaint these. */
  .thumb.thumb {
    display: grid;
    gap: 4px;
    align-content: start;
    justify-items: start;
    padding: 8px;
    font: inherit;
    text-align: left;
    color: inherit;
    background: transparent;
    border: 2px solid var(--line-hair);
    border-radius: 0;
    cursor: pointer;
  }
  .thumb.thumb:hover {
    border-color: var(--line-strong);
  }
  .thumb.thumb.on {
    border-color: var(--accent);
    background: var(--accent-tint-08);
  }
  .name {
    font-size: var(--fs-label);
    font-weight: 600;
  }
  .m {
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    padding: 5px 0;
    font-size: var(--fs-label);
  }
  select {
    min-width: 0;
    padding: 5px 6px;
    font: inherit;
    color: inherit;
    background: var(--bg);
    border: 1px solid var(--line-strong);
    border-radius: 0;
  }
  summary {
    padding: 4px 0;
    font-size: var(--fs-label);
    cursor: pointer;
  }
  .link {
    justify-self: start;
    padding: 0;
    font: inherit;
    font-size: var(--fs-label);
    text-align: left;
    color: var(--accent-text);
    background: none;
    border: 0;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .link:disabled {
    color: var(--text-muted);
    text-decoration: none;
    cursor: default;
  }
</style>
