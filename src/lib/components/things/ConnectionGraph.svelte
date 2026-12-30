<script lang="ts">
  // The graph, drawn. Press a name to pick it, and what it is tied to joins the picture;
  // drag to look around, scroll or pinch to go closer. The placing and the view
  // are worked out in $lib/things-graph/graph; this only draws and listens.
  import { onMount, untrack } from 'svelte';
  import { READABLE, bounds, boxOf, clipLabel, fit, reveal, zoomAt, type Graph, type View } from '$lib/things-graph/graph';
  import { LINK_GROUP } from '$lib/things-graph/groups';
  import type { NameGroup } from '$lib/nav/things';

  interface Props {
    graph: Graph;
    /** Everything picked; the lines drawn strongly are theirs. */
    picked: ReadonlySet<string>;
    /** Being fetched. */
    busy: string | null;
    /** Just added, to be brought into sight. */
    added: readonly string[];
    onPick: (id: string) => void;
  }
  let { graph, picked, busy, added, onPick }: Props = $props();

  let box = $state<HTMLDivElement | null>(null);
  let w = $state(0);
  let h = $state(0);
  let view = $state.raw<View>({ x: 0, y: 0, k: 1 });
  /** Glide when it moves by itself, never under a finger. */
  let glide = $state(false);
  let settled = false;
  const floor = $derived(w < 560 ? READABLE.phone : READABLE.wide);

  const at = $derived(new Map(graph.nodes.map((n) => [n.id, n])));
  /** With nothing picked, the middle stands for it. */
  const lit = $derived(picked.size ? picked : new Set(graph.nodes.filter((n) => !n.from).map((n) => n.id)));
  const near = $derived(new Set(graph.edges.flatMap((e) => [...(lit.has(e.a) ? [e.b] : []), ...(lit.has(e.b) ? [e.a] : [])])));
  const paint = (g: string) => (Object.hasOwn(LINK_GROUP, g) ? LINK_GROUP[g as NameGroup].paint : 'var(--c-burnt)');

  // First sight of it: all of it. After that, only as much as the new ones need.
  $effect(() => {
    const [width, height, fresh] = [w, h, added];
    if (!width || !height) return;
    untrack(() => {
      if (!settled) {
        view = fit(bounds(graph.nodes), width, height, floor);
        settled = graph.nodes.length > 1;
        return;
      }
      const news = graph.nodes.filter((n) => fresh.includes(n.id));
      if (!fresh.length || !news.length) return;
      glide = true;
      view = reveal(view, bounds(news), width, height, floor);
    });
  });

  // ——— looking around ———
  const fingers = new Map<number, { x: number; y: number }>();
  let moved = 0;
  const local = (e: PointerEvent | WheelEvent) => {
    const r = box!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    if (!fingers.size) moved = 0;
    fingers.set(e.pointerId, local(e));
  }
  function move(e: PointerEvent) {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    const now = local(e);
    moved += Math.abs(now.x - was.x) + Math.abs(now.y - was.y);
    // A press that wobbles is still a press.
    if (moved < 6) return;
    if (!box!.hasPointerCapture(e.pointerId)) box!.setPointerCapture(e.pointerId);
    glide = false;
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const [a, b] = [Math.hypot(was.x - other.x, was.y - other.y), Math.hypot(now.x - other.x, now.y - other.y)];
      if (a > 0) view = zoomAt(view, b / a, (now.x + other.x) / 2, (now.y + other.y) / 2);
    } else view = { ...view, x: view.x + now.x - was.x, y: view.y + now.y - was.y };
    fingers.set(e.pointerId, now);
  }
  const up = (e: PointerEvent) => fingers.delete(e.pointerId);
  // Added by hand: a wheel listener has to be told it may stop the page scrolling.
  // Only with Ctrl or a pinch on a trackpad, so the page still scrolls past it.
  onMount(() => {
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const p = local(e);
      glide = false;
      view = zoomAt(view, Math.exp(-e.deltaY * 0.004), p.x, p.y);
    };
    const el = box!;
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });
  const zoom = (by: number) => {
    glide = true;
    view = zoomAt(view, by, w / 2, h / 2);
  };
  const whole = () => {
    glide = true;
    view = fit(bounds(graph.nodes), w, h);
  };
  const press = (id: string) => {
    if (moved < 6) onPick(id);
  };
  function key(e: KeyboardEvent, id: string) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    moved = 0;
    onPick(id);
  }
  /** Reached by Tab: bring it into sight. */
  function focused(id: string) {
    const n = at.get(id);
    if (!n || fingers.size) return;
    glide = true;
    view = reveal(view, boxOf(n), w, h, floor);
  }
  const says = (n: Graph['nodes'][number]) => `${n.label}, ${Object.hasOwn(LINK_GROUP, n.group) ? LINK_GROUP[n.group as NameGroup].one.toLowerCase() : 'thing'}${n.opened ? (n.more ? `, ${n.more} more to add` : ', all added') : ''}`;
</script>

<div class="cg">
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="field" bind:this={box} bind:clientWidth={w} bind:clientHeight={h} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
    <svg width={w} height={h} role="group" aria-label="Graph of connections">
      <g class="all" class:glide style:transform="translate({view.x}px, {view.y}px) scale({view.k})">
        {#each graph.edges as e (`${e.a} ${e.b}`)}
          {@const a = at.get(e.a)}
          {@const b = at.get(e.b)}
          {#if a && b}<line x1={a.x} y1={a.y} x2={b.x} y2={b.y} class:lit={lit.has(e.a) || lit.has(e.b)}><title>{a.label} and {b.label}{e.how ? `: ${e.how}` : ''}</title></line>{/if}
        {/each}
        {#each graph.nodes as n (n.id)}
          {@const b = boxOf(n)}
          <g class="n" class:on={picked.has(n.id)} class:dim={!lit.has(n.id) && !near.has(n.id)} class:root={!n.from} class:pale={n.group === 'topic'} class:busy={busy === n.id}
            role="button" tabindex="0" aria-label={says(n)} aria-pressed={picked.has(n.id)} onclick={() => press(n.id)} onkeydown={(e) => key(e, n.id)} onfocus={() => focused(n.id)}>
            <title>{n.label}</title>
            <rect class="hit" x={b.x1} y={b.y1} width={b.x2 - b.x1} height={b.y2 - b.y1} />
            {#if n.group === 'thing'}<rect class="dot" x={n.x - (n.from ? 9 : 13)} y={n.y - (n.from ? 9 : 13)} width={n.from ? 18 : 26} height={n.from ? 18 : 26} style:fill={paint(n.group)} />
            {:else}<circle class="dot" cx={n.x} cy={n.y} r={n.from ? 10 : 15} style:fill={paint(n.group)} />{/if}
            {#if !n.opened || n.more}<path class="plus" d="M{n.x - 4.5} {n.y}h9M{n.x} {n.y - 4.5}v9" style:stroke={Object.hasOwn(LINK_GROUP, n.group) ? LINK_GROUP[n.group as NameGroup].words : 'var(--c-cream)'} />{/if}
            <text x={n.x} y={n.y + 29} text-anchor="middle">{clipLabel(n.label)}</text>
          </g>
        {/each}
      </g>
    </svg>
  </div>
  <div class="tools">
    <button type="button" class="btn sm" onclick={() => zoom(1.3)} aria-label="Closer">+</button>
    <button type="button" class="btn sm" onclick={() => zoom(1 / 1.3)} aria-label="Further out">−</button>
    <button type="button" class="btn sm" onclick={whole}>Show all</button>
  </div>
</div>

<style>
  .cg { position: relative; }
  .field { height: var(--graph-height, clamp(360px, 62vh, 640px)); overflow: hidden; background: var(--surface-card); cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
  .field:active { cursor: grabbing; }
  svg { display: block; font-family: var(--font-body); }
  .all { transform-origin: 0 0; }
  .glide { transition: transform 420ms cubic-bezier(0.2, 0.7, 0.2, 1); }
  line { stroke: var(--line-strong); stroke-width: 1.5; }
  line.lit { stroke: var(--text-primary); stroke-width: 2.5; }
  .n { cursor: pointer; animation: join 320ms ease-out both; }
  .hit { fill: transparent; }
  /* A name is round; a thing with names in it (an email, a trip) is square. */
  .dot { stroke: var(--surface-card); stroke-width: 3; }
  .plus { fill: none; stroke-width: 2; }
  text { font-size: 14px; fill: var(--text-primary); paint-order: stroke; stroke: var(--surface-card); stroke-width: 4px; stroke-linejoin: round; }
  .dim text { fill: var(--text-secondary); }
  .on text, .root text { font-weight: 700; }
  .on .hit { fill: var(--c-pale); }
  .on text { fill: var(--c-ink); stroke: none; }
  /* A topic is the colour of the paper it is drawn on. */
  .pale .dot { stroke: var(--text-primary); stroke-width: 1.5; }
  .on .dot { stroke: var(--c-ink); stroke-width: 3; }
  .n:hover text { text-decoration: underline; text-underline-offset: 3px; }
  .n:focus { outline: none; }
  .n:focus-visible .hit { stroke: var(--accent); stroke-width: 2.5; }
  .busy .dot { animation: beat 700ms ease-in-out infinite alternate; }
  @keyframes join { from { opacity: 0; } }
  @keyframes beat { to { opacity: 0.35; } }
  .tools { position: absolute; right: 12px; bottom: 12px; display: flex; gap: 6px; }
  .tools .btn { justify-content: center; min-width: 44px; min-height: 44px; background: var(--bg); }
  @media (max-width: 560px) { .field { height: var(--graph-height, 56svh); min-height: 320px; } }
  @media (prefers-reduced-motion: reduce) { .glide { transition: none; } .n, .busy .dot { animation: none; } }
</style>
