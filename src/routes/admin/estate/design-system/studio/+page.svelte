<script lang="ts">
  // The design studio, for someone who has never seen the code: the site in
  // a live preview, with themes, colour schemes, type, sliders, swatches and
  // drawn layouts beside it. Every change goes to the part of the site chosen
  // at the top of the panel: every page, a section, or one page. Every
  // change shows at once on the page in the preview (on a computer, tablet or
  // phone, light or dark); nothing reaches the site until "Publish". Hover a
  // control to see what it changes; switch on "Point at something" and click
  // part of the page to find its control.
  //
  // What it saves is applied by the root layout and <Layout> ($lib/design/studio).
  import { onMount, untrack } from 'svelte';
  import { deserialize, enhance } from '$app/forms';
  import { FRAME_TICKET_PARAM } from '$lib/constants/frame-ticket-param';
  import { STUDIO_ROUTE, needsFrameTicket } from '$lib/design/studio-pages';
  import { beforeNavigate, invalidateAll } from '$app/navigation';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import StudioSlider from '$lib/components/admin/studio/StudioSlider.svelte';
  import LayoutThumb from '$lib/components/admin/studio/LayoutThumb.svelte';
  import ColourPanel from '$lib/components/admin/studio/ColourPanel.svelte';
  import PagePicker from '$lib/components/admin/studio/PagePicker.svelte';
  import ThemePanel from '$lib/components/admin/studio/ThemePanel.svelte';
  import TypePanel from '$lib/components/admin/studio/TypePanel.svelte';
  import { FONTS } from '$lib/design/themes';
  import type { LayoutName } from '$lib/layout/layouts';
  import {
    GRID_TOKENS,
    SCALES,
    TOKEN_GROUPS,
    defaultAt,
    describeLayer,
    emptyLayer,
    fontsHref,
    formatSlider,
    kindReads,
    layerIsEmpty,
    layoutScopeDecls,
    layoutTokensCss,
    mergeLayers,
    normaliseStudio,
    resolveLayer,
    routeCovers,
    scopeCovers,
    scopeSpecificity,
    scopesFor,
    sliderToken,
    sliderValue,
    studioCss,
    type GridToken,
    type GridTokenDef,
    type ScaleDef,
    type ScaleId,
    type Scope,
    type StudioSettings,
    type ThemeLayer,
  } from '$lib/design/studio';
  import { LAYOUT_LABELS, permanentExport, type PermanentEdit } from '$lib/design/studio-permanent';
  import { movedTokens, probeValues, routeFor, shownTokens } from '$lib/design/studio-filter';

  let { data } = $props();
  type Page = (typeof data.pages)[number];
  type Control = GridTokenDef;
  const CONTROLS = GRID_TOKENS as readonly Control[];

  // ——— the draft, undo and redo ———————————————————————————————————————————

  // svelte-ignore state_referenced_locally
  let saved = $state<StudioSettings>(structuredClone(data.settings));
  // svelte-ignore state_referenced_locally
  let draft = $state<StudioSettings>(structuredClone(data.settings));
  const key = (s: StudioSettings) => JSON.stringify(normaliseStudio(s));
  /** The settings without the moment they were published. */
  const content = (s: StudioSettings) => key({ ...s, updatedAt: undefined });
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

  // ——— an unpublished draft survives a reload ———————————————————————————————

  // Kept on this computer until it is published or thrown away. On load a
  // draft from before is offered back, unless it is what is published anyway.
  const DRAFT_KEY = 'sr-design-studio-draft';
  interface Kept {
    draft: StudioSettings;
    /** When the published settings it was made over were published. */
    base: string | null;
    at: string;
  }
  let kept = $state<Kept | null>(null);
  let mounted = $state(false);

  function forget() {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* storage refused: nothing kept */
    }
  }
  onMount(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      const k = raw ? (JSON.parse(raw) as Kept) : null;
      if (k?.draft && content(k.draft) !== content(saved)) kept = { draft: normaliseStudio(k.draft), base: k.base ?? null, at: String(k.at ?? '') };
      else if (raw) forget();
    } catch {
      forget();
    }
    mounted = true;
  });
  // Write the draft down as it changes, once any offer is settled (so the
  // offer is not overwritten by the published settings the page opens on).
  $effect(() => {
    const d = key(draft);
    const s = key(saved);
    if (!mounted || kept) return;
    untrack(() => {
      if (d === s) return forget();
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ draft: JSON.parse(d), base: saved.updatedAt ?? null, at: new Date().toISOString() }));
      } catch {
        /* storage full or refused: the leave warning still stands */
      }
    });
  });
  function restoreKept() {
    if (!kept) return;
    draft = { ...normaliseStudio(kept.draft), updatedAt: saved.updatedAt };
    kept = null;
    commit();
  }
  function dropKept() {
    kept = null;
    forget();
  }

  // Leaving with changes not published: a link in the site asks first, and
  // so does the browser on a reload or a closed tab.
  beforeNavigate(({ cancel, type }) => {
    if (!dirty || type === 'leave') return;
    if (!confirm('Your changes are not published. Leave the design studio anyway? They are kept on this computer and offered back when you return.')) cancel();
  });
  function onBeforeUnload(e: BeforeUnloadEvent) {
    if (!dirty) return;
    e.preventDefault();
    e.returnValue = '';
  }

  // ——— the spacing controls, in plain words ——————————————————————————————

  // Every page, or only the pages that wear the previewed page's layout
  // (offered while changes go to every page; a section or page has its own).
  let scope = $state<'site' | 'layout'>('site');

  /** The tokens the sliders are changing: the chosen part of the site's, or one layout's. */
  function scoped(): Partial<Record<GridToken, string>> | undefined {
    return layoutMode && scopeLayout ? draft.layoutTokens[scopeLayout] : layer.tokens;
  }
  function valueOf(c: Control): number | null {
    return sliderValue(c, scoped()?.[c.name as GridToken]);
  }
  /** Where the slider sits when this scope sets nothing. */
  function fallbackOf(c: Control): number {
    if (layoutMode && scopeLayout) {
      const own = layoutByName[scopeLayout]?.tokens?.[c.name];
      return sliderValue(c, own) ?? sliderValue(c, draft.tokens[c.name as GridToken]) ?? defaultAt(c);
    }
    // A section or page left alone shows what it wears from the rest of the site.
    if (target) return sliderValue(c, inherited.tokens[c.name as GridToken]) ?? defaultAt(c);
    return defaultAt(c);
  }
  function defaultLabelOf(c: Control): string | undefined {
    if (target && inherited.tokens[c.name as GridToken]) return 'Same as the rest of the site';
    if (!layoutMode || !scopeLayout) return c.defaultLabel;
    const own = layoutByName[scopeLayout]?.tokens?.[c.name];
    return own ? undefined : 'Same as every page';
  }
  function setValue(c: Control, v: number | null) {
    const name = c.name as GridToken;
    if (layoutMode && scopeLayout) {
      const L = scopeLayout;
      if (v === null) {
        if (draft.layoutTokens[L]) {
          delete draft.layoutTokens[L]![name];
          if (!Object.keys(draft.layoutTokens[L]!).length) delete draft.layoutTokens[L];
        }
        return;
      }
      const t = sliderToken(c, v);
      if (t) draft.layoutTokens[L] = { ...(draft.layoutTokens[L] ?? {}), [name]: t };
      return;
    }
    edit((l) => {
      if (v === null) {
        delete l.tokens[name];
        return;
      }
      const t = sliderToken(c, v);
      if (t) l.tokens[name] = t;
    }, false);
  }
  const fmt = (c: Control) => (v: number) => formatSlider(c, v);

  // Text size and room: one number each, as a percentage of the original.
  const SCALE_LIST = SCALES as readonly ScaleDef[];
  const GROUPS = ['Text', ...TOKEN_GROUPS] as const;
  const scaleOf = (d: ScaleDef) => {
    const k = layer.scales?.[d.id as ScaleId];
    return k === undefined ? null : Math.round(k * 100);
  };
  /** Where a scale sits when the chosen part of the site leaves it alone. */
  const scaleFallback = (d: ScaleDef) => Math.round((inherited.scales?.[d.id as ScaleId] ?? 1) * 100);
  function setScale(d: ScaleDef, v: number | null) {
    const id = d.id as ScaleId;
    edit((l) => {
      if (!l.scales) l.scales = {};
      if (v === null || (v === 100 && !target)) delete l.scales[id];
      else l.scales[id] = v / 100;
    }, false);
  }

  function layoutOf(p: Page): string {
    return draft.pageLayouts[p.route] ?? p.layout ?? (p.route.startsWith('/admin') ? 'column' : 'stream');
  }
  const layoutByName = $derived(Object.fromEntries(data.layouts.map((l) => [l.name, l])));
  function reach(c: Control): Page[] {
    const all = data.pages.filter(
      (p) => (p.onLayout && layoutByName[layoutOf(p)]?.reads.includes(c.name as GridToken)) || Object.keys(p.grids).some((k) => kindReads(c.kinds, k)),
    );
    if (target) return all.filter((p) => scopeCovers(target!, p.route));
    return layoutMode && scopeLayout ? all.filter((p) => p.onLayout && layoutOf(p) === scopeLayout) : all;
  }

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
  // The page the cog asked for (`?page=`), else the home page. The address the
  // preview loads; the settings go by its route (`current`).
  // svelte-ignore state_referenced_locally
  const asked = data.requested;
  let path = $state(asked && 'path' in asked ? asked.path : '/');
  // svelte-ignore state_referenced_locally
  let askedNote = $state(asked && 'error' in asked ? asked.error : '');
  /** What the preview loads for a route: itself, or the real item the picker has for it. */
  function previewPath(route: string): string | null {
    return data.picker.find((e) => e.route === route)?.path ?? null;
  }
  function showRoute(route: string) {
    const p = previewPath(route);
    if (p) path = p;
  }
  let frame = $state<HTMLIFrameElement | null>(null);
  let boxW = $state(800);
  let boxH = $state(700);
  const scale = $derived(Math.min(1, boxW / width));
  const routes = $derived(data.pages.map((p) => p.route));
  /** The page in the preview, by its report route (a followed link may be `/blog/[slug]`). */
  const current = $derived.by(() => {
    const r = routeFor(path, routes);
    return r ? (data.pages.find((p) => p.route === r) ?? null) : null;
  });
  const routeId = $derived(current?.route ?? path);
  // ——— admin pages in the preview ——————————————————————————————————————————
  // An admin page refuses to be framed unless the URL carries a frame ticket
  // and the request is the owner's (hooks.server.ts, $lib/server/frame-policy).
  // The load mints one; it lives ten minutes, so it is renewed every four.
  // svelte-ignore state_referenced_locally
  let frameTicket = $state<string | null>(data.frameTicket);
  /** Whether the last attempt to get a fresh ticket failed, so a refusal can say so. */
  let renewFailed = false;
  async function renewTicket(): Promise<string | null> {
    try {
      const res = await fetch('?/frameTicket', { method: 'POST', body: new FormData(), headers: { 'x-sveltekit-action': 'true' } });
      const result = deserialize(await res.text());
      if (result.type === 'success' && typeof result.data?.ticket === 'string') {
        frameTicket = result.data.ticket;
        renewFailed = false;
      } else renewFailed = true;
    } catch {
      renewFailed = true;
    }
    return frameTicket;
  }
  onMount(() => {
    const t = setInterval(() => void renewTicket(), 4 * 60 * 1000);
    return () => clearInterval(t);
  });
  /** The address the preview loads for `p`: the draft layout, and for an admin page the ticket. */
  function frameSrc(p: string, ticket: string | null): string {
    const q = new URLSearchParams();
    const r = routeFor(p, routes) ?? p;
    const o = draft.pageLayouts[r];
    if (o && o !== saved.pageLayouts[r]) q.set('layout', o);
    if (needsFrameTicket(p) && ticket) q.set(FRAME_TICKET_PARAM, ticket);
    const qs = q.toString();
    return qs ? `${p}?${qs}` : p;
  }
  // Reading the ticket untracked: a renewed ticket is for the next page, it
  // does not reload this one.
  const src = $derived(frameSrc(path, untrack(() => frameTicket)));

  // A page that refused to open: the browser shows its own error page, which
  // the studio cannot read (contentDocument is null). Say so in plain words.
  let refused = $state<{ text: string; open: string | null } | null>(null);
  /** The last link clicked in the preview, so a refused full load of an admin page can be retried with a ticket. */
  let clicked: { path: string; at: number } | null = null;
  let retried = '';
  function onPreviewLink(e: MouseEvent) {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a) return;
    try {
      const u = new URL(a.href);
      if (u.origin === location.origin) clicked = { path: u.pathname, at: Date.now() };
    } catch {
      /* not a URL */
    }
  }
  async function onRefused() {
    // Which page it was: a link just followed in the preview, else the one asked for.
    const recent = clicked && Date.now() - clicked.at < 10_000 ? clicked.path : null;
    clicked = null;
    const target = recent ?? path;
    const name = data.pages.find((p) => p.route === (routeFor(target, routes) ?? target))?.name ?? target;
    if (target === STUDIO_ROUTE) {
      refused = { text: 'The studio does not open inside its own preview.', open: null };
      return;
    }
    if (needsFrameTicket(target) && retried !== target) {
      // Once: a fresh ticket, then load it as the page in the preview.
      retried = target;
      const t = await renewTicket();
      if (t && frame) {
        if (target !== path) path = target;
        frame.src = frameSrc(target, t);
        return;
      }
    }
    // Say which cause it was, where the studio can tell.
    const why = !needsFrameTicket(target)
      ? 'It refused to open inside another page.'
      : !frameTicket
        ? 'The studio was not given a pass for admin pages (no frame ticket was issued), so it could not ask. That happens when the studio is not sure you are the owner: sign in again and reload.'
        : renewFailed
          ? 'Asking the server for a fresh pass failed, so the page was asked for with an old one.'
          : `The server turned the pass down. Its log has a line starting "[frame] refused ${target}" that says why.`;
    refused = { text: `${name} would not open in the preview. ${why}`, open: target };
  }

  // The preview frame is created after hydration, never by the server. Its
  // load event is how the studio learns a page arrived (or was refused), and a
  // server-rendered frame can finish loading before hydration: Svelte then
  // replays the event through an inline onload attribute, which the
  // production CSP blocks, so that first load was lost and a refused admin
  // page showed nothing at all. (`mounted` is set once the draft check above
  // has run, after hydration.)
  /** The layout of the page in the preview, if it is on one. */
  const scopeLayout = $derived(current?.onLayout ? (layoutOf(current) as LayoutName) : null);
  // ——— where a change goes: every page, a section, or one page ————————————————

  type Target = Pick<Scope, 'route' | 'exact'>;
  /** 'site', 'route', 'page', or `section:<route>` for a part of the site the page is in. */
  type Kind = string;
  let kind = $state<Kind>('site');
  /** A scope chosen from the list, kept while the preview stays inside it. */
  let pinned = $state<Target | null>(null);
  /** The parts of the site the previewed page is in, widest first (Home, then People). */
  const areasHere = $derived(data.sections.filter((a) => routeCovers(a.route, path)).sort((a, b) => a.route.length - b.route.length));
  const options = $derived.by(() => {
    const o: { kind: Kind; label: string; target: Target | null; sub: string }[] = [
      { kind: 'site', label: 'Every page', target: null, sub: 'The whole site.' },
    ];
    for (const a of areasHere)
      o.push({ kind: `section:${a.route}`, label: a.label, target: { route: a.route, exact: false }, sub: `Every page in ${a.label} (${a.route} and under).` });
    if (routeId !== path)
      o.push({ kind: 'route', label: `Every ${current?.name ?? 'page like this'}`, target: { route: routeId, exact: true }, sub: `Every page of this kind (${routeId}).` });
    o.push({ kind: 'page', label: 'This page', target: { route: path, exact: true }, sub: `Only this page: ${pathName}${pathName === path ? "" : ` (${path})`}.` });
    return o;
  });
  const target = $derived.by<Target | null>(() => {
    if (pinned && scopeCovers(pinned, routeId, path)) return pinned;
    const hit = options.find((o) => o.kind === kind);
    if (hit) return hit.target;
    // The preview moved out of what was chosen: never widen to every page by
    // surprise; take the same kind of choice here, else this page.
    if (kind === 'site') return null;
    return (kind.startsWith('section:') ? options.find((o) => o.kind.startsWith('section:')) : undefined)?.target ?? options.at(-1)!.target;
  });
  const same = (a: Target, b: Target) => a.route === b.route && a.exact === b.exact;
  /** What the chosen layer sets (read-only view; `edit` changes it). */
  const layer = $derived<ThemeLayer>(target ? (draft.scopes.find((sc) => same(sc, target)) ?? emptyLayer()) : draft);
  /** What the page would wear without the chosen layer. */
  const inherited = $derived.by<ThemeLayer>(() => {
    if (!target) return emptyLayer();
    const s = normaliseStudio(draft);
    const rank = scopeSpecificity(target);
    return scopesFor(s, routeId, path)
      .filter((sc) => !same(sc, target) && scopeSpecificity(sc) < rank)
      .reduce<ThemeLayer>((acc, sc) => mergeLayers(acc, sc), s);
  });
  /** Change the chosen layer, creating it if this is its first change. */
  function edit(fn: (l: ThemeLayer) => void, record = true) {
    if (!target) fn(draft);
    else {
      let i = draft.scopes.findIndex((sc) => same(sc, target));
      if (i < 0) {
        draft.scopes.push({ ...emptyLayer(), ...target });
        i = draft.scopes.length - 1;
      }
      fn(draft.scopes[i]);
      if (record && layerIsEmpty(draft.scopes[i])) draft.scopes.splice(i, 1);
    }
    if (record) commit();
  }
  function scopeName(sc: Target): string {
    if (!sc.exact) return SECTION_NAMES[sc.route] ?? data.pages.find((p) => p.route === sc.route)?.name ?? sc.route;
    const named = data.pages.find((p) => p.route === sc.route)?.name;
    if (sc.route.includes('[')) return `Every ${named ?? sc.route}`;
    return named ?? sc.route;
  }
  // svelte-ignore state_referenced_locally
  const SECTION_NAMES: Record<string, string> = Object.fromEntries(data.sections.map((x) => [x.route, x.label]));
  function editScope(sc: Scope) {
    const to = previewPath(sc.route) ?? (sc.route.includes('[') ? null : sc.route);
    if (to && (routeFor(path, routes) ?? path) !== sc.route) path = to;
    pinned = { route: sc.route, exact: sc.exact };
    if (!scopeCovers(pinned, routeFor(path, routes) ?? path, path)) pinned = null;
  }
  function removeScope(sc: Scope) {
    draft.scopes = draft.scopes.filter((x) => !same(x, sc));
    pinned = null;
    commit();
  }
  /** Every face, so the Theme and Type tabs can show each sample in its own font. */
  const ALL_FONTS = `https://fonts.googleapis.com/css2?${[...new Set(FONTS.map((f) => f.google).filter(Boolean))].map((g) => `family=${g}`).join('&')}&display=swap`;
  /** The page in the preview, by name, with its path when it is one of many. */
  const pathName = $derived(current ? (current.route === path ? current.name : `${current.name} (${path})`) : path);

  const layoutMode = $derived(scope === 'layout' && scopeLayout !== null && !target);

  let highlight = $state<Control | null>(null);
  let pointing = $state(false);
  let flashToken = $state<string | null>(null);

  function doc(): Document | null {
    try {
      return frame?.contentDocument ?? null;
    } catch {
      return null;
    }
  }

  // The preview's own theme, kept the first time Dark or Light overrides it,
  // so "As designed" can put it back. A page is dark by the site's night
  // theme, or by the reading or jkai night themes (all on <html>). A new
  // page in the frame is a new document, so it starts with nothing kept.
  const THEME_ATTRS = ['data-sr-theme', 'data-reading-theme', 'data-jkai-theme'] as const;
  const ownTheme = new WeakMap<Document, Record<string, string | null>>();
  function applyGround(d: Document) {
    const html = d.documentElement;
    if (ground === 'page') {
      const own = ownTheme.get(d);
      if (!own) return;
      for (const [a, v] of Object.entries(own)) {
        if (v === null) html.removeAttribute(a);
        else html.setAttribute(a, v);
      }
      ownTheme.delete(d);
      return;
    }
    if (!ownTheme.has(d)) ownTheme.set(d, Object.fromEntries(THEME_ATTRS.map((a) => [a, html.getAttribute(a)])));
    if (ground === 'night') html.setAttribute('data-sr-theme', 'dark');
    else for (const a of THEME_ATTRS) html.removeAttribute(a);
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
    const ring = 'outline: 3px dashed var(--accent) !important; outline-offset: 2px !important;';
    const outline = `[data-studio-hl] { ${ring} }`;
    // A probe: nudge the token by half a pixel and find what computes to it.
    let probe = '';
    if (highlight?.probe) {
      const v = `${(valueOf(highlight) ?? fallbackOf(highlight)) + 0.5}px`;
      probe =
        layoutMode && scopeLayout
          ? `.sr-layout[data-layout='${scopeLayout}'] { ${layoutScopeDecls(scopeLayout, { [highlight.name]: v }).map((x) => `${x} !important`).join('; ')}; }`
          : `:root:root { ${highlight.name}: ${v} !important; }`;
    }
    const pick = pointing ? `.sr-grid:hover, .grid:hover, [data-region]:hover { outline: 3px solid var(--accent) !important; outline-offset: 2px !important; cursor: crosshair !important; }` : '';
    el.textContent = [studioCss(s, routeId, path), layoutTokensCss(s), probe, outline, pick].join('\n');
    // The draft's faces, loaded into the preview (the saved ones came with the page).
    const href = fontsHref(resolveLayer(s, routeId, path));
    let link = d.getElementById('sr-studio-draft-fonts') as HTMLLinkElement | null;
    if (href) {
      if (!link) {
        link = d.createElement('link');
        link.id = 'sr-studio-draft-fonts';
        link.rel = 'stylesheet';
        d.head.appendChild(link);
      }
      if (link.getAttribute('href') !== href) link.href = href;
    } else link?.remove();
    mark(d);
    applyGround(d);
  }
  /** Tag the grids a probe found, so the outline rule can draw them. */
  function mark(d: Document) {
    for (const e of d.querySelectorAll('[data-studio-hl]')) e.removeAttribute('data-studio-hl');
    const c = highlight;
    if (!c) return;
    if (c.outline) {
      try {
        for (const e of d.querySelectorAll(c.outline)) e.setAttribute('data-studio-hl', '');
      } catch {
        /* a selector the page cannot parse: no outline */
      }
      reveal(d);
      return;
    }
    const target = `${(valueOf(c) ?? fallbackOf(c)) + 0.5}px`;
    const win = d.defaultView;
    if (!win) return;
    for (const e of d.querySelectorAll<HTMLElement>('body *')) {
      const cs = win.getComputedStyle(e);
      if (cs.display !== 'grid') continue;
      if (c.probe === 'track') {
        if (cs.gridTemplateColumns.split(' ').includes(target)) e.setAttribute('data-studio-hl', '');
        continue;
      }
      const own = cs.getPropertyValue('--layout-tile-min').trim();
      const tiles = e.matches(".sr-grid[data-kind='tiles'], .grid") || own !== win.getComputedStyle(e.parentElement ?? e).getPropertyValue('--layout-tile-min').trim();
      if ((own === target && tiles) || (c.name === '--layout-picture-min' && e.matches(".sr-grid[data-kind='media']"))) e.setAttribute('data-studio-hl', '');
    }
    reveal(d);
  }
  /** If nothing outlined is on screen, bring the first one into view. */
  function reveal(d: Document) {
    const found = [...d.querySelectorAll<HTMLElement>('[data-studio-hl]')];
    const h = d.defaultView?.innerHeight ?? 0;
    const seen = found.some((e) => {
      const r = e.getBoundingClientRect();
      return r.bottom > 0 && r.top < h;
    });
    if (found.length && !seen) found[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  $effect(() => {
    key(draft);
    void highlight;
    void pointing;
    void ground;
    paint();
  });

  // A link followed inside the preview is usually a client-side navigation:
  // no load event, so watch where it is.
  let seenAt = '';
  onMount(() => {
    const t = setInterval(() => {
      let here = '';
      try {
        here = frame?.contentWindow?.location.pathname ?? '';
      } catch {
        return;
      }
      if (!here || here === seenAt || frame?.contentDocument?.readyState !== 'complete') return;
      const first = seenAt === '';
      seenAt = here;
      if (!first) loaded();
    }, 400);
    return () => clearInterval(t);
  });

  /** After the preview loads a page (a link may have been followed in it). */
  function loaded() {
    const d = doc();
    if (!d) {
      void onRefused();
      return;
    }
    refused = null;
    retried = '';
    d.addEventListener('click', onPreviewLink, true);
    try {
      const p = frame?.contentWindow?.location.pathname;
      if (p) seenAt = p;
      if (p && p !== path && p !== '/admin/estate/design-system/studio') path = p;
    } catch {
      /* not same-origin: leave the path */
    }
    d?.addEventListener('click', onPreviewClick, true);
    paint();
    loads++;
  }

  // ——— only what changes this page ————————————————————————————————————————————

  // On by default: the full list is one click away, and remembered.
  const ONLY_KEY = 'sr-design-studio-only-page';
  let onlyPage = $state(true);
  onMount(() => {
    try {
      onlyPage = localStorage.getItem(ONLY_KEY) !== 'all';
    } catch {
      /* private mode: stay on */
    }
  });
  function setOnly(on: boolean) {
    onlyPage = on;
    try {
      localStorage.setItem(ONLY_KEY, on ? 'page' : 'all');
    } catch {
      /* not kept */
    }
  }
  /** Filtering needs a page the report knows. */
  const filtering = $derived(onlyPage && current !== null);

  // What moved in the preview: each spacing token pushed to its slider's ends,
  // once per page, layout, width and scope (not on every paint). Until it has
  // run, the report decides.
  let loads = $state(0);
  let checking = $state(false);
  let live = $state<{ key: string; moved: Set<string> } | null>(null);
  /** Controls pointed at in the preview, shown whatever the check said. */
  let revealed = $state<string[]>([]);
  const liveKey = $derived(`${path}|${current ? layoutOf(current) : ''}|${width}|${layoutMode ? scopeLayout : ''}|${loads}`);
  $effect(() => {
    const k = liveKey;
    untrack(() => (revealed = []));
    checking = true;
    // Let the page finish drawing what it fetches after load.
    const t = setTimeout(() => untrack(() => void checkLive(k)), 900);
    return () => clearTimeout(t);
  });
  // Where things are, not what they compute to: a gap between one child, or
  // a grid inside a closed <details>, changes a value and moves nothing.
  const box = (e: Element) => {
    const r = e.getBoundingClientRect();
    return `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}`;
  };
  function fingerprint(els: HTMLElement[]): string[] {
    return els.map((e) => [box(e), ...[...e.children].map(box)].join(' '));
  }
  /**
   * Push each token to its slider's ends, as the studio would apply it, and
   * note what moved. One token at a time, put back before the browser can
   * paint, then a pause so the studio stays responsive on a long page.
   */
  const STILL = '*, *::before, *::after { transition: none !important; animation: none !important; }\n';
  async function checkLive(k: string, tries = 0): Promise<void> {
    const d = doc();
    const win = d?.defaultView;
    if (!d?.body || !d.head || !win) {
      checking = false;
      return;
    }
    const started = performance.now();
    const size = d.body.getElementsByTagName('*').length;
    // Every grid on screen, and the flex rows a gap token could space.
    const els = [...d.body.querySelectorAll<HTMLElement>('*')].filter((e) => {
      const cs = win.getComputedStyle(e);
      if (!/grid|flex/.test(cs.display) || !e.getClientRects().length) return false;
      return cs.display.includes('grid') || cs.columnGap !== 'normal' || cs.rowGap !== 'normal';
    });
    const sheet = d.createElement('style');
    const probes: Record<string, { base: string[]; runs: string[][] }> = {};
    for (const c of CONTROLS) {
      if (liveKey !== k || doc() !== d) return; // the page changed: its own check will run
      const sx = win.scrollX;
      const sy = win.scrollY;
      // A transition would leave a box where it started when measured at once.
      d.head.appendChild(sheet);
      sheet.textContent = STILL;
      const base = fingerprint(els);
      const runs = probeValues(c).map((v) => {
        const t = sliderToken(c, v) ?? `${v}px`;
        sheet.textContent =
          STILL +
          (layoutMode && scopeLayout
            ? `.sr-layout[data-layout='${scopeLayout}'] { ${layoutScopeDecls(scopeLayout, { [c.name]: t }).map((x) => `${x} !important`).join('; ')}; }`
            : `:root:root { ${c.name}: ${t} !important; }`);
        return fingerprint(els);
      });
      probes[c.name] = { base, runs };
      // Back, still without transitions, and only then let them run again.
      sheet.textContent = STILL;
      fingerprint(els.slice(0, 1));
      sheet.remove();
      win.scrollTo(sx, sy);
      await new Promise((r) => setTimeout(r, 0));
    }
    // Still drawing what it fetched: look again at what it came to.
    if (d.body.getElementsByTagName('*').length !== size && tries < 2) return checkLive(k, tries + 1);
    live = { key: k, moved: movedTokens(probes) };
    checking = false;
    if (import.meta.env.DEV) console.debug(`[studio] checked ${els.length} boxes against ${CONTROLS.length} settings in ${Math.round(performance.now() - started)} ms`);
  }
  const shown = $derived(
    current
      ? shownTokens(CONTROLS, current, layoutByName[layoutOf(current)]?.reads, live?.key === liveKey ? live.moved : null, revealed)
      : new Set(CONTROLS.map((c) => c.name)),
  );
  const visibleControls = $derived(filtering ? CONTROLS.filter((c) => shown.has(c.name)) : CONTROLS);
  const hiddenControls = $derived(CONTROLS.length - visibleControls.length);
  const pageName = $derived(current?.name ?? path);

  /** "Point at something": a click in the preview finds the control for it. */
  function onPreviewClick(e: MouseEvent) {
    if (!pointing) return;
    e.preventDefault();
    e.stopPropagation();
    const t = e.target as Element | null;
    const win = doc()?.defaultView;
    const root = win?.getComputedStyle(doc()!.documentElement);
    const px = (tk: string) => root?.getPropertyValue(tk).trim();
    let token: GridToken | null = null;
    // The nearest grid: a section type by what it computes to, else its kind.
    let g = t?.closest?.('*') as HTMLElement | null;
    while (g && win && win.getComputedStyle(g).display !== 'grid') g = g.parentElement;
    if (g && win) {
      const cs = win.getComputedStyle(g);
      const tracks = cs.gridTemplateColumns.split(' ');
      const tile = cs.getPropertyValue('--layout-tile-min').trim();
      const k = g.dataset.kind;
      const r = g.dataset.ratio;
      const typed = (['--layout-label', '--layout-trio-start', '--layout-trio-end'] as GridToken[]).find((tk) => tracks.includes(px(tk) ?? '-'));
      if (typed) token = typed;
      else if (k === 'media') token = '--layout-picture-min';
      else if (k === 'split' && r === 'rail') token = '--layout-rail';
      else if (k === 'split' && r === 'aside') token = '--layout-aside';
      else if (k === 'split' && r === 'side') token = '--layout-split-side';
      else if (k === 'split' && !r) token = '--layout-split-lead';
      else if (tracks.length > 1 || k === 'tiles') {
        token = (['--layout-figure-min', '--layout-chip-min', '--layout-picture-min', '--layout-card-min'] as GridToken[]).find((tk) => px(tk) === tile) ?? '--tile-gap';
      }
    }
    if (!token) {
      const region = t?.closest?.('[data-region]') as HTMLElement | null;
      const rr = region?.dataset.region;
      token = rr === 'nav' ? '--layout-rail' : rr === 'aside' ? '--layout-aside' : rr ? '--layout-gap' : null;
    }
    pointing = false;
    if (!token) return;
    tab = 'spacing';
    if (filtering && !shown.has(token)) revealed = [...revealed, token];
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

  let tab = $state<'theme' | 'colour' | 'type' | 'spacing' | 'layout' | 'history'>('theme');
  let showing = $state<{ title: string; pages: Page[] } | null>(null);
  const changes = $derived.by(() => {
    const s = normaliseStudio(draft);
    const inLayouts = Object.values(s.layoutTokens).reduce((a, t) => a + Object.keys(t ?? {}).length, 0);
    return describeLayer(s).length + s.scopes.length + inLayouts + Object.keys(s.pageLayouts).length + (s.mode === 'day' ? 1 : 0);
  });
  const when = (iso?: string) =>
    iso && !iso.startsWith('1970')
      ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      : 'the original design';
  function describe(s: StudioSettings): string {
    const parts = describeLayer(s);
    if (s.scopes.length) parts.push(`own designs for ${s.scopes.length} part${s.scopes.length > 1 ? 's' : ''} of the site`);
    const lt = Object.keys(s.layoutTokens).length;
    if (lt) parts.push(`spacing for ${lt} layout${lt > 1 ? 's' : ''}`);
    const l = Object.keys(s.pageLayouts).length;
    if (l) parts.push(`${l} page layout${l > 1 ? 's' : ''}`);
    if (s.mode === 'day') parts.push('light on first visit');
    return parts.length ? parts.join(', ') : 'the original design';
  }

  // ——— make permanent ————————————————————————————————————————————————————————

  // What is published, as edits to the code ($lib/design/studio). The script
  // scripts/studio-make-permanent.mjs applies the file this downloads.
  const permanent = $derived(permanentExport(saved));
  const permanentJson = $derived(JSON.stringify(permanent, null, 2));
  /** One line per change, leaving out the shades an accent brings with it. */
  const permanentLines = $derived(
    permanent.edits
      .filter((e) => !e.follows)
      .map((e) => ({ say: sayEdit(e), code: e.repo === 'SR-Main' ? 'This site’s code' : 'The shared design tokens' })),
  );
  function sayEdit(e: PermanentEdit): string {
    if (e.kind === 'page-layout') {
      const name = data.pages.find((p) => p.route === e.route)?.name ?? e.route;
      return `${name}: ${e.from ? LAYOUT_LABELS[e.from] : 'its usual layout'} becomes ${LAYOUT_LABELS[e.to]}`;
    }
    return e.say;
  }
  async function copyPermanent() {
    try {
      await navigator.clipboard.writeText(permanentJson);
      message = 'Copied.';
    } catch {
      message = 'Could not copy: use Download instead.';
    }
  }
  function downloadPermanent() {
    const blob = new Blob([permanentJson + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `design-studio-${(saved.updatedAt ?? new Date().toISOString()).slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
</script>

<svelte:window onbeforeunload={onBeforeUnload} />

<svelte:head>
  <title>Design studio — Admin</title>
  <link rel="stylesheet" href={ALL_FONTS} />
</svelte:head>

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
            forget();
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
        <button type="button" class="ghost" disabled={!dirty} onclick={() => { draft = $state.snapshot(saved); commit(); }}>Throw away changes</button>
        <button type="submit" class="publish" disabled={!dirty}>Publish to the site</button>
      </div>
    </form>
  {/snippet}

  <div class="studio sr-grid" data-kind="split" data-ratio="rail">
    <!-- ————— the controls ————— -->
    <aside class="panel" aria-label="Design controls">
      <div class="where">
        <p class="where-hd">Changes apply to</p>
        <div class="where-opts" role="radiogroup" aria-label="Where changes apply">
          {#each options as o (o.kind)}
            {@const on = o.target === null ? !target : !!target && same(target, o.target)}
            <button type="button" role="radio" aria-checked={on} class:on onclick={() => { pinned = null; kind = o.kind; }}>{o.label}</button>
          {/each}
          {#if pinned && target && !options.some((o) => o.target && same(o.target, target))}
            <button type="button" role="radio" aria-checked="true" class="on">{scopeName(target)}</button>
          {/if}
        </div>
        <p class="where-sub">
          {#if !target}
            Every page on the site{draft.scopes.length ? ', except where a section or page has its own design' : ''}.
          {:else}
            {options.find((o) => o.target && same(o.target, target))?.sub ?? `Only ${scopeName(target)}.`}
            {#if !layerIsEmpty(layer)}It has its own {describeLayer(layer).join(', ')}.{:else}Nothing set here yet: it looks like the rest of the site.{/if}
          {/if}
        </p>
        {#if draft.scopes.length}
          <details class="own">
            <summary>{draft.scopes.length} part{draft.scopes.length > 1 ? 's' : ''} of the site with {draft.scopes.length > 1 ? 'their' : 'its'} own design</summary>
            <ul class="list">
              {#each draft.scopes as sc (sc.route + sc.exact)}
                <li>
                  <span><strong>{scopeName(sc)}</strong> <span class="m">{sc.exact ? 'page' : 'section'} · {describeLayer(sc).join(', ') || 'nothing yet'}</span></span>
                  <span class="own-act">
                    <button type="button" class="link" onclick={() => editScope(sc)}>Edit</button>
                    <button type="button" class="link danger" onclick={() => removeScope(sc)}>Remove</button>
                  </span>
                </li>
              {/each}
            </ul>
          </details>
        {/if}
      </div>

      <div class="tabs" role="tablist">
        {#each [['theme', 'Theme'], ['colour', 'Colour'], ['type', 'Type'], ['spacing', 'Sizes'], ['layout', 'Layout'], ['history', 'History']] as const as [id, label] (id)}
          <button type="button" role="tab" aria-selected={tab === id} class:on={tab === id} onclick={() => (tab = id)}>{label}</button>
        {/each}
      </div>

      {#if tab === 'spacing' || tab === 'layout'}
        <div class="scope only">
          <div class="seg" role="group" aria-label="Which settings to show">
            <button type="button" class:on={onlyPage} aria-pressed={onlyPage} onclick={() => setOnly(true)}>What changes this page</button>
            <button type="button" class:on={!onlyPage} aria-pressed={!onlyPage} onclick={() => setOnly(false)}>Everything</button>
          </div>
          <p class="help" aria-live="polite">
            {#if onlyPage && !current}
              This page is not in the design report, so everything shows.
            {:else if !onlyPage}
              Showing every setting, including ones that do nothing on {pageName}.
            {:else if tab === 'spacing'}
              {#if checking && live?.key !== liveKey}Checking what changes {pageName}…{:else if hiddenControls}{hiddenControls} setting{hiddenControls === 1 ? '' : 's'} that do nothing on {pageName} {hiddenControls === 1 ? 'is' : 'are'} hidden.{:else}Every setting here changes {pageName}.{/if}
            {:else}
              Other pages' layouts are hidden.
            {/if}
          </p>
        </div>
      {/if}

      {#if kept}
        <div class="kept" role="status">
          <p>
            You have changes from {when(kept.at)} that were never published.
            {#if kept.base !== (saved.updatedAt ?? null)}The site has been published since you made them.{/if}
          </p>
          <div class="kept-actions">
            <button type="button" class="link" onclick={restoreKept}>Bring them back</button>
            <button type="button" class="link" onclick={dropKept}>Throw them away</button>
          </div>
        </div>
      {/if}

      {#if tab === 'theme'}
        <ThemePanel {layer} {inherited} {edit} {commit} site={!target} mode={draft.mode} onmode={(m) => { if (m === 'night') delete draft.mode; else draft.mode = m; commit(); }} />
      {:else if tab === 'type'}
        <TypePanel {layer} {inherited} {edit} {commit} site={!target} />
      {:else if tab === 'spacing'}
        <p class="intro">Drag a slider and watch the page on the right. Hover a spacing slider to see the parts it changes outlined.</p>
        {#if scopeLayout && !target}
          <div class="scope">
            <div class="seg" role="group" aria-label="Which pages the sliders change">
              <button type="button" class:on={!layoutMode} aria-pressed={!layoutMode} onclick={() => (scope = 'site')}>Every page</button>
              <button type="button" class:on={layoutMode} aria-pressed={layoutMode} onclick={() => (scope = 'layout')}>Only {LAYOUT_LABELS[scopeLayout]} pages</button>
            </div>
            {#if layoutMode}
              <p class="help">These sliders now change only the pages laid out as <strong>{LAYOUT_LABELS[scopeLayout]}</strong>, like the one in the preview. Anything left alone follows every page.</p>
            {/if}
          </div>
        {/if}
        {#each GROUPS as g (g)}
          {@const here = visibleControls.filter((x) => x.group === g)}
          {#if here.length || (!layoutMode && SCALE_LIST.some((d) => d.group === g)) || (g === 'Text' && layoutMode)}
          <h3 class="group">{g}</h3>
          {#if g === 'Text' && layoutMode}<p class="intro">Text size and room around sections change every page, so they are not offered for one layout.</p>{/if}
          {#each layoutMode ? [] : SCALE_LIST.filter((d) => d.group === g) as d (d.id)}
            <div id="ctl-{d.id}">
              <StudioSlider
                label={d.label}
                help={d.help}
                value={scaleOf(d)}
                fallback={scaleFallback(d)}
                min={Math.round(d.min * 100)}
                max={Math.round(d.max * 100)}
                step={Math.round(d.step * 100)}
                format={(v) => `${v}%`}
                defaultLabel={target && inherited.scales?.[d.id as ScaleId] !== undefined ? 'Same as the rest of the site' : 'As designed'}
                reach={target ? `${scopeName(target)} only` : d.reach}
                onchange={(v) => setScale(d, v)}
                oncommit={commit}
                onhighlight={() => (highlight = null)}
                onshow={() => {}}
              />
            </div>
          {/each}
          {#if g === 'What sections hold'}<p class="intro">Each kind of section has its own size. Every grid of that kind on the site follows it.</p>{/if}
        {#each here as c (c.name)}
          {@const pages = reach(c)}
          <div id="ctl-{c.name}">
            <StudioSlider
              label={c.label}
              help={c.help}
              value={valueOf(c)}
              fallback={fallbackOf(c)}
              min={c.min}
              max={c.max}
              step={c.step}
              format={fmt(c)}
              defaultLabel={defaultLabelOf(c)}
              resetLabel={layoutMode ? 'Same as every page' : undefined}
              reach={pages.length}
              flash={flashToken === c.name}
              onchange={(v) => setValue(c, v)}
              oncommit={commit}
              onhighlight={(on) => (highlight = on ? c : null)}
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
          {/if}
        {/each}
        {#if filtering && !visibleControls.length}
          <p class="intro">None of the section and column settings change {pageName} as it looks now{layoutMode ? '' : '; text size and room above still do'}. <button type="button" class="link" onclick={() => setOnly(false)}>Show everything</button></p>
        {/if}
      {:else if tab === 'colour'}
        <ColourPanel {layer} {inherited} {edit} {commit} site={!target} />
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

        {#if filtering}
          <p class="intro">Choosing layouts for other pages, and which pages use which, are under <button type="button" class="link" onclick={() => setOnly(false)}>Everything</button>.</p>
        {:else}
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
                  {#each using as p (p.route)}<li><button type="button" class="link" onclick={() => showRoute(p.route)} disabled={!previewPath(p.route)}>{p.name}</button></li>{/each}
                </ul>
              </details>
            {/if}
          {/each}
        </section>
        {/if}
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

        <section class="colour permanent">
          <h3>Make it permanent</h3>
          <p class="help">
            What you publish here is laid over the site’s code, which still holds the original design. To make the published
            design the code’s own, so there is one design and not two:
          </p>
          {#if permanentLines.length || permanent.stays.length}
            <ol class="steps">
              <li>Download this file and hand it to a coding session. It runs <code>scripts/studio-make-permanent.mjs</code> on the file in a copy of the code and opens a pull request.</li>
              <li>Once that release is live, come back here, choose <strong>Start again from the original design</strong> and publish. The site looks the same; the values now come from the code.</li>
            </ol>
            {#if dirty}<p class="m">This is what is on the site now, not the changes you have not published.</p>{/if}
            <ul class="list perm">
              {#each permanentLines as l, i (i)}<li><span>{l.say}</span><span class="m">{l.code}</span></li>{/each}
              {#each permanent.stays as line, i (i)}<li><span>{line}</span></li>{/each}
            </ul>
            <div class="perm-actions">
              <button type="button" class="btn" onclick={downloadPermanent}>Download</button>
              <button type="button" class="btn" onclick={copyPermanent}>Copy</button>
            </div>
          {:else}
            <p class="m">Nothing to make permanent: the site is on the original design.</p>
          {/if}
        </section>
      {/if}
    </aside>

    <!-- ————— the preview ————— -->
    <section class="stage" aria-label="Preview">
      {#if askedNote}<p class="asked" role="status">{askedNote}</p>{/if}
      <div class="stage-bar">
        <PagePicker
          entries={data.picker}
          route={current?.route ?? null}
          {path}
          name={current?.name ?? path}
          notListed={data.notListed}
          onpick={(e) => {
            path = e.path;
            askedNote = '';
          }}
        />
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
        {#if mounted}
          <iframe
            bind:this={frame}
            {src}
            title="Preview: {current?.name ?? path}"
            onload={loaded}
            style="width: {width}px; height: {Math.round(boxH / scale)}px; transform: scale({scale})"
          ></iframe>
        {/if}
        {#if refused}
          <div class="refused" role="status">
            <p>{refused.text}</p>
            <p class="refused-do">
              {#if refused.open}<a class="link" href={refused.open} target="_blank" rel="noopener">Open it in its own tab</a>{/if}
              <button type="button" class="link" onclick={() => { refused = null; retried = ''; path = '/'; if (frame) frame.src = frameSrc('/', frameTicket); }}>Show the home page</button>
            </p>
          </div>
        {/if}
      </div>
      <p class="m foot">Preview only, nothing is live until you publish. Showing {pathName}. {changes ? `${changes} change${changes > 1 ? 's' : ''} from the original design.` : 'This is the original design.'}</p>
    </section>
  </div>

  {#if showing}
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Pages changed by {showing.title}">
      <div class="sheet-in">
        <div class="area-hd"><strong>{showing.title} changes these pages</strong><button type="button" class="link" onclick={() => (showing = null)}>Close</button></div>
        <ul class="list cols">
          {#each showing.pages as p (p.route)}
            <li><button type="button" class="link" disabled={!previewPath(p.route)} onclick={() => { showRoute(p.route); showing = null; }}>{p.name}</button></li>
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
  .point svg {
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
  .group {
    margin: 0;
    padding: 18px 16px 6px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--text-muted);
    border-top: 1px solid var(--line-strong);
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
    text-align: left;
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
  .help {
    margin: 4px 0 8px;
    font-size: var(--fs-label);
    line-height: 1.5;
    color: var(--text-muted);
  }
  .kept {
    padding: 14px 16px;
    border-bottom: 1px solid var(--line-strong);
    background: var(--accent-tint-08);
    font-size: var(--fs-label);
    line-height: 1.5;
  }
  .kept p {
    margin: 0 0 8px;
  }
  .kept-actions,
  .perm-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
  }
  .scope {
    padding: 14px 16px;
    border-bottom: 1px solid var(--line-hair);
  }
  .scope .help {
    margin: 10px 0 0;
  }
  .permanent {
    border-top: 1px solid var(--line-strong);
  }
  .steps {
    margin: 0 0 10px;
    padding-left: 20px;
    font-size: var(--fs-label);
    line-height: 1.5;
  }
  .steps li + li {
    margin-top: 6px;
  }
  code {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    overflow-wrap: anywhere;
  }
  .list.perm li {
    display: grid;
    gap: 2px;
    justify-content: stretch;
    border-bottom: 1px solid var(--line-hair);
    overflow-wrap: anywhere;
  }
  .list.perm .m {
    margin: 0;
  }
  .perm-actions {
    margin-top: 12px;
  }

  /* ——— where changes apply ——— */
  .where {
    padding: 12px 16px 14px;
    border-bottom: 1px solid var(--line-strong);
    background: var(--accent-tint-04);
  }
  .where-hd {
    margin: 0 0 8px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .where-opts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .where-opts button {
    font: inherit;
    font-size: var(--fs-label);
    padding: 6px 12px;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  .where-opts button.on {
    background: var(--text-primary);
    color: var(--bg);
    border-color: var(--text-primary);
  }
  .where-sub {
    margin: 8px 0 0;
    font-size: var(--fs-label);
    line-height: 1.45;
    color: var(--text-muted);
  }
  .own {
    margin-top: 10px;
    border-top: 1px solid var(--line-hair);
  }
  .own .list li {
    align-items: baseline;
  }
  .own .m {
    margin: 0;
  }
  .own-act {
    display: inline-flex;
    gap: 10px;
    flex: none;
  }
  .link.danger {
    color: var(--error);
  }
  .tabs {
    flex-wrap: wrap;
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
  .asked {
    margin: 0 0 8px;
    padding: 8px 12px;
    font-size: var(--fs-label);
    border: 1px solid var(--line-strong);
    border-left: 2px solid var(--accent);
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
    position: relative;
    display: flex;
    /* A phone or tablet sits in the middle; a wider page (scaled down) starts at the left. */
    justify-content: safe center;
    height: calc(100dvh - var(--layout-sticky-top) - 120px);
    min-height: 480px;
    overflow: hidden;
    border: 1px solid var(--line-strong);
    background: var(--surface-card);
  }
  .refused {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 8px;
    padding: 32px;
    background: var(--bg);
  }
  .refused p {
    margin: 0;
  }
  .refused-do {
    display: flex;
    gap: 16px;
    align-items: baseline;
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
