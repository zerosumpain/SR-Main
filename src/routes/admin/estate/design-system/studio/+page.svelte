<script lang="ts">
  // The design studio, for someone who has never seen the code: the site in
  // a live preview, with sliders, swatches and drawn layouts beside it. Every
  // change shows at once on the page in the preview (on a computer, tablet or
  // phone, light or dark); nothing reaches the site until "Publish". Hover a
  // control to see what it changes; switch on "Point at something" and click
  // part of the page to find its control.
  //
  // What it saves is applied by the root layout and <Layout> ($lib/design/studio).
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import StudioSlider from '$lib/components/admin/studio/StudioSlider.svelte';
  import LayoutThumb from '$lib/components/admin/studio/LayoutThumb.svelte';
  import Swatches from '$lib/components/admin/studio/Swatches.svelte';
  import type { LayoutName } from '$lib/layout/layouts';
  import {
    GROUNDS,
    contrast,
    kindReads,
    layoutTokensCss,
    normaliseStudio,
    ratioToTracks,
    studioCss,
    tracksToRatio,
    type GridToken,
    type StudioSettings,
  } from '$lib/design/studio';

  let { data } = $props();
  type Page = (typeof data.pages)[number];
  type Token = (typeof data.tokens)[number];

  // ——— the draft, undo and redo ———————————————————————————————————————————

  // svelte-ignore state_referenced_locally
  let saved = $state<StudioSettings>(structuredClone(data.settings));
  // svelte-ignore state_referenced_locally
  let draft = $state<StudioSettings>(structuredClone(data.settings));
  const key = (s: StudioSettings) => JSON.stringify(normaliseStudio(s));
  const dirty = $derived(key(draft) !== key(saved));
  // svelte-ignore state_referenced_locally
  let past = $state<string[]>([key(data.settings)]);
  let future = $state<string[]>([]);
  let message = $state('');

  /** Record the draft as one step (called when a change is finished). */
  function commit() {
    const k = key(draft);
    if (past.at(-1) === k) return;
    past = [...past.slice(-49), k];
    future = [];
  }
  function undo() {
    if (past.length < 2) return;
    future = [past.at(-1)!, ...future];
    past = past.slice(0, -1);
    draft = JSON.parse(past.at(-1)!);
  }
  function redo() {
    if (!future.length) return;
    past = [...past, future[0]];
    draft = JSON.parse(future[0]);
    future = future.slice(1);
  }

  // ——— the spacing controls, in plain words ——————————————————————————————

  interface Control {
    token: GridToken;
    label: string;
    help: string;
    kind: 'px' | 'pct';
    min: number;
    max: number;
    step: number;
    fallback: number;
    defaultLabel?: string;
    /** What to outline in the preview. */
    outline: string;
    /** A little drawing of the setting. */
    picture: 'gap' | 'cards' | 'cardgap' | 'rail' | 'aside' | 'balance' | 'heading' | 'panels';
  }
  const CONTROLS: Control[] = [
    { token: '--layout-gap', label: 'Space between parts of a page', help: 'The breathing room between a page’s columns and big blocks.', kind: 'px', min: 8, max: 96, step: 2, fallback: 36, defaultLabel: 'Grows with the screen', outline: ".sr-layout [data-region='main'], .sr-layout [data-region='nav'], .sr-layout [data-region='aside'], .sr-grid[data-kind='split'], .sr-grid[data-kind='pairs']", picture: 'gap' },
    { token: '--tile-gap', label: 'Space between cards', help: 'The gap between cards, figures and tiles laid out in a grid.', kind: 'px', min: 0, max: 48, step: 1, fallback: 14, outline: ".sr-grid[data-kind='tiles'], .sr-grid[data-kind='cols'], .sr-grid[data-kind='media'], .sr-grid[data-kind='deck']", picture: 'cardgap' },
    { token: '--layout-tile-min', label: 'Card size', help: 'Smaller cards fit more to a row; bigger cards fit fewer. Some pages choose their own.', kind: 'px', min: 120, max: 480, step: 10, fallback: 280, outline: ".sr-grid[data-kind='tiles'], .sr-grid[data-kind='media']", picture: 'cards' },
    { token: '--layout-rail', label: 'Left column width', help: 'The contents or list down the left of pages that have one.', kind: 'px', min: 160, max: 420, step: 4, fallback: 248, outline: ".sr-layout [data-region='nav'], .sr-grid[data-kind='split'][data-ratio='rail'] > :first-child", picture: 'rail' },
    { token: '--layout-aside', label: 'Right column width', help: 'The notes or details down the right of pages that have them.', kind: 'px', min: 200, max: 520, step: 4, fallback: 340, outline: ".sr-layout [data-region='aside'], .sr-grid[data-kind='split'][data-ratio='aside'] > :last-child", picture: 'aside' },
    { token: '--layout-split-lead', label: 'Two-column balance', help: 'How much of the width the first of two columns takes.', kind: 'pct', min: 50, max: 80, step: 1, fallback: 60, outline: ".sr-grid[data-kind='split']:not([data-ratio])", picture: 'balance' },
    { token: '--layout-split-side', label: 'Two columns, narrow first', help: 'The same, where the narrow column comes first.', kind: 'pct', min: 20, max: 50, step: 1, fallback: 40, outline: ".sr-grid[data-kind='split'][data-ratio='side']", picture: 'balance' },
    { token: '--layout-side-head', label: 'Headings beside text', help: 'On settings pages, how wide the column of headings is.', kind: 'pct', min: 15, max: 45, step: 1, fallback: 29, outline: ".sr-layout[data-sections='side'] [data-region='main'] > *", picture: 'heading' },
    { token: '--layout-panel-min', label: 'Dashboard panel size', help: 'How narrow a dashboard panel may get before panels stack.', kind: 'px', min: 320, max: 800, step: 10, fallback: 520, outline: ".sr-layout[data-layout='dashboard'] [data-region='main'] > *", picture: 'panels' },
  ];
  const tokenDef = (name: string) => data.tokens.find((t) => t.name === name) as Token;

  function valueOf(c: Control): number | null {
    const v = draft.tokens[c.token];
    if (!v) return null;
    if (c.kind === 'px') {
      const m = v.match(/^([\d.]+)px$/);
      return m ? Number(m[1]) : null;
    }
    const r = tracksToRatio(v);
    return r ? Math.round((r[0] / (r[0] + r[1])) * 100) : null;
  }
  function setValue(c: Control, v: number | null) {
    if (v === null) {
      delete draft.tokens[c.token];
      return;
    }
    if (c.kind === 'px') draft.tokens[c.token] = `${v}px`;
    else {
      const tracks = ratioToTracks(v / 10, (100 - v) / 10);
      if (tracks) draft.tokens[c.token] = tracks;
    }
  }
  const fmt = (c: Control) => (v: number) => (c.kind === 'px' ? `${v} px` : `${v} : ${100 - v}`);

  function layoutOf(p: Page): string {
    return draft.pageLayouts[p.route] ?? p.layout ?? (p.route.startsWith('/admin') ? 'column' : 'stream');
  }
  const layoutByName = $derived(Object.fromEntries(data.layouts.map((l) => [l.name, l])));
  function reach(c: Control): Page[] {
    const t = tokenDef(c.token);
    return data.pages.filter(
      (p) => (p.onLayout && layoutByName[layoutOf(p)]?.reads.includes(t.name)) || Object.keys(p.grids).some((k) => kindReads(t.kinds, k)),
    );
  }

  // ——— colour ——————————————————————————————————————————————————————————————

  const STOCK = { day: '#c4570a', night: '#e07b2a' } as const;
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
  const areaName = (route: string) => data.areas.find((a) => a.route === route)?.label ?? data.pages.find((p) => p.route === route)?.name ?? route;

  // ——— preview ——————————————————————————————————————————————————————————————

  const DEVICES = [
    { id: 'computer', label: 'Computer', w: 1440 },
    { id: 'laptop', label: 'Laptop', w: 1100 },
    { id: 'tablet', label: 'Tablet', w: 820 },
    { id: 'phone', label: 'Phone', w: 390 },
  ] as const;
  let device = $state<(typeof DEVICES)[number]['id']>('computer');
  const width = $derived(DEVICES.find((d) => d.id === device)!.w);
  let ground = $state<'page' | 'night' | 'day'>('page');
  let path = $state('/');
  let frame = $state<HTMLIFrameElement | null>(null);
  let boxW = $state(800);
  let boxH = $state(700);
  const scale = $derived(Math.min(1, boxW / width));
  const previewable = $derived(
    data.pages.filter((p) => !p.route.includes('[') && !/^\/(admin|login)(\/|$)/.test(p.route)).sort((a, b) => a.name.localeCompare(b.name)),
  );
  const groups = $derived(
    [...new Set(previewable.map((p) => p.group))].sort((a, b) => Number(a === 'Other') - Number(b === 'Other') || a.localeCompare(b)),
  );
  const current = $derived(data.pages.find((p) => p.route === path) ?? null);
  const src = $derived.by(() => {
    const o = draft.pageLayouts[path];
    return o && o !== saved.pageLayouts[path] ? `${path}?layout=${o}` : path;
  });

  let highlight = $state<string | null>(null);
  let pointing = $state(false);
  let flashToken = $state<string | null>(null);

  function doc(): Document | null {
    try {
      return frame?.contentDocument ?? null;
    } catch {
      return null;
    }
  }
  /** Draw the draft (and any outline) into the preview. */
  function paint() {
    const d = doc();
    if (!d?.head) return;
    const savedSheet = d.getElementById('sr-studio') as HTMLStyleElement | null;
    if (savedSheet?.sheet) savedSheet.sheet.disabled = true;
    let el = d.getElementById('sr-studio-draft');
    if (!el) {
      el = d.createElement('style');
      el.id = 'sr-studio-draft';
      d.head.appendChild(el);
    }
    const s = normaliseStudio(draft);
    const outline = highlight
      ? `${highlight} { outline: 3px dashed var(--accent) !important; outline-offset: 2px !important; }`
      : '';
    const pick = pointing ? `.sr-grid:hover, [data-region]:hover { outline: 3px solid var(--accent) !important; outline-offset: 2px !important; cursor: crosshair !important; }` : '';
    el.textContent = [studioCss(s, path), layoutTokensCss(s), outline, pick].join('\n');
    if (ground === 'night') d.documentElement.setAttribute('data-sr-theme', 'dark');
    else if (ground === 'day') d.documentElement.removeAttribute('data-sr-theme');
  }
  $effect(() => {
    key(draft);
    void highlight;
    void pointing;
    void ground;
    paint();
  });

  /** After the preview loads a page (a link may have been followed in it). */
  function loaded() {
    const d = doc();
    try {
      const p = frame?.contentWindow?.location.pathname;
      if (p && p !== path && data.pages.some((x) => x.route === p)) path = p;
    } catch {
      /* not same-origin: leave the path */
    }
    d?.addEventListener('click', onPreviewClick, true);
    paint();
  }

  /** "Point at something": a click in the preview finds the control for it. */
  function onPreviewClick(e: MouseEvent) {
    if (!pointing) return;
    e.preventDefault();
    e.stopPropagation();
    const t = e.target as Element | null;
    const grid = t?.closest?.('.sr-grid') as HTMLElement | null;
    const region = t?.closest?.('[data-region]') as HTMLElement | null;
    let token: GridToken | null = null;
    if (grid) {
      const k = grid.dataset.kind;
      const r = grid.dataset.ratio;
      if (k === 'tiles' || k === 'media') token = '--layout-tile-min';
      else if (k === 'split' && r === 'rail') token = '--layout-rail';
      else if (k === 'split' && r === 'aside') token = '--layout-aside';
      else if (k === 'split' && r === 'side') token = '--layout-split-side';
      else if (k === 'split' && !r) token = '--layout-split-lead';
      else token = '--tile-gap';
    } else if (region) {
      const r = region.dataset.region;
      token = r === 'nav' ? '--layout-rail' : r === 'aside' ? '--layout-aside' : '--layout-gap';
    }
    pointing = false;
    if (!token) return;
    tab = 'spacing';
    flashToken = token;
    setTimeout(() => document.getElementById(`ctl-${token}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    setTimeout(() => (flashToken = null), 1800);
  }

  // ——— layouts ——————————————————————————————————————————————————————————————

  function chooseLayout(route: string, name: string) {
    const p = data.pages.find((x) => x.route === route);
    const usual = p?.layout ?? (route.startsWith('/admin') ? 'column' : 'stream');
    if (name === usual) delete draft.pageLayouts[route];
    else draft.pageLayouts[route] = name as LayoutName;
    commit();
  }
  let findPage = $state('');
  const found = $derived(
    findPage.trim().length < 2
      ? []
      : data.pages.filter((p) => p.onLayout && (p.name.toLowerCase().includes(findPage.toLowerCase()) || p.route.includes(findPage.toLowerCase()))).slice(0, 12),
  );

  // ——— panels ———————————————————————————————————————————————————————————————

  let tab = $state<'spacing' | 'colour' | 'layout' | 'history'>('spacing');
  let showing = $state<{ title: string; pages: Page[] } | null>(null);
  const changes = $derived.by(() => {
    const s = normaliseStudio(draft);
    const n = Object.keys(s.tokens).length + Object.keys(s.pageLayouts).length + (s.accent.day ? 1 : 0) + (s.accent.night ? 1 : 0) + s.pageAccents.length;
    return n;
  });
  const when = (iso?: string) =>
    iso && !iso.startsWith('1970')
      ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      : 'the original design';
  function describe(s: StudioSettings): string {
    const parts: string[] = [];
    const t = Object.keys(s.tokens).length;
    if (t) parts.push(`${t} spacing setting${t > 1 ? 's' : ''}`);
    if (s.accent.day || s.accent.night) parts.push('highlight colours');
    if (s.pageAccents.length) parts.push(`colours for ${s.pageAccents.length} part${s.pageAccents.length > 1 ? 's' : ''} of the site`);
    const l = Object.keys(s.pageLayouts).length;
    if (l) parts.push(`${l} page layout${l > 1 ? 's' : ''}`);
    return parts.length ? parts.join(', ') : 'the original design';
  }
</script>

<svelte:head><title>Design studio — Admin</title></svelte:head>

<PageWrap>
  {#snippet tools()}
    <form
      method="POST"
      action="?/save"
      class="toolbar"
      use:enhance={() => {
        message = 'Publishing…';
        return async ({ result }) => {
          if (result.type === 'success' && result.data?.saved) {
            saved = structuredClone(result.data.saved as StudioSettings);
            draft = structuredClone(result.data.saved as StudioSettings);
            past = [key(draft)];
            future = [];
            message = 'Published. Every page now looks like the preview.';
            await invalidateAll();
          } else message = result.type === 'failure' ? String(result.data?.error ?? 'Not published.') : 'Not published.';
        };
      }}
    >
      <input type="hidden" name="settings" value={JSON.stringify(normaliseStudio(draft))} />
      <div class="t-title">
        <strong>Design studio</strong>
        <span class="status" class:dirty>{dirty ? 'Not published yet' : 'Everything is published'}</span>
        {#if message}<span class="msg" role="status">{message}</span>{/if}
      </div>
      <div class="t-actions">
        <button type="button" class="ghost" onclick={undo} disabled={past.length < 2} title="Undo">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 5 3 9l4 4M3.5 9H12a5 5 0 0 1 0 10h-2" /></svg>Undo
        </button>
        <button type="button" class="ghost" onclick={redo} disabled={!future.length} title="Redo">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m13 5 4 4-4 4M16.5 9H8a5 5 0 0 0 0 10h2" /></svg>Redo
        </button>
        <button type="button" class="ghost" disabled={!dirty} onclick={() => { draft = structuredClone(saved); commit(); }}>Throw away changes</button>
        <button type="submit" class="publish" disabled={!dirty}>Publish to the site</button>
      </div>
    </form>
  {/snippet}

  <div class="studio sr-grid" data-kind="split" data-ratio="rail">
    <!-- ————— the controls ————— -->
    <aside class="panel" aria-label="Design controls">
      <div class="tabs" role="tablist">
        {#each [['spacing', 'Spacing'], ['colour', 'Colour'], ['layout', 'Layout'], ['history', 'History']] as const as [id, label] (id)}
          <button type="button" role="tab" aria-selected={tab === id} class:on={tab === id} onclick={() => (tab = id)}>{label}</button>
        {/each}
      </div>

      {#if tab === 'spacing'}
        <p class="intro">Drag a slider and watch the page on the right. Hover a slider to see the parts it changes outlined.</p>
        {#each CONTROLS as c (c.token)}
          {@const pages = reach(c)}
          <div id="ctl-{c.token}">
            <StudioSlider
              label={c.label}
              help={c.help}
              value={valueOf(c)}
              fallback={c.fallback}
              min={c.min}
              max={c.max}
              step={c.step}
              format={fmt(c)}
              defaultLabel={c.defaultLabel}
              reach={pages.length}
              flash={flashToken === c.token}
              onchange={(v) => setValue(c, v)}
              oncommit={commit}
              onhighlight={(on) => (highlight = on ? c.outline : null)}
              onshow={() => (showing = { title: c.label, pages })}
            >
              {#snippet picture(v)}
                <svg viewBox="0 0 200 44" class="pic" preserveAspectRatio="none">
                  {#if c.picture === 'balance' || c.picture === 'heading'}
                    {@const w = (v / 100) * 196}
                    <rect x="2" y="4" width={w - 3} height="36" class="a" /><rect x={w + 3} y="4" width={196 - w - 1} height="36" class="b" />
                  {:else if c.picture === 'rail'}
                    {@const w = Math.min(120, v / 3.5)}
                    <rect x="2" y="4" width={w} height="36" class="a" /><rect x={w + 6} y="4" width={192 - w - 4} height="36" class="b" />
                  {:else if c.picture === 'aside'}
                    {@const w = Math.min(130, v / 3.5)}
                    <rect x="2" y="4" width={192 - w - 4} height="36" class="b" /><rect x={198 - w} y="4" width={w} height="36" class="a" />
                  {:else if c.picture === 'cards' || c.picture === 'panels'}
                    {@const n = Math.max(1, Math.min(8, Math.floor(1200 / (v + 14))))}
                    {#each Array(n) as _, i (i)}<rect x={2 + i * (196 / n)} y="6" width={196 / n - 4} height="32" class="a" />{/each}
                  {:else if c.picture === 'cardgap'}
                    {@const g = v / 2}
                    {#each Array(4) as _, i (i)}<rect x={2 + i * ((196 - 3 * g) / 4 + g)} y="6" width={(196 - 3 * g) / 4} height="32" class="a" />{/each}
                  {:else}
                    {@const g = v / 2.5}
                    <rect x="2" y="4" width={(196 - g) * 0.3} height="36" class="a" /><rect x={2 + (196 - g) * 0.3 + g} y="4" width={(196 - g) * 0.7} height="36" class="b" />
                  {/if}
                </svg>
              {/snippet}
            </StudioSlider>
          </div>
        {/each}
      {:else if tab === 'colour'}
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
            <div class="area">
              <div class="area-hd">
                <strong>{areaName(pa.route)}</strong>
                <button type="button" class="link" onclick={() => (path = pa.route)}>Show it</button>
                <button type="button" class="link danger" onclick={() => { draft.pageAccents.splice(i, 1); commit(); }}>Remove</button>
              </div>
              <p class="m">Dark pages</p>
              <Swatches label="{areaName(pa.route)} dark colour" colours={NIGHT} value={pa.night ?? accent('night')} onpick={(h) => { draft.pageAccents[i].night = h; commit(); }} />
              <p class="m">Light pages</p>
              <Swatches label="{areaName(pa.route)} light colour" colours={DAY} value={pa.day ?? accent('day')} onpick={(h) => { draft.pageAccents[i].day = h; commit(); }} />
            </div>
          {/each}
          <div class="add">
            <select bind:value={newArea} aria-label="Part of the site">
              <option value="">Choose a part of the site…</option>
              {#each data.rooms.concat('Sections') as g (g)}
                <optgroup label={g}>
                  {#each data.areas.filter((a) => a.group === g && !draft.pageAccents.some((p) => p.route === a.route)) as a (a.route)}
                    <option value={a.route}>{a.label}</option>
                  {/each}
                </optgroup>
              {/each}
            </select>
            <button type="button" class="btn" disabled={!newArea} onclick={addArea}>Add</button>
          </div>
        </section>
      {:else if tab === 'layout'}
        {#if current?.onLayout}
          {@const now = layoutOf(current)}
          <p class="intro">How <strong>{current.name}</strong> is laid out. Pick another and the preview changes; only this page is affected.</p>
          <div class="thumbs">
            {#each data.layouts as l (l.name)}
              <button type="button" class="thumb" class:on={now === l.name} aria-pressed={now === l.name} onclick={() => chooseLayout(current.route, l.name)} title={l.intent}>
                <LayoutThumb rows={l.rows} weights={l.weights} flow={l.flow} />
                <span class="t-name">{l.label}</span>
                {#if current.layout === l.name}<span class="m">the usual one</span>{/if}
              </button>
            {/each}
          </div>
          {#if draft.pageLayouts[current.route]}
            <button type="button" class="link" onclick={() => { delete draft.pageLayouts[current.route]; commit(); }}>Back to the usual layout</button>
          {/if}
        {:else}
          <p class="intro">Choose a page to preview (at the top of the preview) to change its layout.</p>
        {/if}

        <section class="colour">
          <h3>Another page</h3>
          <input class="search" placeholder="Find a page by name" bind:value={findPage} aria-label="Find a page" />
          <ul class="list">
            {#each found as p (p.route)}
              <li>
                <span>{p.name}</span>
                <select aria-label="Layout for {p.name}" value={layoutOf(p)} onchange={(e) => chooseLayout(p.route, e.currentTarget.value)}>
                  {#each data.layouts as l (l.name)}<option value={l.name}>{l.label}</option>{/each}
                </select>
              </li>
            {/each}
          </ul>
        </section>

        <section class="colour">
          <h3>Which pages use which layout</h3>
          {#each data.layouts as l (l.name)}
            {@const using = data.pages.filter((p) => p.onLayout && layoutOf(p) === l.name)}
            {#if using.length}
              <details>
                <summary><span class="sum-thumb"><LayoutThumb rows={l.rows} weights={l.weights} flow={l.flow} width={44} /></span> {l.label} <span class="m">{using.length} page{using.length > 1 ? 's' : ''}</span></summary>
                <ul class="list">
                  {#each using as p (p.route)}<li><button type="button" class="link" onclick={() => (path = p.route)} disabled={p.route.includes('[')}>{p.name}</button></li>{/each}
                </ul>
              </details>
            {/if}
          {/each}
        </section>
      {:else}
        <p class="intro">Every time you publish, the version before is kept here. Restore one, look at it in the preview, then publish to bring it back.</p>
        <ul class="history">
          <li class="live"><strong>On the site now</strong><span class="m">{when(saved.updatedAt)} · {describe(saved)}</span></li>
          {#each data.history as h, i (i)}
            <li>
              <span>{when(h.savedAt)}</span>
              <span class="m">{describe(h.settings)}</span>
              <button type="button" class="link" onclick={() => { draft = structuredClone(h.settings); commit(); }}>Restore</button>
            </li>
          {/each}
        </ul>
        <button type="button" class="btn" onclick={() => { draft = normaliseStudio({}); commit(); }}>Start again from the original design</button>
      {/if}
    </aside>

    <!-- ————— the preview ————— -->
    <section class="stage" aria-label="Preview">
      <div class="stage-bar">
        <select bind:value={path} aria-label="Page to preview" class="page-pick">
          {#each groups as g (g)}
            <optgroup label={g}>
              {#each previewable.filter((p) => p.group === g) as p (p.route)}<option value={p.route}>{p.name}</option>{/each}
            </optgroup>
          {/each}
        </select>
        <div class="seg" role="group" aria-label="Screen">
          {#each DEVICES as d (d.id)}
            <button type="button" class:on={device === d.id} aria-pressed={device === d.id} onclick={() => (device = d.id)} title={d.label}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {#if d.id === 'computer'}<rect x="2" y="4" width="20" height="13" /><path d="M8 21h8M12 17v4" />
                {:else if d.id === 'laptop'}<rect x="4" y="5" width="16" height="11" /><path d="M2 19h20" />
                {:else if d.id === 'tablet'}<rect x="5" y="2" width="14" height="20" /><path d="M11 18h2" />
                {:else}<rect x="7" y="2" width="10" height="20" /><path d="M11 18h2" />{/if}
              </svg>
              <span>{d.label}</span>
            </button>
          {/each}
        </div>
        <div class="seg" role="group" aria-label="Background">
          {#each [['page', 'As designed'], ['night', 'Dark'], ['day', 'Light']] as const as [g, label] (g)}
            <button type="button" class:on={ground === g} aria-pressed={ground === g} onclick={() => (ground = g)}>{label}</button>
          {/each}
        </div>
        <button type="button" class="point" class:on={pointing} aria-pressed={pointing} onclick={() => (pointing = !pointing)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 7-6 2-2 6Z" /></svg>
          {pointing ? 'Click part of the page…' : 'Point at something'}
        </button>
      </div>
      <div class="screen" bind:clientWidth={boxW} bind:clientHeight={boxH}>
        <iframe
          bind:this={frame}
          {src}
          title="Preview: {current?.name ?? path}"
          onload={loaded}
          style="width: {width}px; height: {Math.round(boxH / scale)}px; transform: scale({scale})"
        ></iframe>
      </div>
      <p class="m foot">Preview only, nothing is live until you publish. {changes ? `${changes} change${changes > 1 ? 's' : ''} from the original design.` : 'This is the original design.'}</p>
    </section>
  </div>

  {#if showing}
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Pages changed by {showing.title}">
      <div class="sheet-in">
        <div class="area-hd"><strong>{showing.title} changes these pages</strong><button type="button" class="link" onclick={() => (showing = null)}>Close</button></div>
        <ul class="list cols">
          {#each showing.pages as p (p.route)}
            <li><button type="button" class="link" disabled={p.route.includes('[') || p.route.startsWith('/admin')} onclick={() => { path = p.route; showing = null; }}>{p.name}</button></li>
          {/each}
        </ul>
      </div>
    </div>
  {/if}
</PageWrap>

<style>
  /* ——— toolbar ——— */
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 20px;
  }
  .t-title {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px 14px;
  }
  .t-title strong {
    font-family: var(--font-display);
    font-size: clamp(20px, 2vw, 26px);
    text-transform: uppercase;
  }
  .status {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .status.dirty {
    color: var(--accent);
  }
  .msg {
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .t-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .ghost,
  .publish,
  .btn,
  .seg button,
  .point,
  .tabs button {
    font: inherit;
    font-size: var(--fs-label);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 14px;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .publish {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--bg);
    font-weight: 600;
  }
  svg path,
  svg rect:not([class]) {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
  }
  .t-actions svg,
  .seg svg,
  .point svg,
  .read svg {
    width: 16px;
    height: 16px;
    flex: none;
  }

  /* ——— the two halves ——— */
  .studio {
    --split-aside: 400px;
    align-items: start;
  }
  .panel {
    min-width: 0;
    border: 1px solid var(--line-strong);
    background: var(--surface-card);
  }
  .tabs {
    display: flex;
    border-bottom: 1px solid var(--line-strong);
  }
  .tabs button {
    flex: 1;
    justify-content: center;
    border: 0;
    border-radius: 0;
    padding: 12px 6px;
    font-weight: 600;
  }
  .tabs button.on {
    background: var(--bg);
    box-shadow: inset 0 -3px 0 var(--accent);
  }
  .intro {
    margin: 0;
    padding: 14px 16px;
    font-size: var(--fs-label);
    line-height: 1.5;
    color: var(--text-muted);
    border-bottom: 1px solid var(--line-hair);
  }
  .pic {
    width: 100%;
    height: 40px;
    display: block;
  }
  .pic .a {
    fill: var(--accent-tint-35);
  }
  .pic .b {
    fill: var(--text-ghost);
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
    text-align: left;
  }
  .link.danger {
    color: var(--error);
  }
  .area {
    padding: 12px 0;
    border-top: 1px solid var(--line-hair);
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
  .add {
    display: flex;
    gap: 8px;
    margin-top: 12px;
  }
  select,
  .search {
    font: inherit;
    font-size: var(--fs-label);
    padding: 8px 10px;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: var(--bg);
    color: inherit;
    min-width: 0;
  }
  .add select {
    flex: 1;
  }
  .search {
    width: 100%;
  }
  .thumbs {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    padding: 14px 16px;
  }
  .thumb {
    flex: 0 0 calc(50% - 5px);
    align-content: start;
    display: grid;
    gap: 6px;
    justify-items: start;
    padding: 8px;
    border: 2px solid var(--line-hair);
    border-radius: 2px;
    background: transparent;
    color: inherit;
    cursor: pointer;
    font: inherit;
    text-align: left;
  }
  .thumb:hover {
    border-color: var(--line-strong);
  }
  .thumb.on {
    border-color: var(--accent);
    background: var(--accent-tint-08);
  }
  .t-name {
    font-size: var(--fs-label);
    font-weight: 600;
  }
  .thumb .m {
    margin: 0;
  }
  .list {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
  }
  .list li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 5px 0;
    font-size: var(--fs-label);
  }
  .list.cols {
    columns: 2 220px;
  }
  details {
    padding: 6px 0;
    border-top: 1px solid var(--line-hair);
  }
  summary {
    display: flex;
    align-items: center;
    gap: 10px;
    cursor: pointer;
    font-size: var(--fs-label);
    font-weight: 600;
  }
  summary .m {
    margin: 0 0 0 auto;
  }
  .sum-thumb {
    flex: none;
    width: 44px;
  }
  .history {
    list-style: none;
    margin: 0;
    padding: 0 16px;
  }
  .history li {
    display: grid;
    gap: 2px;
    padding: 10px 0;
    border-bottom: 1px solid var(--line-hair);
    font-size: var(--fs-label);
  }
  .history .m {
    margin: 0;
  }
  .history ~ .btn {
    margin: 14px 16px 16px;
  }

  /* ——— the preview ——— */
  .stage {
    position: sticky;
    top: var(--layout-sticky-top);
    min-width: 0;
  }
  .stage-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
  }
  .page-pick {
    flex: 1 1 200px;
    font-weight: 600;
  }
  .seg {
    display: inline-flex;
  }
  .seg button {
    border-radius: 0;
    margin-left: -1px;
    padding: 7px 10px;
  }
  .seg button.on,
  .point.on {
    background: var(--text-primary);
    color: var(--bg);
    border-color: var(--text-primary);
  }
  .screen {
    display: flex;
    /* A phone or tablet sits in the middle; a wider page (scaled down) starts at the left. */
    justify-content: safe center;
    height: calc(100dvh - var(--layout-sticky-top) - 120px);
    min-height: 480px;
    overflow: hidden;
    border: 1px solid var(--line-strong);
    background: var(--surface-card);
  }
  iframe {
    display: block;
    flex: none;
    border: 0;
    border-inline: 1px solid var(--line-strong);
    transform-origin: 0 0;
    background: var(--bg);
  }
  .foot {
    margin-top: 6px;
  }
  .sheet {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    background: var(--scrim, color-mix(in srgb, var(--text-primary) 45%, transparent));
  }
  .sheet-in {
    width: min(640px, 92vw);
    max-height: 80vh;
    overflow: auto;
    padding: 20px;
    background: var(--surface-elevated, var(--bg));
    border: 1px solid var(--line-strong);
  }
  @media (max-width: 760px) {
    .stage {
      position: static;
    }
    .seg span {
      display: none;
    }
  }
</style>
