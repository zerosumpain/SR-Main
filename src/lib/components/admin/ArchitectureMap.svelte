<script lang="ts">
  import { onMount } from 'svelte';
  import type { ArchGroup, ArchNode, ArchEdge, HealthStatus } from '$lib/estate/model/project';

  let {
    groups,
    nodes,
    edges,
    health,
  }: {
    groups: ArchGroup[];
    nodes: ArchNode[];
    edges: ArchEdge[];
    health: Record<string, HealthStatus>;
  } = $props();

  const PROVIDER_COLOR: Record<ArchGroup['provider'], string> = {
    client: '#8a8f98',
    cloudflare: '#f38020',
    hetzner: '#c0395a',
    home: '#3a7d6e',
    azure: '#2a7de1',
    google: '#ea4335',
    llm: '#7c5cbf',
    messaging: '#25d366',
    backup: '#b08935',
  };
  const STATUS_COLOR: Record<HealthStatus, string> = {
    up: '#3fb27f',
    degraded: '#e0a03c',
    down: '#e05656',
    unknown: '#8a8f98',
    static: 'transparent',
  };
  const STATUS_LABEL: Record<HealthStatus, string> = {
    up: 'up', degraded: 'degraded', down: 'unreachable', unknown: 'not probed', static: '',
  };

  const NW = 176, NH = 56, NODE_GAP = 11, GHEAD = 26, GPAD = 12, GGAP = 22, COLGAP = 80, M = 18;

  const providerOf = (groupId: string) => groups.find((g) => g.id === groupId)?.provider ?? 'client';
  const statusOf = (n: ArchNode): HealthStatus => (n.healthId ? (health[n.healthId] ?? 'unknown') : 'static');

  const layout = $derived.by(() => {
    const cols = [...new Set(groups.map((g) => g.col))].sort((a, b) => a - b);
    const colX: Record<number, number> = {};
    cols.forEach((c, i) => (colX[c] = M + i * (NW + GPAD * 2 + COLGAP)));
    const groupW = NW + GPAD * 2;

    const placedGroups: (ArchGroup & { x: number; y: number; w: number; h: number })[] = [];
    const placedNodes: Record<string, { x: number; y: number }> = {};
    const colY: Record<number, number> = {};
    cols.forEach((c) => (colY[c] = M));

    for (const g of groups) {
      const gnodes = nodes.filter((n) => n.group === g.id);
      const gx = colX[g.col];
      const gy = colY[g.col];
      const inner = gnodes.length * NH + Math.max(0, gnodes.length - 1) * NODE_GAP;
      const gh = GHEAD + GPAD + inner + GPAD;
      placedGroups.push({ ...g, x: gx, y: gy, w: groupW, h: gh });
      gnodes.forEach((n, i) => {
        placedNodes[n.id] = { x: gx + GPAD, y: gy + GHEAD + GPAD + i * (NH + NODE_GAP) };
      });
      colY[g.col] = gy + gh + GGAP;
    }

    const W = Math.max(...cols.map((c) => colX[c])) + groupW + M;
    const H = Math.max(...Object.values(colY)) - GGAP + M;

    const placedEdges = edges
      .map((e) => {
        const s = placedNodes[e.from];
        const t = placedNodes[e.to];
        if (!s || !t) return null;
        const sCx = s.x + NW / 2, tCx = t.x + NW / 2;
        const rightward = tCx >= sCx;
        const sx = rightward ? s.x + NW : s.x;
        const tx = rightward ? t.x : t.x + NW;
        const sy = s.y + NH / 2, ty = t.y + NH / 2;
        const c = Math.max(28, Math.abs(tx - sx) * 0.5);
        const path = `M${sx},${sy} C${sx + (rightward ? c : -c)},${sy} ${tx + (rightward ? -c : c)},${ty} ${tx},${ty}`;
        const mx = (sx + tx) / 2, my = (sy + ty) / 2;
        return { ...e, path, mx, my };
      })
      .filter((e): e is NonNullable<typeof e> => e !== null);

    return { groups: placedGroups, nodePos: placedNodes, edges: placedEdges, W, H };
  });

  let hovered = $state<string | null>(null);

  const connected = $derived.by(() => {
    if (!hovered) return null;
    const set = new Set<string>([hovered]);
    for (const e of edges) {
      if (e.from === hovered) set.add(e.to);
      if (e.to === hovered) set.add(e.from);
    }
    return set;
  });

  const hoveredNode = $derived(nodes.find((n) => n.id === hovered) ?? null);
  const isEdgeActive = (e: ArchEdge) => !hovered || e.from === hovered || e.to === hovered;
  const isNodeDim = (id: string) => !!hovered && !connected?.has(id);

  // ── zoom + full screen ─────────────────────────────────────────────────
  /** Below this the 13px labels drop under the 12px floor. */
  const READABLE = 0.93;
  let zoom = $state(1);
  let expanded = $state(false);
  let userZoomed = false; // plain let (pitfalls rule 1): read only in handlers
  let scrollEl: HTMLDivElement | undefined;
  let panelEl: HTMLDivElement | undefined;

  const clampZoom = (z: number) => Math.min(3, Math.max(0.25, z));
  function zoomBy(f: number) {
    zoom = clampZoom(zoom * f);
    userZoomed = true;
  }
  function fit() {
    if (!scrollEl) return;
    const pad = 28;
    const zw = (scrollEl.clientWidth - pad) / layout.W;
    const zh = (scrollEl.clientHeight - pad) / layout.H;
    zoom = clampZoom(Math.min(zw, zh));
    userZoomed = false;
  }
  /** How the map opens: as wide as its box, but never too small to read. What
   *  does not fit scrolls; Fit still shows the whole of it. */
  function open() {
    if (!scrollEl) return;
    zoom = Math.min(1.15, Math.max(READABLE, (scrollEl.clientWidth - 28) / layout.W));
    userZoomed = false;
  }
  function onWheel(e: WheelEvent) {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? 1.12 : 0.89);
    }
  }
  function toggleExpand() {
    expanded = !expanded;
    if (expanded) {
      panelEl?.requestFullscreen?.().catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    setTimeout(expanded ? fit : open, 90);
  }

  onMount(() => {
    open();
    const onFsChange = () => {
      // Escape out of true fullscreen also closes the overlay.
      if (!document.fullscreenElement && expanded) expanded = false;
      setTimeout(expanded ? fit : open, 60);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && expanded) {
        expanded = false;
        if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      }
    };
    const onResize = () => {
      if (!userZoomed) (expanded ? fit : open)();
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  });
</script>

<div class="arch" class:expanded bind:this={panelEl}>
  <div class="map-col">
    <div class="toolbar">
      <div class="zoom-ctl">
        <button class="tb-btn" onclick={() => zoomBy(1 / 1.2)} title="Zoom out" aria-label="Zoom out">−</button>
        <span class="zval" title="Zoom level">{Math.round(zoom * 100)}%</span>
        <button class="tb-btn" onclick={() => zoomBy(1.2)} title="Zoom in" aria-label="Zoom in">+</button>
        <button class="tb-btn wide" onclick={fit} title="Fit to view">Fit</button>
      </div>
      <button class="tb-btn wide" onclick={toggleExpand} title={expanded ? 'Exit full screen (Esc)' : 'Full screen'}>
        {expanded ? '✕ Close' : '⤢ Full screen'}
      </button>
    </div>

    <div class="map-scroll" bind:this={scrollEl} onwheel={onWheel}>
      <div class="zoom-layer" style="width:{Math.round(layout.W * zoom)}px; height:{Math.round(layout.H * zoom)}px">
        <svg viewBox="0 0 {layout.W} {layout.H}" width="100%" height="100%" role="img" aria-label="System architecture map">
          <!-- group boxes -->
          {#each layout.groups as g (g.id)}
            <g class="grp">
              <rect x={g.x} y={g.y} width={g.w} height={g.h} rx="10"
                fill="color-mix(in srgb, {PROVIDER_COLOR[g.provider]} 5%, transparent)"
                stroke="color-mix(in srgb, {PROVIDER_COLOR[g.provider]} 40%, transparent)" stroke-width="1" />
              <rect x={g.x} y={g.y} width="9" height="9" rx="2" transform="translate(11,9)" fill={PROVIDER_COLOR[g.provider]} />
              <text x={g.x + 26} y={g.y + 16} class="grp-lab">{g.label.split(' · ')[0]}</text>
            </g>
          {/each}

          <!-- edges -->
          {#each layout.edges as e (e.from + '>' + e.to)}
            <path d={e.path} class="edge edge-{e.kind ?? 'plain'}" class:dim={!isEdgeActive(e)} class:hot={hovered && isEdgeActive(e)} />
            {#if e.label && (!hovered || isEdgeActive(e))}
              <text x={e.mx} y={e.my - 4} class="edge-lab" class:show={hovered && isEdgeActive(e)}>{e.label}</text>
            {/if}
          {/each}

          <!-- nodes -->
          {#each nodes as n (n.id)}
            {@const p = layout.nodePos[n.id]}
            {#if p}
              {@const st = statusOf(n)}
              <foreignObject x={p.x} y={p.y} width={NW} height={NH}
                onmouseenter={() => (hovered = n.id)} onmouseleave={() => (hovered = null)}>
                <div xmlns="http://www.w3.org/1999/xhtml" class="node" class:dim={isNodeDim(n.id)} class:hl={hovered === n.id}
                  style="--pc:{PROVIDER_COLOR[providerOf(n.group)]}">
                  <div class="node-top">
                    <span class="node-lab" title={n.label}>{n.label}</span>
                    {#if st !== 'static'}
                      <span class="dot" style="background:{STATUS_COLOR[st]}" title={STATUS_LABEL[st]}
                        class:pulse={st === 'up'}></span>
                    {/if}
                  </div>
                  {#if n.note}<span class="node-note" title={n.note}>{n.note}</span>{/if}
                </div>
              </foreignObject>
            {/if}
          {/each}
        </svg>
      </div>
    </div>
  </div>

  <aside class="side">
    <div class="am-detail" class:show={!!hoveredNode}>
      {#if hoveredNode}
        {@const st = statusOf(hoveredNode)}
        <span class="d-kick" style="color:{PROVIDER_COLOR[providerOf(hoveredNode.group)]}">
          {groups.find((g) => g.id === hoveredNode.group)?.label}
        </span>
        <h4>{hoveredNode.label}</h4>
        {#if hoveredNode.note}<p class="d-note">{hoveredNode.note}</p>{/if}
        <div class="d-meta">
          <span class="d-kind">{hoveredNode.kind}</span>
          {#if st !== 'static'}
            <span class="d-status"><span class="dot" style="background:{STATUS_COLOR[st]}"></span>{STATUS_LABEL[st]}</span>
          {/if}
        </div>
        {#if hoveredNode.url}<a class="d-link" href={hoveredNode.url} target="_blank" rel="noreferrer">{hoveredNode.url}</a>{/if}
      {:else}
        <span class="d-empty">Point at a box to see what it is. A green dot means it answered; a grey one is not checked.</span>
      {/if}
    </div>

    <div class="legend">
      <span class="lg-hd">Providers</span>
      {#each groups as g (g.id)}
        <span class="lg"><i style="background:{PROVIDER_COLOR[g.provider]}"></i>{g.label.split(' · ')[0].split(' (')[0]}</span>
      {/each}
      <span class="lg-hd">Status</span>
      <span class="lg"><i style="background:{STATUS_COLOR.up}"></i>up</span>
      <span class="lg"><i style="background:{STATUS_COLOR.degraded}"></i>degraded</span>
      <span class="lg"><i style="background:{STATUS_COLOR.down}"></i>unreachable</span>
      <span class="lg"><i style="background:{STATUS_COLOR.unknown}"></i>not probed</span>
    </div>
  </aside>
</div>

<style>
  .arch {
    display: grid;
    gap: 12px;
  }
  .map-col { min-width: 0; display: flex; flex-direction: column; gap: 8px; }

  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .zoom-ctl { display: inline-flex; align-items: center; gap: 4px; }
  .tb-btn {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    line-height: 1;
    min-width: 26px;
    height: 26px;
    padding: 0 7px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--line-hair);
    background: var(--surface-elevated, transparent);
    color: var(--text-secondary);
    cursor: pointer;
    border-radius: 0;
  }
  .tb-btn:hover { border-color: var(--text-muted); color: var(--text-primary); }
  .tb-btn.wide { min-width: auto; padding: 0 10px; letter-spacing: 0.02em; }
  .zval {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-ghost);
    min-width: 40px;
    text-align: center;
  }

  .map-scroll {
    overflow: auto;
    scrollbar-width: thin;
    max-height: clamp(340px, 72vh, 760px);
    border: var(--border-w) solid var(--card-line, var(--line-hair));
    border-radius: var(--radius-card);
    background:
      radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--text-ghost) 24%, transparent) 1px, transparent 0) 0 0 / 22px 22px;
  }
  .zoom-layer { transform-origin: 0 0; }
  svg { display: block; }

  .grp-lab {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.04em;
    fill: var(--text-secondary);
  }

  .edge { fill: none; stroke: var(--divider); stroke-width: 1.4; }
  .edge-data { stroke: color-mix(in srgb, var(--accent) 55%, var(--divider)); }
  .edge-primary { stroke: color-mix(in srgb, var(--accent) 80%, transparent); stroke-width: 1.8; }
  .edge-backup { stroke-dasharray: 3 4; }
  .edge-control { stroke-dasharray: 1 4; }
  .edge.dim { opacity: 0.12; }
  .edge.hot { stroke: var(--accent); stroke-width: 2.2; }
  .edge-lab {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    fill: var(--text-ghost);
    text-anchor: middle;
    opacity: 0;
    pointer-events: none;
  }
  .edge-lab.show { opacity: 1; fill: var(--text-secondary); }

  .node {
    box-sizing: border-box;
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    padding: 6px 9px;
    border: 1px solid var(--line-hair);
    border-left: 3px solid var(--pc);
    border-radius: 0;
    background: var(--surface-elevated, var(--bg));
    cursor: default;
    transition: opacity 0.12s, border-color 0.12s, outline-color 0.12s;
  }
  .node.hl { border-color: var(--pc); outline: 1px solid var(--pc); }
  .node.dim { opacity: 0.32; }
  .node-top { display: flex; align-items: center; gap: 6px; }
  .node-lab {
    flex: 1;
    min-width: 0;
    font-family: var(--font-body);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    color: var(--text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .node-note {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-ghost);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
  .dot.pulse { animation: p 2.4s ease-out infinite; }
  /* A live ring, drawn with outline so it is not elevation (D3/D7 shadows). */
  @keyframes p {
    0% { outline: 0 solid color-mix(in srgb, var(--success) 50%, transparent); }
    70%, 100% { outline: 5px solid transparent; }
  }

  /* The key and the picked box sit under the map, so the map has the width. */
  .side { display: flex; flex-wrap: wrap; gap: 12px; }
  .am-detail { flex: 1 1 320px; }
  .legend { flex: 2 1 420px; }
  .am-detail {
    border: var(--border-w) solid var(--card-line, var(--line-hair));
    border-radius: var(--radius-card);
    background: var(--card-fill, var(--surface-elevated, transparent));
    padding: 12px 14px;
    min-height: 96px;
    box-shadow: var(--card-shadow, none);
  }
  .d-kick { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.08em; }
  .am-detail h4 { margin: 5px 0 4px; font-size: var(--fs-body-sm); font-weight: 600; color: var(--text-primary); line-height: 1.2; }
  .d-note { margin: 0; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-secondary); }
  .d-meta { display: flex; align-items: center; gap: 10px; margin-top: 9px; }
  .d-kind {
    font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.06em;
    color: var(--text-secondary); border: 1px solid var(--line-hair); border-radius: 0; padding: 1px 5px;
  }
  .d-status { display: inline-flex; align-items: center; gap: 5px; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-secondary); }
  .d-link { display: inline-block; margin-top: 9px; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--accent-text); word-break: break-all; }
  .d-empty { font-size: var(--fs-label-xs); line-height: 1.5; color: var(--text-ghost); }

  .legend {
    display: flex; flex-wrap: wrap; align-content: start; gap: 6px 16px;
    border: var(--border-w) solid var(--card-line, var(--line-hair)); border-radius: var(--radius-card); padding: 11px 13px;
    box-shadow: var(--card-shadow, none);
  }
  .lg-hd { flex-basis: 100%; font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-ghost); }
  .lg { display: inline-flex; align-items: center; gap: 7px; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-secondary); }
  .lg i { width: 10px; height: 10px; border-radius: 0; flex: none; }

  /* ── full-screen overlay ─────────────────────────────────────────────── */
  .arch.expanded {
    position: fixed;
    inset: 0;
    z-index: 200;
    display: block;
    background: var(--bg);
    padding: 14px 18px 18px;
    gap: 0;
  }
  .arch.expanded .map-col { height: 100%; }
  .arch.expanded .map-scroll { max-height: none; height: calc(100vh - 66px); }
  .arch.expanded .side {
    position: absolute;
    right: 26px;
    bottom: 24px;
    width: 218px;
    flex-direction: column;
    flex-wrap: nowrap;
    z-index: 2;
    background: color-mix(in srgb, var(--bg) 82%, transparent);
    backdrop-filter: blur(6px);
    padding: 8px;
    border: 1px solid var(--line-hair);
    border-radius: 0;
  }
  .arch.expanded :is(.am-detail, .legend) { flex: none; }
  .arch.expanded .am-detail { min-height: 0; background: transparent; border: none; padding: 4px 6px; }
  .arch.expanded .legend { border: none; padding: 4px 6px; }

  @media (max-width: 860px) {
    .arch { grid-template-columns: 1fr; }
    .side { position: static; flex-direction: row; flex-wrap: wrap; }
    .am-detail { flex: 1; min-width: 220px; }
  }
</style>
