<script lang="ts">
  /**
   * One measure over a journey: speed, or heart rate. One line, one scale; a gap
   * in the readings is a gap in the line. Hover, or the arrow keys, read a moment
   * and tell the page which, so the map can show where that was.
   */
  import { clock } from './format';

  let { points, from, to, unit, label, at = null, onat, gapSeconds = 300 }: {
    /** Epoch seconds and value, in order. */
    points: Array<[number, number]>; from: number; to: number; unit: string; label: string; at?: number | null; onat: (t: number | null) => void; gapSeconds?: number;
  } = $props();

  let w = $state(0);
  const W = $derived(w || 640);
  const H = 130, M = { l: 40, r: 8, t: 10, b: 20 };
  const top = $derived.by(() => { const m = Math.max(1, ...points.map((p) => p[1])); const step = m > 100 ? 50 : m > 40 ? 20 : m > 10 ? 10 : 5; return Math.ceil(m / step) * step; });
  const x = (t: number) => M.l + ((t - from) / Math.max(1, to - from)) * (W - M.l - M.r);
  const y = (v: number) => M.t + (1 - v / top) * (H - M.t - M.b);
  const path = $derived(points.map(([t, v], i) => `${i && t - points[i - 1][0] <= gapSeconds ? 'L' : 'M'}${x(t).toFixed(1)},${y(v).toFixed(1)}`).join(''));
  const near = $derived(at == null || !points.length ? null : points.reduce((a, b) => (Math.abs(b[0] - at) < Math.abs(a[0] - at) ? b : a)));
  const shown = $derived(near && at != null && Math.abs(near[0] - at) <= gapSeconds ? near : null);
  function move(e: PointerEvent & { currentTarget: SVGSVGElement }) {
    const r = e.currentTarget.getBoundingClientRect();
    onat(Math.max(from, Math.min(to, from + ((((e.clientX - r.left) / r.width) * W - M.l) / (W - M.l - M.r)) * (to - from))));
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') return onat(null);
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    onat(Math.max(from, Math.min(to, (at ?? from) + (e.key === 'ArrowRight' ? 1 : -1) * Math.max(30, (to - from) / 60))));
  }
</script>

<figure class="tt" bind:clientWidth={w}>
  <figcaption>{label}<span>{shown ? `${clock(shown[0] * 1000)} · ${Math.round(shown[1])} ${unit}` : `highest ${Math.round(Math.max(0, ...points.map((p) => p[1])))} ${unit}`}</span></figcaption>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} role="img" tabindex="0" aria-label={`${label} over the journey, from ${clock(from * 1000)} to ${clock(to * 1000)}. Arrow keys read a moment.`} onpointermove={move} onpointerleave={() => onat(null)} onkeydown={key}>
    {#each [0, top / 2, top] as v (v)}<line x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} class="grid" /><text x={M.l - 6} y={y(v) + 4} text-anchor="end">{Math.round(v)}</text>{/each}
    <text x={M.l} y={H - 4}>{clock(from * 1000)}</text><text x={W - M.r} y={H - 4} text-anchor="end">{clock(to * 1000)}</text>
    <path d={path} />
    {#if at != null}<line x1={x(at)} x2={x(at)} y1={M.t} y2={H - M.b} class="hair" />{/if}
    {#if shown}<circle cx={x(shown[0])} cy={y(shown[1])} r="5" />{/if}
  </svg>
</figure>

<style>
  .tt {
    margin: 0 0 14px;
    min-width: 0;
  }
  figcaption {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    font: 600 var(--fs-label) var(--font-mono);
  }
  figcaption span {
    font-weight: 400;
    color: var(--text-secondary);
  }
  svg {
    display: block;
    touch-action: pan-y;
  }
  svg:focus-visible {
    outline: 2px solid var(--accent);
  }
  text {
    font: var(--fs-label-xs) var(--font-mono);
    fill: var(--text-muted);
  }
  path {
    fill: none;
    stroke: var(--accent-ink);
    stroke-width: 2;
    stroke-linejoin: round;
  }
  .grid {
    stroke: var(--line);
  }
  .hair {
    stroke: var(--text-secondary);
  }
  circle {
    fill: var(--accent);
    stroke: var(--bg);
    stroke-width: 2;
  }
</style>
