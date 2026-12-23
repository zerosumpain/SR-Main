<script lang="ts">
  // One page in the studio's preview, wearing one design: loads it, draws the
  // design into it, follows links in it, and turns a click into a pick. The
  // stage shows one of these, or a few side by side.
  //
  // It must only be created in the browser. Its load event is how the studio
  // learns a page arrived (or was refused), and a server-rendered frame can
  // finish loading before hydration: Svelte then replays the event through an
  // inline onload attribute, which the production CSP blocks.
  import { onMount, untrack } from 'svelte';
  import { FRAME_TICKET_PARAM } from '$lib/constants/frame-ticket-param';
  import { subject } from '$lib/design/inspect';
  import { STUDIO_ROUTE, type StudioSettings } from '$lib/design/model';
  import { routeFor } from '$lib/design/studio-filter';
  import { needsFrameTicket } from '$lib/design/studio-pages';
  import { defaultAt, sliderValue } from '$lib/design/controls';
  import { drawDesign, drawGround, drawOpeners, drawRing, isDark, markMissed, markSpacing, sayDrawn, tokenRule } from './frame-draw';
  import type { Tickets } from './tickets';
  import { useStudio } from './studio.svelte';

  interface Props {
    design: StudioSettings;
    width: number;
    height: number;
    scale: number;
    ground: 'page' | 'night' | 'day';
    tickets: Tickets;
    /** The frame the inspector, the outlines and the checks work on. */
    main?: boolean;
    label: string;
    onready?: (d: Document) => void;
    onscrolled?: (share: number) => void;
    /** The owner put the pointer or a key in this one. */
    onheld?: () => void;
    onkey: (e: KeyboardEvent) => void;
    /** A file dragged over the page, or dropped on it. */
    ondropfile: (e: DragEvent) => void;
    ondark?: (dark: boolean) => void;
  }
  let { design, width, height, scale, ground, tickets, main = false, label, onready, onscrolled, onheld, onkey, ondropfile, ondark }: Props = $props();
  const studio = useStudio();

  let frame = $state<HTMLIFrameElement | null>(null);
  let refused = $state<{ text: string; open: string | null } | null>(null);
  let loading = $state(true);
  let loads = $state(0);

  export function doc(): Document | null {
    try {
      const d = frame?.contentDocument ?? null;
      return d && d.location.href !== 'about:blank' ? d : null;
    } catch {
      return null;
    }
  }
  /** How far down the page is, 0 to 1. */
  export function scrolled(): number {
    const el = doc()?.documentElement;
    const room = el ? el.scrollHeight - el.clientHeight : 0;
    return room > 0 ? el!.scrollTop / room : 0;
  }
  export function scrollTo(share: number) {
    const d = doc();
    const room = d ? d.documentElement.scrollHeight - d.documentElement.clientHeight : 0;
    if (room > 0) d!.defaultView!.scrollTo({ top: share * room, behavior: 'instant' });
  }

  // ——— which address ————————————————————————————————————————————————————————

  /** The layout to ask for, where this design lays the page out differently from the one it comes with. */
  function layoutFor(path: string): string {
    const page = studio.pageByRoute.get(routeFor(path, studio.routes) ?? '');
    if (!page?.onLayout) return '';
    const want = design.pageLayouts[page.route];
    if (want === studio.worn.pageLayouts[page.route]) return '';
    return want ?? page.layout ?? '';
  }
  /** The other ways /projects can be drawn, for the owner to look at (LayoutPanel). */
  const viewFor = (path: string) => (path === '/projects' && main ? (studio.projectsView ?? '') : '');
  function address(path: string, ticket: string | null): string {
    const q = new URLSearchParams();
    if (viewFor(path)) q.set('view', viewFor(path));
    const layout = layoutFor(path);
    if (layout) q.set('layout', layout);
    if (needsFrameTicket(path) && ticket) q.set(FRAME_TICKET_PARAM, ticket);
    const qs = q.toString();
    return qs ? `${path}?${qs}` : path;
  }
  /** Where the frame is: the path and the layout it was asked for. */
  let at = '';
  const want = $derived(`${studio.path}|${layoutFor(studio.path)}|${viewFor(studio.path)}`);
  function go(path: string) {
    if (!frame) return;
    at = `${path}|${layoutFor(path)}|${viewFor(path)}`;
    loading = true;
    refused = null;
    frame.src = address(path, tickets.now);
  }
  $effect(() => {
    if (!frame || want === at) return;
    untrack(() => go(studio.path));
  });

  // ——— a page that would not open ———————————————————————————————————————————

  /** The last link followed in the preview, so a refused load of an admin page can be asked for again with a ticket. */
  let followed: { path: string; time: number } | null = null;
  let retried = '';
  async function onRefused() {
    // Which page it was: a link just followed in the preview, else the one asked for.
    const recent = followed && Date.now() - followed.time < 10_000 ? followed.path : null;
    followed = null;
    const path = recent ?? studio.path;
    if (needsFrameTicket(path) && path !== STUDIO_ROUTE && retried !== path) {
      // Once: a fresh ticket, then load it as the page in the preview.
      retried = path;
      if (await tickets.renew()) {
        if (path === studio.path) go(path);
        else studio.path = path;
        return;
      }
    }
    loading = false;
    refused = { text: whyRefused(path), open: path === STUDIO_ROUTE ? null : path };
  }
  function whyRefused(path: string): string {
    if (path === STUDIO_ROUTE) return 'The studio does not open inside its own preview.';
    const name = studio.pageByRoute.get(routeFor(path, studio.routes) ?? path)?.name ?? path;
    const why = !needsFrameTicket(path)
      ? 'It refused to open inside another page.'
      : !tickets.now
        ? 'The studio was not given a pass for admin pages (no frame ticket was issued), so it could not ask. That happens when the studio is not sure you are the owner: sign in again and reload.'
        : tickets.failed
          ? 'Asking the server for a fresh pass failed, so the page was asked for with an old one.'
          : `The server turned the pass down. Its log has a line starting "[frame] refused ${path}" that says why.`;
    return `${name} would not open in the preview. ${why}`;
  }

  // ——— arriving ———————————————————————————————————————————————————————————

  function loaded() {
    try {
      if (frame?.contentWindow?.location.href === 'about:blank') return;
    } catch {
      /* another origin, or refused: read below */
    }
    const d = doc();
    if (!d) return void onRefused();
    retried = '';
    listen(d);
    arrive(d);
  }
  /** The frame shows a page: a full load, or a link followed inside it. */
  function arrive(d: Document) {
    const path = d.location.pathname;
    // The sign-in page and the studio never belong in here, however they were reached.
    if (path === STUDIO_ROUTE || /^\/login(\/|$)/.test(path)) {
      studio.say(path === STUDIO_ROUTE ? 'The studio does not open inside its own preview.' : 'That page asked for a sign-in, so the preview went back.', true);
      return go(studio.path);
    }
    refused = null;
    loading = false;
    if (path !== studio.path && at.split('|')[0] !== path) {
      const asked = new URLSearchParams(d.location.search).get('layout') ?? '';
      at = `${path}|${asked}|${viewFor(path)}`;
      studio.path = path;
    }
    if (studio.picked && !studio.picked.isConnected) studio.picked = null;
    loads++;
    paint();
    ondark?.(isDark(d));
    onready?.(d);
  }
  // A link followed inside the preview is usually a client-side navigation:
  // no load event, so watch where it is.
  let seen = '';
  onMount(() => {
    const t = setInterval(() => {
      const d = doc();
      if (!d || d.readyState !== 'complete') return;
      // The page puts its own theme back as it starts up, and on each page after.
      if (ground !== 'page') drawGround(d, ground);
      const here = d.location.pathname;
      if (here === seen) return;
      const first = seen === '' || at.split('|')[0] === here;
      seen = here;
      if (!first) arrive(d);
    }, 300);
    return () => clearInterval(t);
  });

  // ——— the pointer and the keys ——————————————————————————————————————————————

  let hovered: Element | null = null;
  let raf = 0;
  const ringOf = (t: EventTarget | null): Element | null => (t && 'tagName' in (t as Element) && !/^(HTML|BODY)$/.test((t as Element).tagName) ? subject(t as Element) : null);

  function listen(d: Document) {
    const win = d.defaultView!;
    const stop = (e: Event) => {
      if (!studio.picking) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    // First, or a stopped press would not be heard.
    for (const type of ['wheel', 'pointerdown', 'touchstart', 'keydown']) d.addEventListener(type, () => onheld?.(), { passive: true, capture: true });
    // While picking, the page's own buttons and links must not also act.
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick', 'submit', 'auxclick']) d.addEventListener(type, stop, true);
    d.addEventListener(
      'click',
      (e) => {
        const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
        if (studio.picking) {
          stop(e);
          // Ctrl or Cmd and a click follows the link instead of picking it.
          if (a && (e.ctrlKey || e.metaKey) && new URL(a.href, location.href).origin === location.origin) studio.path = new URL(a.href, location.href).pathname;
          else studio.picked = ringOf(e.target);
          return;
        }
        if (!a) return;
        try {
          const u = new URL(a.href);
          if (u.origin === location.origin) followed = { path: u.pathname, time: Date.now() };
        } catch {
          /* not an address */
        }
      },
      true,
    );
    d.addEventListener('pointermove', (e) => point(studio.picking ? ringOf(e.target) : null), { passive: true, capture: true });
    d.documentElement.addEventListener('pointerleave', () => point(null));
    // A file dropped here would open in place of the page. The studio takes it instead.
    for (const type of ['dragover', 'drop'] as const) d.addEventListener(type, ondropfile, true);
    d.addEventListener('keydown', onkey, true);
    d.addEventListener('keyup', onkey, true);
    d.addEventListener(
      'scroll',
      () => {
        const el = d.documentElement;
        const room = el.scrollHeight - el.clientHeight;
        if (room > 0) onscrolled?.(el.scrollTop / room);
        follow();
      },
      { passive: true, capture: true },
    );
    win.addEventListener('resize', follow);
  }
  function point(el: Element | null) {
    if (el === hovered) return;
    hovered = el;
    follow();
  }
  /** Redraw the rings where their elements are now, once a frame. */
  function follow() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const d = doc();
      if (!d) return;
      const picked = studio.picked?.ownerDocument === d ? studio.picked : null;
      drawRing(d, 'picked', picked, scale);
      drawRing(d, 'hover', hovered === picked ? null : hovered, scale);
    });
  }
  onMount(() => () => cancelAnimationFrame(raf));

  // ——— drawing ——————————————————————————————————————————————————————————————

  /** A spacing setting pointed at, half a pixel off, so what follows it can be told apart. */
  const nudge = $derived.by(() => {
    const c = main ? studio.highlight : null;
    if (!c?.probe) return null;
    const only = studio.onlyLayout && studio.site ? studio.pageLayout : null;
    const set = only ? design.layoutTokens[only]?.[c.name] : (studio.layer.tokens[c.name] ?? studio.inherited.tokens[c.name]);
    return { name: c.name, value: `${(sliderValue(c, set) ?? defaultAt(c)) + 0.5}px`, only };
  });
  let drawn = '';
  function paint() {
    const d = doc();
    if (!d?.head || !d.body) return;
    drawDesign(d, { design, worn: studio.worn, routeId: studio.routeId, path: studio.path, extra: nudge ? tokenRule(nudge.name, nudge.value, nudge.only) : '' });
    drawOpeners(d, design, studio.routeId, studio.path);
    drawGround(d, ground);
    // Not while a setting is only pointed at: the drawings would all start again.
    const colours = `${ground}|${studio.path}|${loads}|${d.getElementById('sr-studio-draft')?.textContent}`;
    if (!nudge && colours !== drawn) {
      drawn = colours;
      sayDrawn(d);
    }
    d.documentElement.toggleAttribute('data-studio-picking', studio.picking);
    if (main) {
      markSpacing(d, studio.highlight, nudge?.value ?? '');
      studio.painted++;
    }
    follow();
  }
  $effect(() => {
    void [design, ground, nudge, studio.highlight, studio.picking, studio.worn, scale, studio.routeId, studio.path];
    untrack(paint);
  });
  $effect(() => {
    void studio.picked;
    untrack(follow);
  });
  $effect(() => {
    const els = studio.marked;
    void loads;
    untrack(() => {
      const d = main ? doc() : null;
      if (d) markMissed(d, els);
    });
  });
</script>

<div class="screen" style="width: {Math.round(width * scale)}px; height: {Math.round(height * scale)}px" aria-busy={loading}>
  <iframe bind:this={frame} title="Preview: {studio.pageName}, {label}" onload={loaded} style="width: {width}px; height: {height}px; transform: scale({scale})"></iframe>
  {#if refused}
    <div class="refused" role="status">
      <p>{refused.text}</p>
      <p class="do">
        {#if refused.open}<a class="btn sm" href={refused.open} target="_blank" rel="noopener">Open it in its own tab</a>{/if}
        <button type="button" class="btn sm" onclick={() => (studio.path === '/' ? go('/') : (studio.path = '/'))}>Show the home page</button>
      </p>
    </div>
  {:else if loading}
    <p class="wait" role="status">Opening {studio.pageName}…</p>
  {/if}
</div>

<style>
  .screen {
    position: relative;
    flex: none;
    overflow: hidden;
    background: var(--bg);
    outline: 1px solid var(--line-strong);
  }
  iframe {
    display: block;
    border: 0;
    transform-origin: 0 0;
    background: var(--bg);
  }
  .refused {
    position: absolute;
    inset: 0;
    display: grid;
    align-content: center;
    gap: 12px;
    padding: 24px;
    background: var(--bg);
    text-align: center;
  }
  .refused p {
    margin: 0;
  }
  .do {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }
  .wait {
    position: absolute;
    left: 0;
    bottom: 0;
    margin: 0;
    padding: 4px 10px;
    font-size: var(--fs-label);
    color: var(--text-secondary);
    background: var(--surface-card);
    border: 1px solid var(--line-hair);
  }
</style>
