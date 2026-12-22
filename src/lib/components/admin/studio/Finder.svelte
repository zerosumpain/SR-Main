<script lang="ts">
  // Find anything in the studio by typing: a setting, a page, a look, a saved
  // version or a section. Enter goes to it.
  import { onMount, tick } from 'svelte';
  import { putLook, putScheme } from '$lib/design/looks';
  import { SECTIONS, SETTINGS, findSettings, settingName, settingNow } from '$lib/design/settings';
  import { LOOKS, SCHEMES } from '$lib/design/themes';
  import { useStudio } from './studio.svelte';

  const studio = useStudio();
  interface Hit {
    key: string;
    kind: string;
    label: string;
    sub: string;
    go: () => void;
  }
  let query = $state('');
  let active = $state(0);
  let box = $state<HTMLDialogElement | null>(null);
  let list = $state<HTMLUListElement | null>(null);

  const has = (text: string, words: string[]) => words.every((w) => text.toLowerCase().includes(w));
  const hits = $derived.by<Hit[]>(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const sections = SECTIONS.filter((s) => !words.length || has(`${s.label} ${s.what}`, words)).map((s): Hit => ({ key: `s-${s.id}`, kind: 'Section', label: s.label === 'All' ? 'All settings' : s.label, sub: s.what, go: () => (studio.section = s.id) }));
    if (!words.length) return sections;
    const settings = findSettings(query).slice(0, 12).map((s): Hit => ({
      key: `c-${s.id}`,
      kind: 'Setting',
      label: settingName(s),
      sub: `${s.group}, now ${s.say(settingNow(s, studio.layer, studio.inherited)).toLowerCase()}`,
      go: () => void studio.goTo(s),
    }));
    const pages = studio.data.picker.filter((p) => has(`${p.name} ${p.path}`, words)).slice(0, 8).map((p): Hit => ({ key: `p-${p.route}`, kind: 'Page', label: p.name, sub: p.path, go: () => (studio.path = p.path) }));
    const looks = [
      ...LOOKS.filter((l) => has(`${l.name} look`, words)).map((l): Hit => ({ key: `l-${l.id}`, kind: 'Look', label: l.name, sub: l.blurb, go: () => studio.edit((x) => putLook(x, l, studio.site, studio.inherited.knobs)) })),
      ...SCHEMES.filter((c) => has(`${c.name} colours scheme`, words)).map((c): Hit => ({ key: `k-${c.id}`, kind: 'Colours', label: c.name, sub: c.blurb, go: () => studio.edit((x) => putScheme(x, c, studio.site)) })),
    ].slice(0, 6);
    const versions = studio.data.versions.filter((v) => has(v.name, words)).map((v): Hit => ({ key: `v-${v.id}`, kind: 'Version', label: v.name, sub: 'Open it as your draft', go: () => studio.draft.replace(v.settings) }));
    return [...settings, ...versions, ...looks, ...pages, ...sections];
  });

  onMount(() => {
    box?.showModal();
  });
  function pick(h: Hit) {
    studio.finding = false;
    h.go();
  }
  async function onKey(e: KeyboardEvent) {
    const n = hits.length;
    if (e.key === 'ArrowDown') active = n ? (active + 1) % n : 0;
    else if (e.key === 'ArrowUp') active = n ? (active - 1 + n) % n : 0;
    else if (e.key === 'Enter') {
      if (hits[active]) pick(hits[active]);
    } else return;
    e.preventDefault();
    await tick();
    list?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (Escape closes a dialog by itself) -->
<dialog bind:this={box} aria-label="Find anything" onclose={() => (studio.finding = false)} onclick={(e) => e.target === box && box?.close()}>
  <!-- svelte-ignore a11y_autofocus (the point of opening it) -->
  <input
    autofocus
    type="text"
    role="combobox"
    aria-expanded="true"
    aria-controls="studio-found"
    aria-activedescendant={hits[active] ? `studio-found-${active}` : undefined}
    aria-label="Find a setting, a page, a look or a version"
    placeholder="Find a setting, a page, a look or a version"
    autocomplete="off"
    spellcheck="false"
    bind:value={query}
    oninput={() => (active = 0)}
    onkeydown={onKey}
  />
  <ul id="studio-found" role="listbox" aria-label="Found" bind:this={list}>
    {#each hits as h, i (h.key)}
      <!-- svelte-ignore a11y_click_events_have_key_events (the search box carries the keys) -->
      <li id="studio-found-{i}" role="option" aria-selected={i === active} onpointermove={() => (active = i)} onclick={() => pick(h)}>
        <span class="t"><strong>{h.label}</strong><span>{h.sub}</span></span>
        <span class="k">{h.kind}</span>
      </li>
    {:else}
      <li class="none">Nothing is called that. There are {SETTINGS.length} settings, listed under All.</li>
    {/each}
  </ul>
</dialog>

<style>
  dialog {
    width: min(620px, 92vw);
    margin: 12vh auto auto;
    padding: 0;
    color: var(--text-primary);
    background: var(--surface-card);
    border: 1px solid var(--line-strong);
  }
  dialog::backdrop {
    background: var(--surface-overlay, transparent);
  }
  input {
    display: block;
    width: 100%;
    box-sizing: border-box;
    padding: 14px 16px;
    font: inherit;
    font-size: var(--fs-body-lg);
    color: inherit;
    background: transparent;
    border: 0;
    border-bottom: 1px solid var(--line-strong);
    outline: none;
  }
  ul {
    max-height: 52vh;
    margin: 0;
    padding: 6px;
    overflow: auto;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 8px 10px;
    cursor: pointer;
  }
  li[aria-selected='true'] {
    color: var(--bg);
    background: var(--text-primary);
  }
  .t {
    display: grid;
    min-width: 0;
  }
  .t span {
    overflow: hidden;
    font-size: var(--fs-label);
    text-overflow: ellipsis;
    white-space: nowrap;
    opacity: 0.75;
  }
  .k {
    flex: none;
    font-size: var(--fs-label);
    opacity: 0.75;
  }
  .none {
    color: var(--text-muted);
    cursor: default;
  }
</style>
