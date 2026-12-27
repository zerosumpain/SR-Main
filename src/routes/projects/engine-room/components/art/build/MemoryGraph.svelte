<script lang="ts">
  // MemoryGraph — a sketch of the retired codegraph you can pull about. The nodes are illustrative
  // (a handful of files, tests, checks, past builds and lessons); the links between them are
  // the real edge kinds the codegraph stored, each joining the kinds of thing it really joins.
  // The schematic below is keyed by the EdgeKind type, so a new kind fails the type check
  // until it is drawn.
  //
  // d3-force lays it out in the browser only. The server renders the same nodes on a circle,
  // so the drawing is never empty before script runs. With reduced motion the layout is
  // settled in one go and shown still; dragging works either way.
  import { onMount } from 'svelte';
  import { forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide, forceX, forceY, type Simulation, type SimulationNodeDatum } from 'd3';
  import type { EDGE_KINDS } from '../../../lib/codegraph';
  import { still } from '../../../lib/motion';

  type EdgeKind = (typeof EDGE_KINDS)[number];
  type Kind = 'file' | 'test' | 'gate' | 'episode' | 'lesson';
  interface N extends SimulationNodeDatum { id: string; kind: Kind; label: string }
  interface L { source: string | N; target: string | N; kind: EdgeKind }

  interface Props {
    kinds: string[];
    edgeCopy: Record<string, string>;
    nodeCopy: Record<Kind, string>;
    gates: string[];
    selected: string | null;
    onselect: (k: string | null) => void;
  }
  let { kinds, edgeCopy, nodeCopy, gates, selected, onselect }: Props = $props();

  const SCHEMA = {
    co_change: [['f1', 'f2'], ['f3', 'f4']],
    needs_context: [['f2', 'f3'], ['f4', 'f5']],
    gated_by: [['f1', 'g1'], ['f3', 'g2'], ['f5', 'g1']],
    imports: [['f1', 'f3'], ['f2', 'f5']],
    fixed_by: [['e1', 'f2'], ['e2', 'f4']],
    tests: [['t1', 'f1'], ['t2', 'f4']],
    references: [['l1', 'f2'], ['l2', 'f5'], ['l1', 'f4']],
  } satisfies Record<EdgeKind, Array<[string, string]>>;

  const KINDS: Array<[Kind, string[]]> = [
    ['file', ['f1', 'f2', 'f3', 'f4', 'f5']], ['test', ['t1', 't2']], ['gate', ['g1', 'g2']],
    ['episode', ['e1', 'e2']], ['lesson', ['l1', 'l2']],
  ];
  const LABEL: Record<Kind, string> = { file: 'file', test: 'test', gate: 'check', episode: 'past build', lesson: 'lesson' };

  const seed = (): N[] => {
    const all = KINDS.flatMap(([kind, ids]) => ids.map((id, i) => ({ id, kind, label: kind === 'gate' ? gates[i] ?? LABEL.gate : LABEL[kind] })));
    return all.map((n, i) => ({ ...n, x: 300 + 160 * Math.cos((i / all.length) * 2 * Math.PI), y: 220 + 160 * Math.sin((i / all.length) * 2 * Math.PI) }));
  };
  let nodes = $state.raw<N[]>(seed());
  const live = $derived(new Set(kinds));
  // Edges are held by id; positions are looked up from the latest node copies, so every tick
  // re-renders (the simulation mutates its own objects, which Svelte can't see).
  const EDGES: Array<{ s: string; t: string; kind: EdgeKind }> =
    (Object.entries(SCHEMA) as Array<[EdgeKind, Array<[string, string]>]>).flatMap(([kind, pairs]) => pairs.map(([s, t]) => ({ s, t, kind })));
  const links = $derived(EDGES.filter((e) => live.has(e.kind)));
  const at = $derived(new Map(nodes.map((n) => [n.id, n])));

  let w = $state(600);
  const h = $derived(w < 560 ? 460 : 560);
  let sim: Simulation<N, undefined> | null = null;

  onMount(() => {
    const ns = nodes.map((n) => ({ ...n }));
    const ls: L[] = links.map((e) => ({ source: e.s, target: e.t, kind: e.kind }));
    sim = forceSimulation<N>(ns)
      .force('link', forceLink<N, L & SimulationNodeDatum>(ls as never).id((d) => (d as N).id).distance(w < 560 ? 78 : 230).strength(0.5))
      .force('charge', forceManyBody().strength(w < 560 ? -300 : -2800))
      .force('center', forceCenter(w / 2, h / 2))
      .force('x', forceX(w / 2).strength(w < 560 ? 0.05 : 0.006))
      .force('y', forceY(h / 2).strength(0.1))
      .force('collide', forceCollide(w < 560 ? 40 : 62))
      .on('tick', () => {
        for (const n of ns) { n.x = Math.max(46, Math.min(w - 46, n.x ?? 0)); n.y = Math.max(40, Math.min(h - 62, n.y ?? 0)); }
        nodes = ns.map((n) => ({ ...n }));
      });
    if (still()) { sim.stop(); sim.tick(300); nodes = ns.map((n) => ({ ...n })); }
    return () => sim?.stop();
  });
  $effect(() => {
    // Re-centre when the box changes size.
    if (!sim) return;
    (sim.force('center') as ReturnType<typeof forceCenter>)?.x(w / 2).y(h / 2);
    (sim.force('x') as ReturnType<typeof forceX>)?.x(w / 2);
    (sim.force('y') as ReturnType<typeof forceY>)?.y(h / 2);
    if (!still()) sim.alpha(0.4).restart();
  });

  let svgEl: SVGSVGElement | undefined = $state();
  let dragging = $state<string | null>(null);
  function down(e: PointerEvent, n: N) {
    if (!sim) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    dragging = n.id;
    const s = sim.nodes().find((x) => x.id === n.id);
    if (s) { s.fx = s.x; s.fy = s.y; }
    sim.alphaTarget(0.3).restart();
  }
  function move(e: PointerEvent) {
    if (!dragging || !sim || !svgEl) return;
    const r = svgEl.getBoundingClientRect();
    const s = sim.nodes().find((x) => x.id === dragging);
    if (s) { s.fx = ((e.clientX - r.left) / r.width) * w; s.fy = ((e.clientY - r.top) / r.height) * h; }
  }
  function up() {
    if (!dragging || !sim) return;
    const s = sim.nodes().find((x) => x.id === dragging);
    if (s) { s.fx = null; s.fy = null; }
    dragging = null;
    sim.alphaTarget(0);
    if (still()) sim.stop();
  }
  const focusKind = $derived(selected);
  const touches = (n: N) => !focusKind || links.some((l) => l.kind === focusKind && (l.s === n.id || l.t === n.id));
</script>

<div class="mg">
  <div class="er-chips" role="group" aria-label="Kinds of link">
    {#each kinds as k (k)}<button class="er-btn quiet" aria-pressed={selected === k} onclick={() => onselect(selected === k ? null : k)}>{k.replace(/_/g, ' ')}</button>{/each}
  </div>

  <div class="box" bind:clientWidth={w}>
    <svg bind:this={svgEl} viewBox="0 0 {w} {h}" width={w} height={h} role="img"
         aria-label="A sketch of the build's memory: files, tests, checks, past builds and lessons joined by {kinds.length} kinds of link."
         onpointermove={move} onpointerup={up} onpointercancel={up}>
      {#each links as l, i (i)}
        {@const s = at.get(l.s)}
        {@const t = at.get(l.t)}
        {#if s && t}<line class:hot={focusKind === l.kind} class:cool={focusKind && focusKind !== l.kind} x1={s.x} y1={s.y} x2={t.x} y2={t.y} />{/if}
      {/each}
      {#each nodes as n (n.id)}
        <g class="node" class:cool={!touches(n)} class:grab={dragging === n.id} transform="translate({n.x} {n.y})" onpointerdown={(e) => down(e, n)} role="presentation">
          {@render mark(n.kind)}<text y="52">{n.label}</text>
        </g>
      {/each}
    </svg>
  </div>

  <p class="say" aria-live="polite">
    {#if selected}<b class="cap">{selected.replace(/_/g, ' ')}</b> joins {edgeCopy[selected] ?? ''}.{:else}Drag any of them. Pick a kind of link to light it up.{/if}
  </p>
  <ul>
    {#each KINDS as [k] (k)}<li><svg viewBox="-34 -34 68 68" aria-hidden="true">{@render mark(k)}</svg><span><b class="cap">{LABEL[k]}</b> {nodeCopy[k]}</span></li>{/each}
  </ul>
</div>

{#snippet mark(k: Kind)}
  {#if k === 'file'}<path d="M-24 -30H10L24 -16V30H-24Z" fill="var(--c-cream)" /><path d="M-14 -8H14V-2H-14ZM-14 6H14V12H-14Z" fill="var(--c-ink)" />
  {:else if k === 'test'}<circle r="28" fill="var(--c-leaf)" /><path d="M-14 0L-4 10L14 -10" fill="none" stroke="var(--c-ink)" stroke-width="8" />
  {:else if k === 'gate'}<path d="M0 -33L33 0L0 33L-33 0Z" fill="var(--c-orange)" />
  {:else if k === 'episode'}<rect x="-32" y="-15" width="64" height="30" fill="var(--c-burnt)" />
  {:else}<path d="M-26 -26H26V26H-26Z" fill="var(--c-pale)" /><path d="M-26 -26H-14V26H-26Z" fill="var(--c-deep)" />{/if}
{/snippet}

<style>
  .mg { display: grid; gap: 24px; }
  .box { margin-inline: calc(-1 * var(--gutter)); background: var(--c-deep); touch-action: pan-y; }
  .box svg { display: block; width: 100%; height: auto; user-select: none; }
  line { stroke: var(--c-petrol); stroke-width: 9; transition: stroke 0.3s, opacity 0.3s; }
  .hot { stroke: var(--c-orange); }
  line.cool { opacity: 0.35; }
  .node { cursor: grab; touch-action: none; transition: opacity 0.3s; }
  .node.grab { cursor: grabbing; }
  .node.cool { opacity: 0.35; }
  .node text { font-family: var(--font-body); font-weight: 600; font-size: 15px; text-anchor: middle; fill: var(--c-cream); pointer-events: none; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 16px 32px; }
  li { flex: 1 1 210px; display: flex; gap: 14px; align-items: center; font-size: var(--fs-body); line-height: 1.35; }
  li svg { flex: none; width: 44px; height: 44px; }
  .cap { display: inline-block; }
  .cap::first-letter { text-transform: uppercase; }
</style>
