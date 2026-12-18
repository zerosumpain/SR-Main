<script lang="ts">
  // Where the data comes from, and the attribution the licence asks for. Shown
  // on every page of the explorer, so a screenshot or an export carries it.
  import type { Release } from '$lib/curriculum/types';

  let { release, id = undefined, allStatutory = false }: { release: Release; id?: string; allStatutory?: boolean } = $props();

  const published = $derived(
    new Date(`${release.published}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
  );
</script>

<div class="prov stack tight" {id}>
  <p class="kicker">About the data</p>
  <p>
    This is the <strong>draft</strong> national curriculum for England, for first teaching in September 2028, as
    published on {published}. It may change before the final version is published.
  </p>
  <dl class="prov-list">
    <div><dt>Dataset</dt><dd><a class="link" href={release.releaseUrl} rel="noopener" target="_blank">{release.title}</a></dd></div>
    <div><dt>Release</dt><dd>{release.version} · <span class="dim">{release.asset}</span></dd></div>
    <div><dt>Publisher</dt><dd>{release.publisher}</dd></div>
    <div><dt>Prototype</dt><dd><a class="link" href={release.prototype} rel="noopener" target="_blank">nationalcurriculum.uk</a></dd></div>
    <div><dt>Licence</dt><dd><a class="link" href={release.licenceUrl} rel="noopener license" target="_blank">{release.licence}</a></dd></div>
  </dl>
  <p class="note">{release.attribution}</p>
  {#if allStatutory}
    <p class="note">
      Every content statement in this release is draft statutory content. Examples, supporting guidance, glossary
      terms and some sub-statements are non-statutory; a statement's own page marks which.
    </p>
  {/if}
  <p class="note">
    The dataset records no reading order for content statements, so this explorer lists them by key stage, then year,
    then A to Z. Identifiers are the dataset's own; they do not resolve while the curriculum is a draft.
  </p>
</div>

<style>
  .prov-list {
    display: grid;
    gap: 6px;
    margin: 0;
  }
  .prov-list div {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
  }
  .prov-list dt {
    font-family: var(--font-mono);
    font-size: var(--fs-label);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-muted);
    min-width: 7em;
  }
  .prov-list dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
</style>
