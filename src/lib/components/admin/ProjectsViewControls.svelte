<script lang="ts">
  // How /projects is drawn, for everyone: the switch that used to be on the page
  // itself. Saved to app_settings (`projects.view`); the posters are the default.
  // "Look first" opens a view for the owner alone, without saving anything.
  import { enhance } from '$app/forms';
  import { untrack } from 'svelte';
  import { DEFAULT_PROJECTS_VIEW, PROJECTS_VIEWS, type ProjectsView } from '$lib/projects/view-choice';

  let { view, result }: {
    /** The view everyone sees now. */
    view: ProjectsView;
    result?: { projectsSaved?: boolean; projectsError?: string } | null;
  } = $props();

  const SAYS: Record<ProjectsView, string> = {
    posters: 'A wall of posters in the site’s own colours, with a block for each project.',
    sentence: 'The projects told as one long sentence, with notes in the margin.',
    place: 'A town, with one building for each project.',
    notes: 'A page of handwritten notes, with a card for each project.',
  };

  let picked = $state(untrack(() => view));
  let saving = $state(false);
</script>

<section class="nm-sec" aria-labelledby="projects-view-title">
  <div class="nm-sec-hd"><h2 id="projects-view-title">Projects page</h2></div>
  <p>How <a href="/projects">/projects</a> looks, for everyone who visits. “Look first” shows a look to you alone.</p>
  <form method="POST" action="?/projects" use:enhance={() => {
    saving = true;
    return async ({ update }) => {
      try { await update({ reset: false }); } finally { saving = false; }
    };
  }}>
    <fieldset>
      <legend class="sr-only">The look of the projects page</legend>
      {#each PROJECTS_VIEWS as v (v)}
        <div class="look" class:on={picked === v}>
          <label>
            <input type="radio" name="view" value={v} bind:group={picked} />
            <span><b>{v}</b>{#if v === DEFAULT_PROJECTS_VIEW}{' '}(the default){/if}<br />{SAYS[v]}</span>
          </label>
          <a href="/projects?view={v}" target="_blank" rel="noreferrer" aria-label="Look at {v} first">Look first ↗</a>
        </div>
      {/each}
    </fieldset>
    <div class="actions">
      <button class="nm-save-btn" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save look'}</button>
      <span class="summary">Showing {view}.{#if picked !== view}{' '}Unsaved: press Save look.{/if}</span>
    </div>
    {#if result?.projectsError}<p role="alert">{result.projectsError}</p>{/if}
    {#if result?.projectsSaved}<p role="status">Projects page saved.</p>{/if}
  </form>
</section>

<style>
  h2 { font-family: var(--font-display); font-size: var(--fs-body-lg); }
  p { font-size: var(--fs-body); line-height: 1.6; }
  fieldset { min-width: 0; margin: 0 0 16px; padding: 0; border: 0; }
  .look { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 24px; padding: 10px 0; border-bottom: 1px solid var(--divider); }
  label { display: flex; flex: 1 1 260px; align-items: flex-start; gap: 12px; min-height: 44px; font-size: var(--fs-body); line-height: 1.5; cursor: pointer; }
  input { flex: none; margin-top: 0.3em; accent-color: var(--accent); }
  b { font-weight: 600; text-transform: capitalize; }
  .look > a { display: inline-flex; align-items: center; min-height: 44px; }
  .actions { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; }
  .summary { font-size: var(--fs-label); color: var(--text-muted); }
  :is(button, input, a):focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
</style>
