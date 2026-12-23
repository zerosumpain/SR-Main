<script lang="ts">
  // The right side of the studio, for the part of the page that was clicked:
  // the settings that move it, to change here, and the values the page typed
  // for itself, which the studio cannot move, each with a note to hand to a
  // coding session.
  import { explainElement, fixNote, indexRules, nameOf, pathTo, type Explained, type RuleIndex } from '$lib/design/inspect';
  import { movesElement } from '$lib/design/score';
  import type { Setting } from '$lib/design/settings';
  import SettingControl from './SettingControl.svelte';
  import { useStudio } from './studio.svelte';

  const studio = useStudio();
  const el = $derived(studio.picked!);

  /** The page's rules, read once per page, width and set of sheets. */
  const read = new WeakMap<Document, { key: string; index: RuleIndex }>();
  function rulesOf(d: Document): RuleIndex {
    const key = `${d.styleSheets.length}|${d.defaultView?.innerWidth}`;
    const had = read.get(d);
    if (had?.key === key) return had.index;
    const index = indexRules(d);
    read.set(d, { key, index });
    return index;
  }

  const rows = $derived.by<Explained[]>(() => {
    // Read again each time the draft is drawn: the values are what is on screen now.
    void studio.painted;
    void studio.width;
    if (!el.isConnected || !el.ownerDocument.defaultView) return [];
    try {
      // Only what really moves it: a size that names a setting may still sit on a typed one.
      return explainElement(rulesOf(el.ownerDocument), el).map((r) => ({ ...r, settings: r.settings.filter((s) => s.id === 'ground' || movesElement(el, s, [r.prop])) }));
    } catch {
      return [];
    }
  });
  /** Each setting once, with everything on this element it moves. */
  const movers = $derived.by(() => {
    const by = new Map<string, { setting: Setting; rows: Explained[] }>();
    for (const r of rows)
      for (const s of r.settings) {
        const m = by.get(s.id) ?? { setting: s, rows: [] };
        m.rows.push(r);
        by.set(s.id, m);
      }
    return [...by.values()];
  });
  /** Nothing in the studio moves these. A browser's own default is no one's choice, so it is left out. */
  const typed = $derived(rows.filter((r) => !r.settings.length && r.written));
  const trail = $derived(pathTo(el));

  let copied = $state('');
  async function copy(r: Explained) {
    if (!(await studio.copy(fixNote(r, studio.path), ''))) return;
    copied = r.prop;
    setTimeout(() => (copied = ''), 2000);
  }
  const lower = (s: string) => s.toLowerCase();
</script>

<div class="insp">
  <header>
    <h2>{nameOf(el)}</h2>
    <button type="button" class="close" aria-label="Close" title="Close (Esc)" onclick={() => (studio.picked = null)}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13" /></svg>
    </button>
  </header>
  <nav aria-label="Where it is on the page">
    {#each trail as e, i (i)}
      {#if i}<span aria-hidden="true">/</span>{/if}
      <button type="button" aria-current={e === el ? 'true' : undefined} onclick={() => (studio.picked = e)}>{nameOf(e)}</button>
    {/each}
  </nav>

  {#if movers.length}
    <section>
      <h3>What moves it</h3>
      <p class="help">Changes go to <strong>{studio.site ? 'every page' : studio.targetName}</strong>, not to this {lower(nameOf(el))} alone.</p>
      {#each movers as m (m.setting.id)}
        <div class="mover">
          {#if m.setting.id === 'ground'}<p class="help">The colour this page opens in.</p>{:else}<SettingControl setting={m.setting} />{/if}
          <p class="now">
            {#if m.setting.kind === 'range'}{#each m.rows as r, i (r.prop)}{i ? ' · ' : ''}{r.label} {lower(r.now)}{/each}{/if}
            <button type="button" class="link" onclick={() => studio.goTo(m.setting)}>{m.setting.id === 'ground' ? 'Choose another' : `All of ${lower(m.setting.group)}`}</button>
          </p>
        </div>
      {/each}
    </section>
  {/if}

  {#if typed.length}
    <section>
      <h3>Set on the page itself</h3>
      <p class="help">The studio cannot move these: the page types its own value. Copy a note to hand to a coding session.</p>
      <ul>
        {#each typed as r (r.prop)}
          <li>
            <span class="what">{r.label}<b>{#if r.swatch}<i style="background: {r.swatch}"></i>{/if}{r.now}</b></span>
            <button type="button" class="link" onclick={() => copy(r)}>{copied === r.prop ? 'Copied' : 'Copy fix'}</button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if !movers.length && !typed.length}<p class="help none">This has no look of its own: it only holds other parts. Click something inside it.</p>{/if}
  <p class="keys">Arrow up goes to what holds it, arrow down to what is inside.</p>
</div>

<style>
  .insp {
    padding: 14px 16px 24px;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  h2 {
    margin: 0;
    font-family: var(--font-body);
    font-size: var(--fs-body-lg);
    font-weight: 700;
    letter-spacing: 0;
    text-transform: none;
  }
  h3 {
    margin: 0 0 4px;
    font-family: var(--font-body);
    font-size: var(--fs-body);
    font-weight: 600;
  }
  .close {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    margin-right: -8px;
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }
  .close:hover {
    color: var(--accent-text);
  }
  svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
  }
  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 6px;
    margin: 4px 0 0;
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  nav button {
    padding: 0;
    font: inherit;
    color: var(--accent-text);
    background: none;
    border: 0;
    cursor: pointer;
  }
  nav button:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  nav button[aria-current] {
    color: var(--text-secondary);
  }
  section {
    margin-top: 16px;
    padding-top: 14px;
    border-top: 1px solid var(--line-hair);
  }
  .help,
  .keys {
    margin: 0 0 8px;
    font-size: var(--fs-label);
    line-height: 1.45;
    color: var(--text-muted);
  }
  .none {
    margin-top: 16px;
  }
  .keys {
    margin-top: 18px;
  }
  .mover {
    padding: 10px 0;
    border-bottom: 1px solid var(--line-hair);
  }
  .mover:last-child {
    border-bottom: 0;
  }
  .now {
    margin: 4px 0 0;
    font-size: var(--fs-label);
    line-height: 1.5;
    color: var(--text-muted);
  }
  i {
    display: inline-block;
    width: 11px;
    height: 11px;
    margin-right: 5px;
    vertical-align: -1px;
    border: 1px solid var(--line-strong);
  }
  .now .link {
    display: block;
    margin-top: 2px;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    padding: 7px 0;
    font-size: var(--fs-label);
    border-bottom: 1px solid var(--line-hair);
  }
  .what {
    color: var(--text-secondary);
  }
  b {
    margin-left: 8px;
    font-weight: 600;
    color: var(--text-primary);
  }
  .link {
    flex: none;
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
</style>
