<script lang="ts">
  // The design studio: the site's real pages in a live preview, with every
  // setting beside them. A change shows at once on the page in the preview and
  // reaches the site only when it is published. What is published is applied
  // by the root layout (studioCss) and <Layout>.
  //
  // This file is the frame: the bar, the rail of sections, the panel, the page
  // and the inspector. What they share is in studio.svelte.ts, the draft in
  // draft.svelte.ts, the preview in Stage and StudioFrame.
  import { onMount, untrack } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import AllSettingsPanel from '$lib/components/admin/studio/AllSettingsPanel.svelte';
  import CheckPanel from '$lib/components/admin/studio/CheckPanel.svelte';
  import ColourPanel from '$lib/components/admin/studio/ColourPanel.svelte';
  import PosterPanel from '$lib/components/admin/studio/PosterPanel.svelte';
  import Finder from '$lib/components/admin/studio/Finder.svelte';
  import FinishPanel from '$lib/components/admin/studio/FinishPanel.svelte';
  import HistoryPanel from '$lib/components/admin/studio/HistoryPanel.svelte';
  import Icon from '$lib/components/admin/studio/Icon.svelte';
  import Inspector from '$lib/components/admin/studio/Inspector.svelte';
  import KnobPanel from '$lib/components/admin/studio/KnobPanel.svelte';
  import LayoutPanel from '$lib/components/admin/studio/LayoutPanel.svelte';
  import SpacePanel from '$lib/components/admin/studio/SpacePanel.svelte';
  import Stage from '$lib/components/admin/studio/Stage.svelte';
  import ThemePanel from '$lib/components/admin/studio/ThemePanel.svelte';
  import TopBar from '$lib/components/admin/studio/TopBar.svelte';
  import TypePanel from '$lib/components/admin/studio/TypePanel.svelte';
  import VersionsPanel from '$lib/components/admin/studio/VersionsPanel.svelte';
  import { makeKeys } from '$lib/components/admin/studio/keys';
  import { Studio, provideStudio, type StudioPage } from '$lib/components/admin/studio/studio.svelte';
  import { makeTickets } from '$lib/components/admin/studio/tickets';
  import { when } from '$lib/components/admin/studio/when';
  import { SECTIONS, type SectionId } from '$lib/design/settings';
  import { FONTS } from '$lib/design/themes';

  let { data } = $props();
  // svelte-ignore state_referenced_locally (what the page opened with; later loads arrive below)
  const studio = provideStudio(new Studio(data));
  // svelte-ignore state_referenced_locally
  const tickets = makeTickets(data.frameTicket);
  const draft = studio.draft;
  $effect(() => {
    const fresh = data;
    untrack(() => {
      studio.data = fresh;
      draft.siteMoved(fresh.settings);
    });
  });

  /** A phone shows only these, under the preview. History is the way back from a publish. */
  const SMALL: SectionId[] = ['looks', 'colour', 'posters', 'type', 'history'];
  let faces = $state(false);
  let dark = $state(true);
  let listing = $state.raw<{ title: string; pages: StudioPage[] } | null>(null);
  let list = $state<HTMLDialogElement | null>(null);
  let byHand = $state<HTMLDialogElement | null>(null);

  onMount(() => {
    draft.open();
    const asked = data.versions.find((v) => v.id === data.opened);
    if (asked) draft.replace(asked.settings);
    // The samples' own faces, once the page is up: nothing waits for them.
    faces = true;
    const small = matchMedia('(max-width: 899px)');
    const fit = () => {
      if (!small.matches) return;
      Object.assign(studio, { width: 390, view: 'one', zoom: 'fit', picking: false, picked: null });
      if (!studio.section || !SMALL.includes(studio.section)) studio.section = 'looks';
    };
    fit();
    small.addEventListener('change', fit);
    const stop = tickets.keep();
    return () => {
      small.removeEventListener('change', fit);
      stop();
    };
  });
  $effect(() => draft.keep());
  $effect(() => {
    if (listing) list?.showModal();
  });
  $effect(() => {
    if (studio.copying) byHand?.showModal();
  });
  // A message is read and gone; one with something to press stays longer, and
  // bad news stays until something else is said.
  $effect(() => {
    const m = studio.message;
    if (!m || m.bad) return;
    const t = setTimeout(() => (studio.message = null), m.act ? 30_000 : Math.max(7000, m.text.length * 70));
    return () => clearTimeout(t);
  });

  // Leaving with changes not published: a link in the site asks first, and so
  // does the browser on a reload or a closed tab.
  beforeNavigate(({ cancel, type }) => {
    if (!draft.dirty || type === 'leave') return;
    if (!confirm('Your changes are not published. Leave the design studio anyway? ' + (draft.written ? 'They are kept on this computer and offered back when you return.' : 'This browser would not keep them, so they will be lost.'))) cancel();
  });
  function onBeforeUnload(e: BeforeUnloadEvent) {
    if (!draft.dirty) return;
    e.preventDefault();
    e.returnValue = '';
  }

  // ——— a design file dropped anywhere ———

  let leaving: ReturnType<typeof setTimeout> | undefined;
  /** Heard here and inside the previews. Only for files: words can still be dragged into a box. */
  function ondropfile(e: DragEvent) {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    clearTimeout(leaving);
    if (e.type === 'dragover') {
      studio.dropping = true;
      // The browser says it is still there several times a second; silence is the pointer gone.
      leaving = setTimeout(() => (studio.dropping = false), 400);
      return;
    }
    studio.dropping = false;
    const file = e.dataTransfer.files[0];
    void studio.bringFile(file).then((error) => error && studio.say(error, true));
  }

  /** Do what the message offers, and take the message away. */
  function answer() {
    const run = studio.message?.act?.run;
    studio.message = null;
    run?.();
  }

  const onkey = makeKeys(studio);
  /** Every face, so each sample can be shown in its own. */
  const ALL_FONTS = `https://fonts.googleapis.com/css2?${[...new Set(FONTS.map((f) => f.google).filter(Boolean))].map((g) => `family=${g}`).join('&')}&display=swap`;
  const panel = $derived({ layer: studio.layer, inherited: studio.inherited, edit: studio.edit, commit: draft.commit, site: studio.site });
  const section = $derived(SECTIONS.find((s) => s.id === studio.section));
  function setMode(m: 'day' | 'night') {
    if (m === 'night') delete draft.now.mode;
    else draft.now.mode = m;
    draft.commit();
  }
</script>

<svelte:window onbeforeunload={onBeforeUnload} onkeydown={onkey} onkeyup={onkey} onblur={() => (studio.peek = false)} onfocus={studio.refresh} onstorage={draft.heard} ondragover={ondropfile} ondrop={ondropfile} />

<svelte:head>
  <title>Studio — Admin</title>
  {#if faces}<link rel="stylesheet" href={ALL_FONTS} />{/if}
</svelte:head>

<PageWrap>
  <div class="studio">
    <div class="rail">
      <h1>Studio</h1>
      <nav aria-label="Studio sections">
        {#each SECTIONS as s (s.id)}
          <button type="button" class:big={!SMALL.includes(s.id)} aria-pressed={studio.section === s.id} title={s.what} onclick={() => (studio.section = studio.section === s.id ? null : s.id)}>
            <Icon name={s.id} size={20} />{s.label}
          </button>
        {/each}
      </nav>
    </div>

    <div class="rest">
      <TopBar {dark} />
      {#if draft.kept}
        <div class="kept" role="status">
          <p>
            You have changes from {when(draft.kept.at)} that were never published.
            {#if draft.kept.base !== (draft.saved.updatedAt ?? null)}The site has been published since you made them.{/if}
            {#if draft.more}There {draft.more === 1 ? 'is one older set' : `are ${draft.more} older sets`} after these.{/if}
            {#if draft.dirty}What you are making now is kept too; Undo brings it back.{/if}
          </p>
          <button type="button" class="btn sm" onclick={draft.takeKept}>Bring them back</button>
          <button type="button" class="btn sm" onclick={draft.dropKept}>Throw them away</button>
        </div>
      {/if}
      <div class="work">
        {#if section}
          <section class="panel" id="studio-panel" tabindex="-1" data-size={section.id} aria-label={section.label}>
            <header>
              <h2>{section.id === 'all' ? 'All settings' : section.label}</h2>
              {#if !['check', 'history', 'layout'].includes(section.id)}<p>Changes go to <strong>{studio.targetName}</strong></p>{/if}
            </header>
            {#if section.id === 'looks'}
              <ThemePanel {...panel} mode={draft.now.mode} onmode={setMode}>
                {#snippet versions()}<VersionsPanel />{/snippet}
              </ThemePanel>
            {:else if section.id === 'colour'}<ColourPanel {...panel} />
            {:else if section.id === 'posters'}<PosterPanel {...panel} dark={dark ?? true} />
            {:else if section.id === 'type'}<TypePanel {...panel} />
            {:else if section.id === 'shape'}<KnobPanel section="shape" {...panel} />
            {:else if section.id === 'space'}<SpacePanel onpages={(title, pages) => (listing = { title, pages })} />
            {:else if section.id === 'finish'}<FinishPanel {...panel} />
            {:else if section.id === 'layout'}<LayoutPanel />
            {:else if section.id === 'check'}<CheckPanel {tickets} />
            {:else if section.id === 'history'}<HistoryPanel />
            {:else}<AllSettingsPanel />{/if}
          </section>
        {/if}
        <div class="stage"><Stage {tickets} {onkey} {ondropfile} ondark={(d) => (dark = d)} /></div>
        {#if studio.picked}<aside class="side" aria-label="The part you clicked"><Inspector /></aside>{/if}
      </div>
    </div>
    <p class="say" class:bad={studio.message?.bad} role="status">{#if studio.message}<span>{studio.message.text}</span>{#if studio.message.act}<button type="button" onclick={answer}>{studio.message.act.label}</button>{/if}<button type="button" onclick={() => (studio.message = null)}>Close</button>{/if}</p>
  </div>
</PageWrap>

{#if studio.dropping}<div class="cover" aria-hidden="true"><p>Drop to bring this design into your draft</p></div>{/if}
{#if studio.finding}<Finder />{/if}
{#if studio.copying}
  <dialog bind:this={byHand} aria-label="Copy it by hand" onclose={() => (studio.copying = '')}>
    <h2>Copy it by hand</h2>
    <p>The browser would not let the studio copy. It is selected below: press Ctrl C, or Cmd C on a Mac.</p>
    <textarea readonly rows="12" value={studio.copying} aria-label="The text to copy" {@attach (box) => { box.focus(); box.select(); }}></textarea>
    <button type="button" class="btn" onclick={() => byHand?.close()}>Close</button>
  </dialog>
{/if}
{#if listing}
  <dialog bind:this={list} aria-label="Pages changed by {listing.title}" onclose={() => (listing = null)}>
    <h2>{listing.title} changes these pages</h2>
    <ul>
      {#each listing.pages as p (p.route)}
        <li><button type="button" disabled={!studio.pathFor(p.route)} onclick={() => { studio.show(p.route); list?.close(); }}>{p.name}</button></li>
      {/each}
    </ul>
    <button type="button" class="btn" onclick={() => list?.close()}>Close</button>
  </dialog>
{/if}

<style>
  /* The studio fills the window: the admin bar, then this. The row of tabs
     under the bar steps aside where the bar itself has the sections; the pages
     it led to are under More. */
  :global(.admin-shell:has(.studio)) {
    display: flex;
    flex-direction: column;
    height: 100dvh;
    overflow: hidden;
  }
  :global(.admin-shell:has(.studio) > *) {
    flex: none;
  }
  :global(.admin-shell:has(.studio) > .admin-content) {
    flex: 1 1 0;
    min-height: 0;
  }
  :global(.admin-content:has(.studio) :is(.page-wrap, .sr-layout, .sr-layout-body, .sr-region)) {
    display: block !important;
    height: 100%;
    max-width: none !important;
    padding: 0 !important;
  }
  @media (min-width: 1240px) {
    :global(.admin-shell:has(.studio) > .admin-subnav) {
      display: none;
    }
  }
  .studio {
    position: relative;
    display: flex;
    height: 100%;
    background: var(--surface-card);
  }
  .rail {
    display: flex;
    flex: none;
    flex-direction: column;
    width: 72px;
    overflow: hidden auto;
    border-right: 1px solid var(--line-strong);
  }
  h1 {
    display: grid;
    flex: none;
    place-items: center;
    height: 47px;
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--fs-label);
    font-weight: var(--font-display-weight);
    text-transform: uppercase;
    border-bottom: 1px solid var(--line-strong);
  }
  nav {
    display: grid;
  }
  nav button {
    display: grid;
    justify-items: center;
    gap: 4px;
    padding: 9px 2px;
    font-family: var(--font-body);
    font-size: var(--fs-label-xs);
    color: var(--text-secondary);
    background: none;
    border: 0;
    cursor: pointer;
  }
  nav button:hover {
    color: var(--accent-text);
  }
  nav button[aria-pressed='true'] {
    color: var(--bg);
    background: var(--text-primary);
  }
  nav button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .rest {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    min-width: 0;
  }
  .work {
    display: flex;
    flex: 1 1 0;
    min-height: 0;
  }
  .panel,
  .side {
    flex: none;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .panel {
    width: 316px;
    border-right: 1px solid var(--line-strong);
  }
  .panel[data-size='check'] {
    width: 440px;
  }
  .panel[data-size='all'] {
    width: 560px;
  }
  .side {
    width: 288px;
    border-left: 1px solid var(--line-strong);
  }
  .panel > header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 16px;
    border-bottom: 1px solid var(--line-hair);
  }
  h2 {
    margin: 0;
    font-family: var(--font-body);
    font-size: var(--fs-body-lg);
    font-weight: 700;
    letter-spacing: 0;
    text-transform: none;
  }
  .panel > header p {
    margin: 0;
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .stage {
    flex: 1 1 0;
    min-width: 0;
  }
  .kept {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 12px;
    font-size: var(--fs-label);
    background: var(--accent-tint-08);
    border-bottom: 1px solid var(--line-strong);
  }
  .kept p {
    flex: 1 1 0;
    margin: 0;
  }
  .say {
    position: absolute;
    right: 16px;
    bottom: 16px;
    z-index: 50;
    display: flex;
    align-items: baseline;
    gap: 14px;
    width: max-content;
    max-width: min(480px, 90%);
    margin: 0;
    font-size: var(--fs-label);
    color: var(--bg);
    background: var(--text-primary);
  }
  .say span {
    padding: 10px 0 10px 14px;
  }
  .say button {
    padding: 10px 14px 10px 0;
    font: inherit;
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 3px;
    background: none;
    border: 0;
    cursor: pointer;
  }
  .cover {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--bg) 82%, transparent);
    outline: 3px dashed var(--accent);
    outline-offset: -14px;
  }
  .cover p {
    margin: 0;
    padding: 14px 20px;
    background: var(--surface-card);
    border: 1px solid var(--line-strong);
    font-size: var(--fs-body-lg);
    font-weight: 700;
  }
  dialog p {
    margin: 10px 0;
  }
  dialog textarea {
    box-sizing: border-box;
    width: 100%;
    margin-bottom: 12px;
    padding: 10px;
    font-family: var(--font-mono);
    font-size: var(--fs-label);
    color: inherit;
    background: var(--bg);
    border: 1px solid var(--line-strong);
    border-radius: 0;
  }
  .panel:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .say.bad {
    border-left: 4px solid var(--error);
  }
  dialog {
    width: min(720px, 92vw);
    max-height: 80vh;
    margin: auto;
    padding: 20px;
    color: var(--text-primary);
    background: var(--surface-card);
    border: 1px solid var(--line-strong);
  }
  dialog ul {
    margin: 14px 0;
    padding: 0;
    columns: 3 160px;
    list-style: none;
  }
  dialog li button {
    padding: 3px 0;
    font: inherit;
    font-size: var(--fs-label);
    text-align: left;
    color: var(--accent-text);
    background: none;
    border: 0;
    cursor: pointer;
  }
  dialog li button:disabled {
    color: var(--text-muted);
  }

  /* A phone: the page above, then looks, colour, type and history in one column. */
  @media (max-width: 899px) {
    .studio {
      flex-direction: column-reverse;
      justify-content: flex-end;
    }
    .rest {
      min-height: 0;
    }
    .rail {
      order: -1;
      flex-direction: row;
      width: auto;
      overflow: visible;
      border-top: 1px solid var(--line-strong);
      border-right: 0;
    }
    .rail h1 {
      height: auto;
      padding: 0 14px;
      border-bottom: 0;
    }
    nav {
      display: flex;
      flex: 1 1 0;
    }
    nav button {
      flex: 1 1 0;
    }
    /* Above the row of sections, which it would cover. */
    .say {
      right: 8px;
      bottom: 70px;
      max-width: calc(100% - 16px);
    }
    .say button {
      min-height: 44px;
    }
    nav .big,
    .side {
      display: none;
    }
    .work {
      flex-direction: column-reverse;
    }
    .stage {
      flex: none;
      height: 42dvh;
      min-height: 220px;
      border-bottom: 1px solid var(--line-strong);
    }
    .panel,
    .panel[data-size] {
      flex: 1 1 0;
      width: auto;
      min-height: 0;
      border-right: 0;
    }
    .kept {
      flex-wrap: wrap;
    }
    .kept p {
      flex-basis: 100%;
    }
  }
</style>
