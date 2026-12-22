<script lang="ts">
  // What publishing would change, in words, with a way to put any line back.
  // Words that would be hard to read are said first and take a second press;
  // ones nobody could read cannot be published at all (the server refuses too).
  import { EVERY_PAGE } from '$lib/design/diff';
  import type { Faint } from '$lib/design/legible';
  import { settingById } from '$lib/design/settings';
  import { LINKED_APPS } from '$lib/design/studio-pages';
  import ChangeList from './ChangeList.svelte';
  import Pop from './Pop.svelte';
  import { useStudio } from './studio.svelte';

  const studio = useStudio();
  let busy = $state(false);
  /** The draft the first press was for: change anything and it is asked again. */
  let pressed = $state('');
  const n = $derived(studio.changes.length);
  const gone = $derived(studio.faint.some((f) => f.gone));
  const sure = $derived(pressed === studio.draft.key);
  /** A change to every page is worn by the other apps too, where the preview cannot go. */
  const beyond = $derived(studio.changes.some((c) => c.where === EVERY_PAGE && c.key !== 'mode'));

  async function publish(close: () => void) {
    if (studio.faint.length && !sure) return void (pressed = studio.draft.key);
    busy = true;
    const ok = await studio.publish();
    busy = false;
    pressed = '';
    if (ok) close();
  }
  function fix(f: Faint, close: () => void) {
    close();
    const sc = f.scope && studio.draft.now.scopes.find((x) => x.route === f.scope!.route && x.exact === f.scope!.exact);
    if (sc) studio.editScope(sc);
    else studio.aim('site');
    const s = settingById(f.setting);
    if (s) void studio.goTo(s);
  }
</script>

{#snippet button()}Publish{#if studio.draft.dirty}<span class="n">{n || ''}</span>{/if}{/snippet}

<Pop {button} label={studio.draft.dirty ? `Publish ${n} change${n === 1 ? '' : 's'}` : 'Nothing to publish'} kind="cta" align="right" width={400} disabled={!studio.draft.dirty}>
  {#snippet children(close)}
    <div class="list">
      {#if studio.faint.length}
        <div class="faint" role="alert">
          <h2>{gone ? 'Nobody could read this' : 'Hard to read'}</h2>
          <ul>
            {#each studio.faint as f, i (i)}
              <li><span>{studio.sayFaint(f)}</span><button type="button" onclick={() => fix(f, close)}>Change it</button></li>
            {/each}
          </ul>
          <p>{gone ? 'It cannot be published until these are 1.5 to 1 or more. Aim for 4.5.' : 'Aim for 4.5 to 1 or more. Under 3 is hard for most people.'}</p>
        </div>
      {/if}
      <h2>{n} change{n === 1 ? '' : 's'} for everyone</h2>
      {#if beyond}<p class="m">Every page also means {LINKED_APPS.slice(0, -1).join(', ')} and {LINKED_APPS.at(-1)}. They take colours, type and corners from here, but the preview cannot show them.</p>{/if}
      <ChangeList
        changes={studio.changes}
        onrevert={(c) => {
          c.revert(studio.draft.now);
          studio.draft.commit();
        }}
      />
    </div>
    <div class="foot">
      <button type="button" class="btn" disabled={busy} onclick={() => { studio.draft.discard(); studio.say('Your changes are gone. Undo brings them back.'); close(); }}>Throw all away</button>
      <button type="button" class="cta" disabled={busy || gone || !studio.draft.dirty} onclick={() => publish(close)}>{busy ? 'Publishing' : studio.faint.length && sure ? 'Publish it anyway' : 'Publish now'}</button>
    </div>
    {#if studio.faint.length && sure && !busy}<p class="again" role="status">Some of it is hard to read. Press again to publish it as it is.</p>{/if}
  {/snippet}
</Pop>

<style>
  .n {
    min-width: 18px;
    padding: 0 4px;
    color: var(--text-primary);
    background: var(--bg);
    text-align: center;
  }
  .list {
    padding: 14px 16px;
  }
  h2 {
    margin: 0;
    font-family: var(--font-body);
    font-size: var(--fs-body);
    font-weight: 700;
    letter-spacing: 0;
    text-transform: none;
  }
  .m,
  .faint {
    font-size: var(--fs-label);
    line-height: 1.45;
  }
  .m {
    margin: 4px 0 0;
    color: var(--text-muted);
  }
  .faint {
    margin-bottom: 16px;
    padding: 12px;
    border: 1px solid var(--error);
  }
  .faint ul {
    margin: 6px 0;
    padding: 0;
    list-style: none;
  }
  .faint li {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    padding: 3px 0;
  }
  .faint li button {
    flex: none;
    padding: 0;
    font: inherit;
    color: var(--accent-text);
    background: none;
    border: 0;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .faint p {
    margin: 0;
  }
  .foot {
    position: sticky;
    bottom: 0;
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 12px 16px;
    background: var(--surface-card);
    border-top: 1px solid var(--line-strong);
  }
  .again {
    margin: 0;
    padding: 0 16px 12px;
    font-size: var(--fs-label);
    text-align: right;
  }
</style>
