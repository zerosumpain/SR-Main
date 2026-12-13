<script lang="ts">
  // The design studio: change the grid system's tokens, each page's layout,
  // and the accent per theme (and per page), preview the change live on any
  // page at any width, see every page a change reaches, then apply it
  // sitewide. Saved settings are applied by the root layout and <Layout>
  // ($lib/design/studio); the previous ten versions can be restored.
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import { LAYOUT_NAMES, type LayoutName } from '$lib/layout/layouts';
  import {
    GROUNDS,
    contrast,
    isHex,
    isTokenValue,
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

  // svelte-ignore state_referenced_locally
  let draft = $state<StudioSettings>(structuredClone(data.settings));
  // svelte-ignore state_referenced_locally
  let saved = $state<StudioSettings>(structuredClone(data.settings));
  const dirty = $derived(JSON.stringify(normaliseStudio(draft)) !== JSON.stringify(normaliseStudio(saved)));
  let message = $state('');

  // ——— which pages a change reaches ————————————————————————————————————————

  const layoutsByName = $derived(Object.fromEntries(data.layouts.map((l) => [l.name, l])));
  function layoutOf(p: Page): LayoutName {
    return (draft.pageLayouts[p.route] ?? p.layout ?? (p.route.startsWith('/admin') ? 'column' : 'stream')) as LayoutName;
  }
  function reaches(t: Token): Page[] {
    return data.pages.filter(
      (p) =>
        (p.onLayout && layoutsByName[layoutOf(p)]?.reads.includes(t.name)) ||
        Object.keys(p.grids).some((k) => kindReads(t.kinds, k)),
    );
  }
  const kinds = $derived(
    Object.entries(
      data.pages.reduce<Record<string, number>>((acc, p) => {
        for (const k of Object.keys(p.grids)) acc[k] = (acc[k] ?? 0) + 1;
        return acc;
      }, {}),
    ).sort((a, b) => b[1] - a[1]),
  );
  const layoutCounts = $derived(
    data.pages.reduce<Record<string, number>>((acc, p) => {
      if (p.onLayout) acc[layoutOf(p)] = (acc[layoutOf(p)] ?? 0) + 1;
      return acc;
    }, {}),
  );

  // ——— the page list ———————————————————————————————————————————————————————

  let filterKind = $state<string | null>(null);
  let filterLayout = $state<string | null>(null);
  let filterText = $state('');
  let openToken = $state<string | null>(null);
  const shown = $derived(
    data.pages.filter(
      (p) =>
        (!filterKind || p.grids[filterKind]) &&
        (!filterLayout || (p.onLayout && layoutOf(p) === filterLayout)) &&
        (!filterText || p.route.includes(filterText)),
    ),
  );

  function setPageLayout(route: string, value: string) {
    const listed = data.pages.find((p) => p.route === route)?.layout ?? null;
    if (!value || value === listed) delete draft.pageLayouts[route];
    else draft.pageLayouts[route] = value as LayoutName;
  }

  // ——— tokens ——————————————————————————————————————————————————————————————

  function tokenValue(t: Token): string {
    return draft.tokens[t.name as GridToken] ?? '';
  }
  function setToken(t: Token, v: string) {
    const name = t.name as GridToken;
    if (!v.trim()) delete draft.tokens[name];
    else draft.tokens[name] = v.trim();
  }
  function ratioOf(t: Token): [number, number] {
    return tracksToRatio(draft.tokens[t.name as GridToken] ?? t.initial) ?? [1, 1];
  }
  function setRatio(t: Token, a: number, b: number) {
    const tracks = ratioToTracks(a, b);
    if (!tracks) return;
    if (tracks === t.initial) delete draft.tokens[t.name as GridToken];
    else draft.tokens[t.name as GridToken] = tracks;
  }
  function setLayoutToken(layout: LayoutName, name: GridToken, v: string) {
    const cur = { ...(draft.layoutTokens[layout] ?? {}) };
    if (!v.trim()) delete cur[name];
    else cur[name] = v.trim();
    if (Object.keys(cur).length) draft.layoutTokens[layout] = cur;
    else delete draft.layoutTokens[layout];
  }
  let openLayout = $state<string | null>(null);

  // ——— accents —————————————————————————————————————————————————————————————

  const STOCK = { day: '#c4570a', night: '#e07b2a' } as const;
  function setAccent(theme: 'day' | 'night', v: string) {
    if (!v || v === STOCK[theme]) delete draft.accent[theme];
    else if (isHex(v)) draft.accent[theme] = v.toLowerCase();
  }
  let newRoute = $state('');
  function addPageAccent() {
    const route = newRoute.trim();
    if (!route.startsWith('/') || draft.pageAccents.some((p) => p.route === route)) return;
    draft.pageAccents.push({ route, night: draft.accent.night ?? STOCK.night });
    newRoute = '';
  }
  const rating = (n: number) => (n >= 4.5 ? 'AA text' : n >= 3 ? 'AA large / UI' : 'too faint');

  // ——— preview ——————————————————————————————————————————————————————————————

  let path = $state('/');
  let width = $state(1440);
  let ground = $state<'page' | 'night' | 'day'>('page');
  let frame = $state<HTMLIFrameElement | null>(null);
  let boxWidth = $state(600);
  const WIDTHS = [1440, 1000, 760, 390];

  /** The route id a concrete path renders, from the report's routes. */
  function routeIdFor(p: string): string {
    const clean = p.split('?')[0].replace(/\/$/, '') || '/';
    let best: { route: string; params: number } | null = null;
    for (const { route } of data.pages) {
      const re = new RegExp(
        '^' +
          route
            .replace(/[.*+?^${}()|\\]/g, '\\$&')
            .replace(/\[\[?\.\.\.[^\]]+\]\]?/g, '.+')
            .replace(/\[\[?[^\]]+\]\]?/g, '[^/]+') +
          '$',
      );
      if (!re.test(clean)) continue;
      const params = (route.match(/\[/g) ?? []).length;
      if (!best || params < best.params) best = { route, params };
    }
    return best?.route ?? clean;
  }
  const previewRoute = $derived(routeIdFor(path));
  const previewSrc = $derived.by(() => {
    const override = draft.pageLayouts[previewRoute];
    const base = path.startsWith('/') ? path : `/${path}`;
    if (!override || override === saved.pageLayouts[previewRoute]) return base;
    return `${base}${base.includes('?') ? '&' : '?'}layout=${override}`;
  });
  const framed = $derived(!/^\/(admin|api|login)(\/|$)/.test(path));
  const scale = $derived(Math.min(1, boxWidth / width));

  /** Put the draft into the preview: the saved studio sheet off, the draft's on. */
  function inject() {
    let doc: Document | null = null;
    try {
      doc = frame?.contentDocument ?? null;
    } catch {
      doc = null;
    }
    if (!doc?.head) return;
    const savedSheet = doc.getElementById('sr-studio') as HTMLStyleElement | null;
    if (savedSheet?.sheet) savedSheet.sheet.disabled = true;
    let el = doc.getElementById('sr-studio-draft');
    if (!el) {
      el = doc.createElement('style');
      el.id = 'sr-studio-draft';
      doc.head.appendChild(el);
    }
    el.textContent = `${studioCss(normaliseStudio(draft), previewRoute)}\n${layoutTokensCss(normaliseStudio(draft))}`;
    const html = doc.documentElement;
    if (ground === 'night') html.setAttribute('data-sr-theme', 'dark');
    else if (ground === 'day') html.removeAttribute('data-sr-theme');
  }
  $effect(() => {
    // Re-inject whenever the draft or the ground changes.
    JSON.stringify(draft);
    void ground;
    inject();
  });

  /** Show a route in the preview (a route with parameters asks for a real path). */
  function previewPage(route: string) {
    path = route;
  }

  // ——— history ——————————————————————————————————————————————————————————————

  const when = (iso?: string) =>
    iso && !iso.startsWith('1970')
      ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      : 'stock';
  function restore(s: StudioSettings) {
    draft = structuredClone(s);
  }
  function summary(s: StudioSettings): string {
    const parts = [];
    const t = Object.keys(s.tokens).length;
    if (t) parts.push(`${t} token${t > 1 ? 's' : ''}`);
    const l = Object.keys(s.pageLayouts).length;
    if (l) parts.push(`${l} page layout${l > 1 ? 's' : ''}`);
    if (s.accent.day || s.accent.night) parts.push('accent');
    if (s.pageAccents.length) parts.push(`${s.pageAccents.length} page accent${s.pageAccents.length > 1 ? 's' : ''}`);
    return parts.join(' · ') || 'stock system';
  }
</script>

<svelte:head><title>Design studio — Admin</title></svelte:head>

<PageWrap>
  {#snippet head()}
    <PageHeader
      kicker="Architecture"
      title="Design studio"
      sub="Tune the grid system and the accent for the whole site, preview it on any page at any width, see every page a change reaches, then apply it."
    />
  {/snippet}

  {#snippet tools()}
    <form
      method="POST"
      action="?/save"
      class="bar"
      use:enhance={() => {
        message = 'Applying…';
        return async ({ result }) => {
          if (result.type === 'success' && result.data?.saved) {
            saved = structuredClone(result.data.saved as StudioSettings);
            draft = structuredClone(result.data.saved as StudioSettings);
            message = 'Applied sitewide.';
            await invalidateAll();
          } else if (result.type === 'failure') {
            message = String(result.data?.error ?? 'Not saved.');
          } else message = 'Not saved.';
        };
      }}
    >
      <input type="hidden" name="settings" value={JSON.stringify(normaliseStudio(draft))} />
      <span class="state" class:dirty>{dirty ? 'Unapplied changes' : `Live · ${summary(saved)}`}</span>
      {#if message}<span class="msg" role="status">{message}</span>{/if}
      <button type="button" class="row-link" disabled={!dirty} onclick={() => (draft = structuredClone(saved))}>Discard</button>
      <button type="button" class="row-link" onclick={() => (draft = normaliseStudio({}))}>Stock system</button>
      <button type="submit" class="nm-save-btn" disabled={!dirty}>Apply sitewide</button>
    </form>
  {/snippet}

  <div class="studio sr-grid" data-kind="split" data-ratio="even">
    <div class="controls">
      <!-- ——— grid tokens ——— -->
      <section class="nm-sec">
        <div class="nm-sec-hd">
          <span class="sr-label-tight">Grid tokens</span>
          <span class="nm-sec-meta">sitewide · empty keeps the system value</span>
        </div>
        <ul class="tokens">
          {#each data.tokens as t (t.name)}
            {@const reach = reaches(t)}
            {@const v = tokenValue(t)}
            <li>
              <div class="t-hd">
                <strong>{t.label}</strong>
                <code>{t.name}</code>
                <button type="button" class="reach" onclick={() => (openToken = openToken === t.name ? null : t.name)}>
                  reaches {reach.length} page{reach.length === 1 ? '' : 's'}
                </button>
              </div>
              <p class="help">{t.help}</p>
              {#if t.kind === 'ratio'}
                {@const [a, b] = ratioOf(t)}
                <div class="ratio">
                  <input class="nm-text-input" type="number" min="0.1" max="20" step="0.1" value={a} aria-label="{t.label}: first column"
                    onchange={(e) => setRatio(t, Number(e.currentTarget.value), b)} />
                  <span>:</span>
                  <input class="nm-text-input" type="number" min="0.1" max="20" step="0.1" value={b} aria-label="{t.label}: second column"
                    onchange={(e) => setRatio(t, a, Number(e.currentTarget.value))} />
                  <span class="initial">system {tracksToRatio(t.initial)?.join(' : ')}</span>
                  {#if v}<button type="button" class="row-link" onclick={() => setToken(t, '')}>Reset</button>{/if}
                </div>
              {:else}
                <div class="ratio">
                  <input
                    class="nm-text-input"
                    class:bad={v && !isTokenValue(t.name as GridToken, v)}
                    value={v}
                    placeholder={t.initial}
                    aria-label={t.label}
                    oninput={(e) => setToken(t, e.currentTarget.value)}
                  />
                  {#if v}<button type="button" class="row-link" onclick={() => setToken(t, '')}>Reset</button>{/if}
                </div>
                {#if v && !isTokenValue(t.name as GridToken, v)}<p class="warn">Not a length this studio accepts (px, rem, %, vw, clamp(), min(), max()).</p>{/if}
              {/if}
              {#if openToken === t.name}
                <ul class="chips">
                  {#each reach as p (p.route)}
                    <li><button type="button" onclick={() => previewPage(p.route)}>{p.route}</button></li>
                  {/each}
                </ul>
              {/if}
            </li>
          {/each}
        </ul>
      </section>

      <!-- ——— accents ——— -->
      <section class="nm-sec">
        <div class="nm-sec-hd">
          <span class="sr-label-tight">Accent</span>
          <span class="nm-sec-meta">night covers every dark ground: the night theme, jkai and reading night, ink bands</span>
        </div>
        <div class="accents sr-grid" data-kind="cols" style="--cols: 2; --cols-phone: 2">
          {#each ['day', 'night'] as const as theme (theme)}
            {@const hex = draft.accent[theme] ?? STOCK[theme]}
            {@const c = contrast(hex, GROUNDS[theme])}
            <div class="accent">
              <p class="k">{theme === 'day' ? 'Paper (day)' : 'Dark themes (night)'}</p>
              <div class="swatch-row">
                <input type="color" value={hex} aria-label="{theme} accent" oninput={(e) => setAccent(theme, e.currentTarget.value)} />
                <input class="nm-text-input hex" value={hex} aria-label="{theme} accent hex" onchange={(e) => setAccent(theme, e.currentTarget.value.trim())} />
              </div>
              <p class="m">{c}:1 on its ground · <span class:poor={c < 3}>{rating(c)}</span></p>
              {#if draft.accent[theme]}<button type="button" class="row-link" onclick={() => setAccent(theme, '')}>Back to stock</button>{/if}
            </div>
          {/each}
        </div>

        <p class="sub-hd">Per page or section <span class="m">the most specific route wins; a section covers every page under it</span></p>
        <ul class="page-accents">
          {#each draft.pageAccents as pa, i (pa.route)}
            <li>
              <code>{pa.route}</code>
              {#each ['day', 'night'] as const as theme (theme)}
                <label class="pick">
                  <span class="m">{theme}</span>
                  <input type="color" value={pa[theme] ?? draft.accent[theme] ?? STOCK[theme]} oninput={(e) => (draft.pageAccents[i][theme] = e.currentTarget.value.toLowerCase())} />
                  {#if pa[theme]}<button type="button" class="row-link" onclick={() => delete draft.pageAccents[i][theme]}>clear</button>{/if}
                </label>
              {/each}
              <button type="button" class="row-link" onclick={() => previewPage(pa.route)}>Preview</button>
              <button type="button" class="row-link danger" onclick={() => draft.pageAccents.splice(i, 1)}>Remove</button>
            </li>
          {:else}
            <li class="m">None yet: every page wears the sitewide accent.</li>
          {/each}
        </ul>
        <div class="ratio">
          <input class="nm-text-input" list="studio-routes" bind:value={newRoute} placeholder="/health or /blog/[slug]" aria-label="Route or section" />
          <button type="button" class="row-link" onclick={addPageAccent}>Add page accent</button>
        </div>
      </section>

      <!-- ——— layouts ——— -->
      <section class="nm-sec">
        <div class="nm-sec-hd">
          <span class="sr-label-tight">Layouts</span>
          <span class="nm-sec-meta">tokens inside one layout only, over its own</span>
        </div>
        <ul class="layouts">
          {#each data.layouts as l (l.name)}
            <li>
              <button type="button" class="l-hd" onclick={() => (openLayout = openLayout === l.name ? null : l.name)} aria-expanded={openLayout === l.name}>
                <strong>{l.name}</strong>
                <span class="m">{layoutCounts[l.name] ?? 0} pages</span>
                {#if draft.layoutTokens[l.name]}<span class="pill">tuned</span>{/if}
                <span class="intent">{l.intent}</span>
              </button>
              {#if openLayout === l.name}
                <p class="m">columns: <code>{l.columns.join(' · ')}</code> · stacks below {l.stackBelow}px</p>
                {#each data.tokens.filter((t) => l.reads.includes(t.name) || ['--layout-tile-min', '--tile-gap'].includes(t.name)) as t (t.name)}
                  {@const own = (l.tokens as Record<string, string>)[t.name]}
                  {@const v = draft.layoutTokens[l.name]?.[t.name as GridToken] ?? ''}
                  <label class="lt">
                    <span>{t.label}</span>
                    <input class="nm-text-input" class:bad={v && !isTokenValue(t.name as GridToken, v)} value={v} placeholder={own ?? 'sitewide'}
                      oninput={(e) => setLayoutToken(l.name, t.name as GridToken, e.currentTarget.value)} />
                  </label>
                {/each}
                <button type="button" class="row-link" onclick={() => { filterLayout = l.name; filterKind = null; }}>Show its pages</button>
              {/if}
            </li>
          {/each}
        </ul>
      </section>

      <!-- ——— pages ——— -->
      <section class="nm-sec">
        <div class="nm-sec-hd">
          <span class="sr-label-tight">Pages</span>
          <span class="nm-sec-meta">{shown.length} of {data.pages.length} · grid use as of {when(data.reportAt)}</span>
        </div>
        <div class="filters">
          <input class="nm-text-input" placeholder="Filter routes" bind:value={filterText} aria-label="Filter routes" />
          <div class="chips">
            <button type="button" class:on={!filterKind && !filterLayout} onclick={() => { filterKind = null; filterLayout = null; }}>all</button>
            {#each kinds as [k, n] (k)}
              <button type="button" class:on={filterKind === k} onclick={() => { filterKind = filterKind === k ? null : k; filterLayout = null; }}>{k} {n}</button>
            {/each}
          </div>
          {#if filterLayout}<p class="m">layout: {filterLayout} <button type="button" class="row-link" onclick={() => (filterLayout = null)}>clear</button></p>{/if}
        </div>
        <table class="pages">
          <thead><tr><th>Route</th><th>Layout</th><th>Grids</th></tr></thead>
          <tbody>
            {#each shown as p (p.route)}
              <tr class:changed={draft.pageLayouts[p.route]}>
                <td><button type="button" class="route" onclick={() => previewPage(p.route)}>{p.route}</button></td>
                <td>
                  {#if p.onLayout}
                    <select aria-label="Layout for {p.route}" value={draft.pageLayouts[p.route] ?? p.layout ?? ''} onchange={(e) => setPageLayout(p.route, e.currentTarget.value)}>
                      {#if !p.layout}<option value="">frame default</option>{/if}
                      {#each LAYOUT_NAMES as n (n)}<option value={n}>{n}{n === p.layout ? ' (registry)' : ''}</option>{/each}
                    </select>
                  {:else}<span class="m">not on Layout</span>{/if}
                </td>
                <td class="g">{Object.entries(p.grids).map(([k, n]) => `${k}${n > 1 ? ` ×${n}` : ''}`).join(' · ') || '—'}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </section>

      <!-- ——— history ——— -->
      <section class="nm-sec">
        <div class="nm-sec-hd"><span class="sr-label-tight">History</span><span class="nm-sec-meta">restore puts a version in the draft; apply to make it live</span></div>
        <ul class="history">
          <li><strong>Live</strong> <span class="m">{when(saved.updatedAt)} · {summary(saved)}</span></li>
          {#each data.history as h (h.savedAt + summary(h.settings))}
            <li><span class="m">{when(h.savedAt)} · {summary(h.settings)}</span> <button type="button" class="row-link" onclick={() => restore(h.settings)}>Restore</button></li>
          {/each}
        </ul>
      </section>
    </div>

    <!-- ——— preview ——— -->
    <div class="preview">
      <div class="p-bar">
        <input class="nm-text-input" list="studio-routes" bind:value={path} aria-label="Preview path" />
        <div class="chips">
          {#each WIDTHS as w (w)}<button type="button" class:on={width === w} onclick={() => (width = w)}>{w}</button>{/each}
        </div>
        <div class="chips">
          {#each ['page', 'night', 'day'] as const as g (g)}<button type="button" class:on={ground === g} onclick={() => (ground = g)}>{g}</button>{/each}
        </div>
      </div>
      <p class="m">route {previewRoute}{draft.pageLayouts[previewRoute] ? ` · layout ${draft.pageLayouts[previewRoute]}` : ''} · draft shown, not yet live</p>
      <div class="frame-box" bind:clientWidth={boxWidth}>
        {#if !framed}
          <p class="m">Admin and sign-in pages refuse to be framed. Preview a site page, then check admin pages after applying.</p>
        {:else if previewRoute.includes('[') && path === previewRoute}
          <p class="m">This route takes a parameter: type a real path above (e.g. a post’s URL).</p>
        {:else}
          <iframe
            bind:this={frame}
            src={previewSrc}
            title="Preview of {path}"
            onload={inject}
            style="width: {width}px; height: {Math.round(760 / scale)}px; transform: scale({scale})"
          ></iframe>
        {/if}
      </div>
    </div>
  </div>

  <datalist id="studio-routes">
    {#each data.pages as p (p.route)}<option value={p.route}></option>{/each}
  </datalist>
</PageWrap>

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 16px;
  }
  .state {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-muted);
    margin-right: auto;
  }
  .state.dirty {
    color: var(--accent);
  }
  .msg {
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .studio {
    align-items: start;
  }
  .controls {
    min-width: 0;
  }
  .preview {
    position: sticky;
    top: var(--layout-sticky-top);
    min-width: 0;
  }
  .p-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
  }
  .p-bar .nm-text-input {
    flex: 1 1 200px;
  }
  .frame-box {
    margin-top: 8px;
    height: 760px;
    overflow: hidden;
    border: 1px solid var(--line-strong);
    background: var(--surface-card);
  }
  iframe {
    display: block;
    border: 0;
    transform-origin: 0 0;
    background: var(--bg);
  }
  .tokens,
  .page-accents,
  .layouts,
  .history {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .tokens > li,
  .layouts > li {
    padding: 12px 0;
    border-bottom: 1px solid var(--line-hair);
  }
  .t-hd,
  .ratio,
  .swatch-row,
  .page-accents li,
  .history li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }
  .ratio .nm-text-input[type='number'] {
    width: 6em;
  }
  .help,
  .warn {
    margin: 4px 0 8px;
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .warn,
  .poor {
    color: var(--error);
  }
  .bad {
    border-color: var(--error);
  }
  code {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
  }
  .initial,
  .k,
  .m {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.06em;
    color: var(--text-muted);
  }
  .k {
    margin: 0 0 6px;
    text-transform: uppercase;
  }
  .reach,
  .chips button,
  .route,
  .l-hd {
    font: inherit;
    background: none;
    border: 0;
    padding: 0;
    color: inherit;
    cursor: pointer;
    text-align: left;
  }
  .reach {
    margin-left: auto;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--accent);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
  }
  .chips button {
    padding: 3px 9px;
    border: 1px solid var(--line-strong);
    border-radius: 100px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
  }
  .chips button.on {
    background: var(--text-primary);
    color: var(--bg);
    border-color: var(--text-primary);
  }
  .accent {
    padding: 12px 0;
  }
  input[type='color'] {
    width: 44px;
    height: 32px;
    padding: 0;
    border: 1px solid var(--line-strong);
    border-radius: 0;
    background: none;
    cursor: pointer;
  }
  .hex {
    width: 8em;
  }
  .sub-hd {
    margin: 16px 0 8px;
    font-weight: 600;
  }
  .page-accents li {
    padding: 6px 0;
  }
  .pick {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .l-hd {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: baseline;
    width: 100%;
  }
  .intent {
    flex-basis: 100%;
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .pill {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    padding: 1px 8px;
    border-radius: 100px;
    background: var(--accent-tint-14);
    color: var(--accent);
  }
  .lt {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 6px 0;
  }
  .lt span {
    flex: 0 0 11em;
    font-size: var(--fs-label);
  }
  .filters {
    margin-bottom: 10px;
  }
  .pages {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--fs-label);
  }
  .pages th {
    text-align: left;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-muted);
    border-bottom: 1px solid var(--line-strong);
    padding: 6px 8px 6px 0;
  }
  .pages td {
    padding: 5px 8px 5px 0;
    border-bottom: 1px solid var(--line-hair);
    vertical-align: top;
  }
  .pages tr.changed td {
    background: var(--accent-tint-08);
  }
  .route {
    font-family: var(--font-mono);
    font-size: var(--fs-label);
    color: var(--accent);
    word-break: break-all;
  }
  .g {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
  }
  select {
    font: inherit;
    font-size: var(--fs-label);
    background: var(--surface-card);
    color: inherit;
    border: 1px solid var(--line-strong);
    border-radius: 0;
  }
  .history li {
    padding: 6px 0;
  }
  @media (max-width: 1100px) {
    .preview {
      position: static;
    }
  }
</style>
