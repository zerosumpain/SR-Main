<script lang="ts">
  // Every setting in one table, to read, search and change; and the design in
  // and out as a file.
  import { cssFile, studioFile, tokensFile } from '$lib/design/exchange';
  import { SECTIONS, SETTINGS, findSettings, settingName, settingNow, type Setting } from '$lib/design/settings';
  import { download } from './files';
  import SettingControl from './SettingControl.svelte';
  import { useStudio } from './studio.svelte';

  const studio = useStudio();
  let query = $state('');
  let changed = $state(false);
  let open = $state('');

  const own = (s: Setting) => s.read(studio.layer) !== undefined;
  const below = (s: Setting) => s.read(studio.inherited) !== undefined;
  const shown = $derived.by(() => {
    const found = new Set(query.trim() ? findSettings(query) : SETTINGS);
    return SETTINGS.filter((s) => found.has(s) && (!changed || own(s) || below(s)));
  });
  const groups = $derived(SECTIONS.map((x) => ({ ...x, rows: shown.filter((s) => s.section === x.id) })).filter((g) => g.rows.length));
  const setBy = (s: Setting) => (own(s) ? studio.targetName : below(s) ? 'Rest of the site' : 'Original');

  // ——— out ———

  const FILES = [
    { id: 'studio', label: 'Studio file', what: 'Everything, to bring back in here.', name: 'design.json', type: 'application/json', make: () => studioFile(studio.draft.clean) },
    { id: 'tokens', label: 'Design tokens', what: 'This page’s design as JSON, for another design tool.', name: 'design.tokens.json', type: 'application/json', make: () => tokensFile(studio.draft.clean, studio.routeId, studio.path) },
    { id: 'css', label: 'CSS', what: 'The styles this page loads.', name: 'design.css', type: 'text/css', make: () => cssFile(studio.draft.clean, studio.routeId, studio.path) },
  ];

  // ——— in ———

  // A file dropped anywhere on the studio comes in too: the page listens for it.

  let pasted = $state('');
  let failed = $state('');
  /** Open when there is something to read in it: values the last file had that were left out. */
  let importing = $state(studio.leftOut.length > 0);
  async function take(from: Promise<string | null> | string | null) {
    failed = (await from) ?? '';
    if (!failed) pasted = '';
  }
</script>

<section class="files">
  <details>
    <summary>Export</summary>
    <ul>
      {#each FILES as f (f.id)}
        <li>
          <span><strong>{f.label}</strong><span class="m">{f.what}</span></span>
          <button type="button" class="btn sm" aria-label="Download {f.label}" onclick={() => download(f.name, f.make(), f.type)}>Download</button>
          <button type="button" class="btn sm" aria-label="Copy {f.label}" onclick={() => studio.copy(f.make())}>Copy</button>
        </li>
      {/each}
    </ul>
  </details>
  <details bind:open={importing}>
    <summary>Import</summary>
    <div class="drop">
      <p class="m">Drop a studio file or a design-token file anywhere on the studio, choose one here, or paste it. It goes into your draft, not on the site.</p>
      <input type="file" accept=".json,application/json" aria-label="Choose a file" onchange={(e) => { void take(studio.bringFile(e.currentTarget.files?.[0])); e.currentTarget.value = ''; }} />
      <textarea class="text-input area" rows="3" bind:value={pasted} aria-label="Paste a design" placeholder="Paste a design"></textarea>
      <button type="button" class="btn" disabled={!pasted.trim()} onclick={() => take(studio.bringIn(pasted))}>Use what I pasted</button>
      {#if failed}<p class="bad" role="alert">{failed}</p>{/if}
      {#if studio.leftOut.length}
        <details><summary>{studio.leftOut.length} value{studio.leftOut.length === 1 ? '' : 's'} left out: no such setting, or outside what it can be</summary><p class="m">{studio.leftOut.slice(0, 60).join(', ')}</p></details>
      {/if}
    </div>
  </details>
</section>

<section class="find">
  <input class="text-input" type="search" bind:value={query} placeholder="Find a setting" aria-label="Find a setting" />
  <label><input type="checkbox" bind:checked={changed} /> Only what differs from the original</label>
</section>

<table>
  <thead><tr><th scope="col">Setting</th><th scope="col">Now</th><th scope="col">Original</th><th scope="col">Set by</th></tr></thead>
  {#each groups as g (g.id)}
    <tbody>
      <tr class="grp"><th colspan="4" scope="colgroup">{g.label}</th></tr>
      {#each g.rows as s (s.id)}
        {@const now = settingNow(s, studio.layer, studio.inherited)}
        <tr class:set={own(s)}>
          <td><button type="button" class="link" aria-expanded={open === s.id} onclick={() => (open = open === s.id ? '' : s.id)}>{settingName(s)}</button></td>
          <td>{#if s.kind === 'colour' && now}<i style="background: {now}"></i>{/if}{s.say(now)}</td>
          <td class="m">{#if s.kind === 'colour' && s.stock}<i style="background: {s.stock}"></i>{/if}{s.say(s.stock)}</td>
          <td class="m">{setBy(s)}</td>
        </tr>
        {#if open === s.id}
          <tr class="edit"><td colspan="4"><SettingControl setting={s} small={false} /><button type="button" class="link" onclick={() => studio.goTo(s)}>See it with the rest of {g.label}</button></td></tr>
        {/if}
      {/each}
    </tbody>
  {:else}
    <tbody><tr><td colspan="4" class="m">{query.trim() ? 'No setting is called that.' : 'Everything is as it was first designed.'}</td></tr></tbody>
  {/each}
</table>

<style>
  section {
    padding: 12px 16px;
    border-bottom: 1px solid var(--line-hair);
  }
  summary {
    padding: 4px 0;
    font-weight: 600;
    cursor: pointer;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 0;
    border-top: 1px solid var(--line-hair);
  }
  li > span {
    flex: 1 1 0;
  }
  .m {
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  li .m {
    display: block;
  }
  .drop {
    display: grid;
    justify-items: start;
    gap: 10px;
    margin: 6px 0;
    padding: 12px;
    border: 1px dashed var(--line-strong);
  }
  .drop p {
    margin: 0;
  }
  .drop input,
  .drop details {
    max-width: 100%;
    font-size: var(--fs-label);
  }
  .drop textarea {
    box-sizing: border-box;
  }
  .drop summary {
    font-weight: 400;
  }
  .bad {
    font-size: var(--fs-label);
    color: var(--error);
  }
  .find {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 14px;
    background: var(--surface-card);
  }
  .find label {
    flex: none;
    font-size: var(--fs-label);
  }
  .find .text-input {
    padding: 6px 10px;
  }
  table {
    width: 100%;
    font-size: var(--fs-label);
    border-collapse: collapse;
  }
  th,
  td {
    padding: 7px 8px;
    text-align: left;
    vertical-align: baseline;
    border-bottom: 1px solid var(--line-hair);
  }
  :is(th, td):first-child {
    padding-left: 16px;
  }
  td:last-child {
    white-space: nowrap;
  }
  thead th {
    font-weight: 600;
    color: var(--text-muted);
  }
  .grp th {
    padding-top: 18px;
    font-size: var(--fs-body-sm);
    font-weight: 700;
    border-bottom-color: var(--line-strong);
  }
  .set td {
    font-weight: 600;
  }
  .edit td {
    padding-right: 16px;
    background: var(--bg);
  }
  i {
    display: inline-block;
    width: 11px;
    height: 11px;
    margin-right: 5px;
    vertical-align: -1px;
    border: 1px solid var(--line-strong);
  }
  .link {
    padding: 0;
    font: inherit;
    text-align: left;
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }
  .link:hover,
  .edit .link {
    color: var(--accent-text);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
</style>
