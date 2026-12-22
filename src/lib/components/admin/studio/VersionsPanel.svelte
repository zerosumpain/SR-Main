<script lang="ts">
  // The owner's own designs, kept under a name: save the draft as one, bring
  // one back, set two side by side, or wear one on the real site where only
  // the owner sees it. Saving over one, or deleting it, asks first and can be
  // put back.
  import { tick } from 'svelte';
  import { diffStudio, sayChanges } from '$lib/design/diff';
  import { mergeLayers, emptyLayer, type StudioSettings } from '$lib/design/model';
  import { STOCK_ACCENT, STOCK_FONTS, STOCK_PALETTE } from '$lib/design/themes';
  import { act } from './actions';
  import MiniLook from './MiniLook.svelte';
  import { useStudio, type StudioData } from './studio.svelte';
  import { when } from './when';

  const studio = useStudio();
  type Version = StudioData['versions'][number];
  let name = $state('');
  let busy = $state(false);
  let renaming = $state('');
  let newName = $state('');
  let deleting = $state('');
  /** The version about to be replaced by the draft. */
  let over = $state('');
  /** The name just typed is taken, by this one. */
  let taken = $state.raw<Version | null>(null);
  const renameLinks: Record<string, HTMLButtonElement | null> = $state({});

  /** Send a change to the list of versions; the answer is the list as it now is. */
  async function send(action: string, fields: Record<string, string>, done: string): Promise<boolean> {
    busy = true;
    const r = await act<{ versions: Version[] }>(action, fields);
    busy = false;
    if (!r.ok) studio.say(r.error, true);
    else {
      studio.data = { ...studio.data, versions: r.data.versions };
      if (done) studio.say(done);
    }
    return r.ok;
  }
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  /** "Rev A 2": the name with the next number nobody has. */
  function freeName(n: string): string {
    const stem = n.replace(/ \d+$/, '').slice(0, 56);
    for (let i = 2; ; i++) if (!studio.data.versions.some((v) => same(v.name, `${stem} ${i}`))) return `${stem} ${i}`;
  }
  async function save(e: SubmitEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    taken = studio.data.versions.find((v) => same(v.name, n)) ?? null;
    if (!taken) await add(n);
  }
  async function add(n: string) {
    if (!(await send('saveVersion', { name: n, settings: studio.draft.key }, `Saved “${n}”. It is not on the site until you publish it.`))) return;
    name = '';
    taken = null;
  }
  /** Replace what a version holds with the draft, keeping what it held to put back. */
  async function replace(v: Version) {
    const held = JSON.stringify(v.settings);
    if (!(await send('saveVersion', { id: v.id, name: v.name, settings: studio.draft.key }, ''))) return;
    if (taken) name = '';
    over = '';
    taken = null;
    studio.say(`“${v.name}” is now what you have in the draft.`, false, { label: 'Put it back', run: () => void send('saveVersion', { id: v.id, name: v.name, settings: held }, `“${v.name}” is as it was.`) });
  }
  async function remove(v: Version) {
    if (!(await send('deleteVersion', { id: v.id }, ''))) return;
    deleting = '';
    studio.say(`Deleted “${v.name}”.`, false, { label: 'Put it back', run: () => void send('saveVersion', { name: v.name, settings: JSON.stringify(v.settings) }, `“${v.name}” is back, at the top of the list.`) });
  }
  async function rename(e: SubmitEvent, v: Version) {
    e.preventDefault();
    if (await send('renameVersion', { id: v.id, name: newName }, 'Renamed.')) await stopRenaming(v);
  }
  async function stopRenaming(v: Version) {
    renaming = '';
    await tick();
    renameLinks[v.id]?.focus();
  }
  /** Ready to type over, as it opens. */
  function ready(box: HTMLInputElement) {
    box.focus();
    box.select();
  }
  /** What the draft would change in it. */
  const loses = (v: Version) => sayChanges(diffStudio(v.settings, studio.draft.clean, studio.names));
  async function tryOn(v: Version | null) {
    busy = true;
    const r = await act<{ trying: string | null }>(v ? 'try' : 'stopTrying', v ? { id: v.id } : {});
    busy = false;
    if (!r.ok) return studio.say(r.error, true);
    studio.data = { ...studio.data, trying: r.data.trying };
    studio.say(v ? `You are now seeing “${v.name}” on every page of the site, on this device. Nobody else is.` : 'Back to the published design.');
  }
  function compare(v: Version) {
    studio.left = v.id;
    studio.right = 'draft';
    studio.view = 'designs';
  }
  const apart = (s: StudioSettings) => {
    const n = diffStudio(studio.draft.saved, s, studio.names).length;
    return n ? `${n} difference${n === 1 ? '' : 's'} from the site` : 'the same as the site';
  };
  const eff = (s: StudioSettings) => mergeLayers(emptyLayer(), s);
</script>

<section>
  <h3>Your versions</h3>
  <form onsubmit={save}>
    <input class="text-input" bind:value={name} maxlength="60" placeholder="Name this design" aria-label="Name for this design" />
    <button class="btn" disabled={busy || !name.trim()}>Save</button>
  </form>
  {#if taken && same(taken.name, name)}
    {@const v = taken}
    <div class="ask" role="alert">
      <p>You have a “{v.name}” already{loses(v) === 'Nothing changed' ? ', and it is this design' : `. Saving over it changes: ${loses(v)}`}.</p>
      <div class="do">
        <button type="button" class="link" disabled={busy} onclick={() => add(freeName(name))}>Save as “{freeName(name)}”</button>
        <button type="button" class="link" disabled={busy} onclick={() => replace(v)}>Save over it</button>
      </div>
    </div>
  {/if}
  {#if studio.data.versions.length}
    <ul>
      {#each studio.data.versions as v (v.id)}
        {@const l = eff(v.settings)}
        <li>
          <div class="pic">
            <MiniLook
              palette={{ ...STOCK_PALETTE.night, ...l.palette.night }}
              accent={l.accent.night ?? STOCK_ACCENT.night}
              display={l.type.display ?? STOCK_FONTS.display}
              body={l.type.body ?? STOCK_FONTS.body}
              weight={l.type.weight ?? 800}
              corners={Number(l.knobs.corners ?? 0)}
              text=""
            />
          </div>
          <div class="about">
            {#if renaming === v.id}
              <form class="renaming" onsubmit={(e) => rename(e, v)}>
                <input
                  class="text-input"
                  {@attach ready}
                  bind:value={newName}
                  maxlength="60"
                  aria-label="New name for {v.name}"
                  onkeydown={(e) => {
                    if (e.key !== 'Escape') return;
                    e.stopPropagation();
                    void stopRenaming(v);
                  }}
                />
                <button class="btn" disabled={busy || !newName.trim()}>Rename</button>
                <button type="button" class="btn" onclick={() => stopRenaming(v)}>Cancel</button>
              </form>
            {:else}
              <p class="name">{v.name}{#if studio.data.trying === v.id} <span>you are wearing it</span>{/if}</p>
              <p class="m">{when(v.savedAt)} · {apart(v.settings)}</p>
            {/if}
            <div class="do">
              <button type="button" class="link" onclick={() => { studio.draft.replace(v.settings); studio.say(`“${v.name}” is now your draft. Undo puts back what you had.`); }}>Open</button>
              <button type="button" class="link wide" onclick={() => compare(v)}>Compare</button>
              {#if studio.data.trying === v.id}<button type="button" class="link" disabled={busy} onclick={() => tryOn(null)}>Stop trying</button>
              {:else}<button type="button" class="link" disabled={busy} title="See it on the real pages. Nobody else will." onclick={() => tryOn(v)}>Try on the site</button>{/if}
            </div>
            <details>
              <summary>More</summary>
              <div class="do">
                <button type="button" class="link" aria-expanded={over === v.id} disabled={busy} onclick={() => (over = over === v.id ? '' : v.id)}>Save the draft over it</button>
                <button type="button" class="link" bind:this={renameLinks[v.id]} onclick={() => { renaming = v.id; newName = v.name; }}>Rename</button>
                <button type="button" class="link danger" aria-expanded={deleting === v.id} onclick={() => (deleting = deleting === v.id ? '' : v.id)}>Delete</button>
              </div>
              {#if over === v.id}
                {@const what = loses(v)}
                <div class="ask" role="alert">
                  {#if what === 'Nothing changed'}<p>Your draft is the same as “{v.name}”.</p>
                  {:else}
                    <p>This changes “{v.name}”: {what}.</p>
                    <div class="do">
                      <button type="button" class="link" disabled={busy} onclick={() => replace(v)}>Yes, save over it</button>
                      <button type="button" class="link" onclick={() => (over = '')}>Leave it</button>
                    </div>
                  {/if}
                </div>
              {/if}
              {#if deleting === v.id}
                <div class="ask" role="alert">
                  <p>Delete “{v.name}”?</p>
                  <div class="do">
                    <button type="button" class="link danger" disabled={busy} onclick={() => remove(v)}>Yes, delete it</button>
                    <button type="button" class="link" onclick={() => (deleting = '')}>Keep it</button>
                  </div>
                </div>
              {/if}
            </details>
          </div>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="help">Save a design here to come back to it, set it beside another, or try it on the real site before anyone else sees it.</p>
  {/if}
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
  form {
    display: flex;
    min-width: 0;
    gap: 6px;
  }
  /* The name has the row to itself: beside two buttons there is no room to read it. */
  .renaming {
    flex-wrap: wrap;
  }
  form .text-input {
    flex: 1 1 0;
    width: 0;
    padding: 6px 10px;
  }
  .renaming .text-input {
    flex-basis: 100%;
  }
  .help,
  .m {
    margin: 0;
    font-size: var(--fs-label);
    line-height: 1.45;
    color: var(--text-muted);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    gap: 12px;
    padding: 12px 0;
    border-top: 1px solid var(--line-hair);
  }
  .pic {
    flex: none;
    width: 72px;
  }
  .about {
    display: grid;
    flex: 1 1 0;
    align-content: start;
    gap: 4px;
    min-width: 0;
  }
  .name {
    margin: 0;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .name span {
    margin-left: 6px;
    font-size: var(--fs-label-xs);
    font-weight: 400;
    color: var(--accent-text);
  }
  .do {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
  }
  summary {
    font-size: var(--fs-label);
    color: var(--text-muted);
    cursor: pointer;
  }
  details .do {
    padding-top: 6px;
  }
  .ask {
    margin-top: 6px;
    padding: 8px 10px;
    font-size: var(--fs-label);
    line-height: 1.45;
    background: var(--accent-tint-08);
  }
  .ask p {
    margin: 0;
    overflow-wrap: anywhere;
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
  .link.danger {
    color: var(--error);
  }
  .link:disabled {
    opacity: 0.5;
    cursor: default;
  }
  @media (max-width: 899px) {
    .wide {
      display: none;
    }
    /* A finger's height, whether or not the words are long. */
    .link,
    summary {
      min-height: 44px;
      min-width: 44px;
    }
    summary {
      line-height: 44px;
    }
  }
</style>
