<script lang="ts">
  // What was on the site before, each time it was published, and how to make
  // the published design the code's own.
  import { diffStudio, sayChanges } from '$lib/design/diff';
  import { normaliseStudio } from '$lib/design/model';
  import { LAYOUT_LABELS, permanentExport, withoutMoved, type PermanentEdit } from '$lib/design/studio-permanent';
  import { download } from './files';
  import { useStudio } from './studio.svelte';
  import { when } from './when';

  const studio = useStudio();
  /** Each publish with what it changed: against the one before it, or the original. */
  const past = $derived.by(() => {
    const all = [{ savedAt: studio.draft.saved.updatedAt, settings: studio.draft.saved }, ...studio.data.history];
    return all.map((h, i) => ({ ...h, said: sayChanges(diffStudio(all[i + 1]?.settings ?? normaliseStudio({}), h.settings, studio.names)) }));
  });

  // What is published, as edits to the code. scripts/studio-make-permanent.mjs applies the file.
  const permanent = $derived(permanentExport(studio.draft.saved));
  const json = $derived(JSON.stringify(permanent, null, 2) + '\n');
  /** One line per change, leaving out the shades an accent brings with it. */
  const lines = $derived(permanent.edits.filter((e) => !e.follows).map((e) => ({ say: say(e), code: e.repo === 'SR-Main' ? 'This site’s code' : 'The shared design tokens' })));
  function say(e: PermanentEdit): string {
    if (e.kind !== 'page-layout') return e.say;
    return `${studio.names.page(e.route)}: ${e.from ? LAYOUT_LABELS[e.from] : 'its usual layout'} becomes ${LAYOUT_LABELS[e.to]}`;
  }
  /** What is left in the draft once the code has its share. */
  function clearMoved() {
    const before = studio.changes.length;
    studio.draft.replace(withoutMoved(studio.draft.clean, studio.draft.saved));
    if (studio.changes.length === before) return studio.say('Your draft has none of these in it, so there was nothing to clear.');
    studio.say(`Cleared from your draft${permanent.stays.length ? ', and the rest is still in it' : ''}. If the preview looks just as it did, publish. If it changed, the release is not live yet: press Undo.`);
  }
</script>

<section>
  <p class="help">Each time you publish, the design before is kept here. Bring one back to your draft, look at it, then publish it.</p>
  <ol>
    {#each past as h, i (i)}
      <li>
        <p class="t">{i ? when(h.savedAt) : `On the site now`}{#if !i} <span class="m">{when(h.savedAt)}</span>{/if}</p>
        <p class="m">{h.said}</p>
        {#if i}<button type="button" class="link" onclick={() => { studio.draft.replace(h.settings); studio.say('That design is now your draft. Publish it to put it back on the site.'); }}>Bring it back</button>{/if}
      </li>
    {/each}
  </ol>
  <button type="button" class="btn" onclick={() => { studio.draft.replace(normaliseStudio({})); studio.say('Your draft is the original design. Publish to put it on the site.'); }}>Start again from the original design</button>
</section>

<section>
  <h3>Make it permanent</h3>
  <p class="help">
    What you publish here is laid over the site’s code, which still holds the original design. To make the published design
    the code’s own, so there is one design and not two, move it across.
  </p>
  {#if studio.draft.dirty && (lines.length || permanent.stays.length)}<p class="m">This is what is on the site now, not the changes you have not published.</p>{/if}
  {#if lines.length}
    <ol class="steps">
      <li>Download this file and hand it to a coding session. It runs <code>scripts/studio-make-permanent.mjs</code> on the file in a copy of the code and opens a pull request.</li>
      <li>
        Once that release is live, press <strong>Clear what the code has now</strong> below, then publish.
        {#if permanent.stays.length}Only the settings listed first are cleared. The others have no place in the code yet, so they stay here and the site needs them here.
        {:else}The site looks the same; the values now come from the code.{/if}
      </li>
    </ol>
    <h4>Goes into the code</h4>
    <ul>
      {#each lines as l, i (i)}<li><p>{l.say}</p><p class="m">{l.code}</p></li>{/each}
    </ul>
  {/if}
  {#if permanent.stays.length}
    <h4>Stays in the studio</h4>
    {#if !lines.length}<p class="help">Nothing you have published has a place in the code yet, so there is nothing to move. Leave it published here.</p>{/if}
    <ul>
      {#each permanent.stays as line, i (i)}<li><p>{line}</p></li>{/each}
    </ul>
  {/if}
  {#if lines.length}
    <div class="do">
      <button type="button" class="btn" onclick={() => download(`design-studio-${(studio.draft.saved.updatedAt ?? new Date().toISOString()).slice(0, 10)}.json`, json)}>Download</button>
      <button type="button" class="btn" onclick={() => studio.copy(json)}>Copy</button>
      <button type="button" class="btn" onclick={clearMoved}>Clear what the code has now</button>
    </div>
  {:else if !permanent.stays.length}
    <p class="help">Nothing to make permanent: the site is on the original design.</p>
  {/if}
</section>

<style>
  section {
    display: grid;
    justify-items: start;
    gap: 12px;
    padding: 16px;
    border-bottom: 1px solid var(--line-hair);
  }
  h3,
  h4,
  p {
    margin: 0;
  }
  h4 {
    font-size: var(--fs-label);
    font-weight: 600;
  }
  h3 {
    font-size: var(--fs-body);
    font-weight: 600;
  }
  .help,
  .m,
  li {
    font-size: var(--fs-label);
    line-height: 1.45;
  }
  .help,
  .m {
    color: var(--text-muted);
  }
  ol,
  ul {
    width: 100%;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    padding: 10px 0;
    border-bottom: 1px solid var(--line-hair);
  }
  .steps {
    padding-left: 20px;
    list-style: decimal;
    box-sizing: border-box;
  }
  .steps li {
    border-bottom: 0;
    padding: 4px 0;
  }
  .t {
    font-weight: 600;
  }
  .t .m {
    margin-left: 6px;
    font-weight: 400;
  }
  section > .btn {
    white-space: normal;
  }
  .do {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .do .btn {
    white-space: normal;
  }
  .link {
    padding: 0;
    font: inherit;
    font-size: var(--fs-label);
    color: var(--accent-text);
    background: none;
    border: 0;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
</style>
