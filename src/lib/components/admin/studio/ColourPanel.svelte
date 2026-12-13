<script lang="ts">
  // The design studio's Colour tab: the highlight colour for dark and light
  // pages, picked from swatches with a sample and a readability verdict, and
  // a colour of its own for any part of the site.
  import Swatches from '$lib/components/admin/studio/Swatches.svelte';
  import { GROUNDS, STOCK_ACCENT, contrast, type StudioSettings } from '$lib/design/studio';
  import { accentsCovering, areasCovering } from '$lib/design/studio-filter';

  interface Props {
    draft: StudioSettings;
    areas: { label: string; route: string; group: string }[];
    pages: { route: string; name: string }[];
    rooms: string[];
    /** Record the draft as one undo step. */
    commit: () => void;
    /** Preview a page. */
    onshow: (route: string) => void;
    /** Only the colours in force on this route (the page in the preview), or null for all. */
    only?: string | null;
    /** The previewed page's name. */
    pageName?: string;
  }
  let { draft = $bindable(), areas, pages, rooms, commit, onshow, only = null, pageName = 'this page' }: Props = $props();

  // With a page in view: its own colours, and the parts of the site it is in as the quick way to add one.
  const here = $derived(only === null ? null : new Set(accentsCovering(draft.pageAccents, only)));
  const offers = $derived(only === null ? [] : areasCovering(areas, only, draft.pageAccents));
  function addFor(route: string) {
    draft.pageAccents.push({ route, night: accent('night'), day: accent('day') });
    commit();
  }

  const STOCK = STOCK_ACCENT;
  const DAY = [
    { hex: '#c4570a', name: 'Burnt orange (the original)' },
    { hex: '#b3361f', name: 'Brick' },
    { hex: '#b0243f', name: 'Crimson' },
    { hex: '#8a2d6b', name: 'Plum' },
    { hex: '#5b3fa6', name: 'Violet' },
    { hex: '#2f4aa8', name: 'Indigo' },
    { hex: '#0e5b66', name: 'Petrol' },
    { hex: '#0f7a6b', name: 'Teal' },
    { hex: '#2d7a3a', name: 'Forest' },
    { hex: '#6b6a12', name: 'Olive' },
    { hex: '#a26a00', name: 'Ochre' },
    { hex: '#1a1008', name: 'Ink' },
  ];
  const NIGHT = [
    { hex: '#e07b2a', name: 'Ember orange (the original)' },
    { hex: '#ff8a3d', name: 'Tangerine' },
    { hex: '#ff6b5b', name: 'Coral' },
    { hex: '#ff5fa2', name: 'Hot pink' },
    { hex: '#e055ff', name: 'Magenta' },
    { hex: '#a78bfa', name: 'Lavender' },
    { hex: '#5cb8ff', name: 'Sky' },
    { hex: '#2ee6e6', name: 'Cyan' },
    { hex: '#3ee6a0', name: 'Mint' },
    { hex: '#b6f03c', name: 'Lime' },
    { hex: '#ffd23f', name: 'Sunshine' },
    { hex: '#f2e6c9', name: 'Cream' },
  ];
  const accent = (t: 'day' | 'night') => draft.accent[t] ?? STOCK[t];
  function pickAccent(t: 'day' | 'night', hex: string) {
    if (hex === STOCK[t]) delete draft.accent[t];
    else draft.accent[t] = hex;
    commit();
  }
  function readability(hex: string, ground: 'day' | 'night'): { word: string; ok: 'good' | 'fair' | 'poor' } {
    const c = contrast(hex, GROUNDS[ground]);
    if (c >= 4.5) return { word: 'Easy to read, even as small text', ok: 'good' };
    if (c >= 3) return { word: 'Fine for buttons and headings; small text may be faint', ok: 'fair' };
    return { word: 'Hard to read on this background', ok: 'poor' };
  }

  let newArea = $state('');
  function addArea() {
    if (!newArea || draft.pageAccents.some((p) => p.route === newArea)) return;
    draft.pageAccents.push({ route: newArea, night: accent('night'), day: accent('day') });
    newArea = '';
    commit();
  }
  const areaName = (route: string) => areas.find((a) => a.route === route)?.label ?? pages.find((p) => p.route === route)?.name ?? route;

</script>

  <p class="intro">The highlight colour is used for links, buttons, labels and marks across the site.</p>
  {#each [['night', 'Dark pages', 'The pop of colour on dark backgrounds: the night theme, jkai and dark bands.'], ['day', 'Light pages', 'The same on the paper-coloured pages.']] as const as [t, title, sub] (t)}
    {@const hex = accent(t)}
    {@const r = readability(hex, t)}
    <section class="colour">
      <h3>{title}</h3>
      <p class="help">{sub}</p>
      <Swatches label="{title} highlight colour" colours={t === 'night' ? NIGHT : DAY} value={hex} onpick={(h) => pickAccent(t, h)} />
      <div class="sample {t}" style="--pick: {hex}">
        <span class="s-kicker">Kicker label</span>
        <span class="s-title">A headline</span>
        <span class="s-text">Body text with <u>a link in it</u>.</span>
        <span class="s-row"><span class="s-btn">Button</span><span class="s-tag">Tag</span></span>
      </div>
      <p class="read {r.ok}">
        <svg viewBox="0 0 16 16" aria-hidden="true">{#if r.ok === 'poor'}<path d="M8 2 15 14H1Z M8 6v4 M8 12v.5" />{:else}<path d="m3 8 3 3 7-7" />{/if}</svg>
        {r.word}
      </p>
      {#if draft.accent[t]}<button type="button" class="link" onclick={() => pickAccent(t, STOCK[t])}>Back to the original</button>{/if}
    </section>
  {/each}

  <section class="colour">
    <h3>A different colour for one part of the site</h3>
    <p class="help">Give a section its own highlight, for example Health in green. It covers every page in that section.</p>
    {#each draft.pageAccents as pa, i (pa.route)}
      {#if !here || here.has(i)}
      <div class="area">
        <div class="area-hd">
          <strong>{areaName(pa.route)}</strong>
          <button type="button" class="link" onclick={() => onshow(pa.route)}>Show it</button>
          <button type="button" class="link danger" onclick={() => { draft.pageAccents.splice(i, 1); commit(); }}>Remove</button>
        </div>
        <p class="m">Dark pages</p>
        <Swatches label="{areaName(pa.route)} dark colour" colours={NIGHT} value={pa.night ?? accent('night')} onpick={(h) => { draft.pageAccents[i].night = h; commit(); }} />
        <p class="m">Light pages</p>
        <Swatches label="{areaName(pa.route)} light colour" colours={DAY} value={pa.day ?? accent('day')} onpick={(h) => { draft.pageAccents[i].day = h; commit(); }} />
      </div>
      {/if}
    {/each}
    {#if only !== null}
      {#if offers.length}
        <div class="offers">
          {#each offers as a (a.route)}
            <button type="button" class="btn" onclick={() => addFor(a.route)}>Give {a.label} its own colour</button>
          {/each}
        </div>
      {:else if !here?.size}
        <p class="help">{pageName} is not in a part of the site that can have a colour of its own.</p>
      {/if}
    {:else}
    <div class="add">
      <select bind:value={newArea} aria-label="Part of the site">
        <option value="">Choose a part of the site…</option>
        {#each rooms.concat('Sections') as g (g)}
          <optgroup label={g}>
            {#each areas.filter((a) => a.group === g && !draft.pageAccents.some((p) => p.route === a.route)) as a (a.route)}
              <option value={a.route}>{a.label}</option>
            {/each}
          </optgroup>
        {/each}
      </select>
      <button type="button" class="btn" disabled={!newArea} onclick={addArea}>Add</button>
    </div>
    {/if}
  </section>

<style>
  .intro {
    margin: 0;
    padding: 14px 16px;
    font-size: var(--fs-label);
    line-height: 1.5;
    color: var(--text-muted);
    border-bottom: 1px solid var(--line-hair);
  }
  .colour {
    padding: 16px;
    border-bottom: 1px solid var(--line-hair);
  }
  h3 {
    margin: 0 0 4px;
    font-size: var(--fs-body);
  }
  .help {
    margin: 0 0 12px;
    font-size: var(--fs-label);
    color: var(--text-muted);
    line-height: 1.45;
  }
  .m {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
    margin: 10px 0 6px;
  }
  .link {
    font: inherit;
    font-size: var(--fs-label);
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .area-hd {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px 14px;
  }
  .area-hd strong {
    margin-right: auto;
  }
  select {
    font: inherit;
    font-size: var(--fs-label);
    padding: 8px 10px;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: var(--bg);
    color: inherit;
    min-width: 0;
  }
  .btn {
    font: inherit;
    font-size: var(--fs-label);
    padding: 8px 14px;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  .offers {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
  }
  .btn:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .read svg {
    width: 16px;
    height: 16px;
    flex: none;
  }
  svg path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
  }
  .sample {
    display: grid;
    gap: 6px;
    margin-top: 14px;
    padding: 16px;
    border: 1px solid var(--line-strong);
  }
  .sample.day {
    background: var(--bg);
    color: var(--text-primary);
  }
  .sample.night {
    background: var(--chrome-bg);
    color: var(--chrome-ink);
  }
  .s-kicker {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--pick);
  }
  .s-title {
    font-family: var(--font-display);
    font-size: var(--fs-h3, 22px);
    text-transform: uppercase;
  }
  .s-text u {
    color: var(--pick);
    text-underline-offset: 3px;
  }
  .s-row {
    display: flex;
    gap: 10px;
    align-items: center;
  }
  .s-btn {
    padding: 6px 12px;
    background: var(--pick);
    color: var(--bg);
    font-size: var(--fs-label);
    font-weight: 600;
  }
  .sample.night .s-btn {
    color: var(--chrome-bg);
  }
  .s-tag {
    padding: 2px 10px;
    border: 1px solid var(--pick);
    border-radius: 100px;
    color: var(--pick);
    font-size: var(--fs-label-xs);
  }
  .read {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 10px 0 6px;
    font-size: var(--fs-label);
  }
  .read.good {
    color: var(--success);
  }
  .read.fair {
    color: var(--warn);
  }
  .read.poor {
    color: var(--error);
  }
  .area {
    padding: 12px 0;
    border-top: 1px solid var(--line-hair);
  }
  .add {
    display: flex;
    gap: 8px;
    margin-top: 12px;
  }
  .add select {
    flex: 1;
  }
  .link.danger {
    color: var(--error);
  }
</style>
