<script lang="ts">
  /**
   * Up to four journeys on one pair of axes. The first is in ink and the rest in
   * the chart colours; each has its own dash and its number at its end, so none
   * rests on colour. Hover, or the arrow keys, reads all of them at one moment.
   * A silence longer than `gap` is a hole in the line, unless `bridge`: distance
   * covered is known on the far side of one.
   */
  interface Series { n: number; name: string; points: Array<[number, number]> }
  let { series, label, xUnit, yUnit, gap = 5, bridge = false }: { series: Series[]; label: string; xUnit: string; yUnit: string; gap?: number; bridge?: boolean } = $props();

  const INK = ['var(--text-primary)', 'var(--chart-cat-1)', 'var(--chart-cat-2)', 'var(--chart-cat-3)'];
  const DASH = ['', '7 4', '2 3', '10 3 2 3'];
  let w = $state(0), at = $state<number | null>(null);
  const W = $derived(w || 640), H = 230, M = { l: 44, r: 22, t: 12, b: 34 };
  const nice = (m: number) => { const p = 10 ** Math.floor(Math.log10(Math.max(m, 1))); return ([1, 2, 2.5, 5, 10].find((k) => k * p >= m) ?? 10) * p; };
  const xMax = $derived(Math.max(1, ...series.flatMap((s) => s.points.map((p) => p[0]))));
  const yMax = $derived(nice(Math.max(1, ...series.flatMap((s) => s.points.map((p) => p[1])))));
  const x = (v: number) => M.l + (v / xMax) * (W - M.l - M.r);
  const y = (v: number) => M.t + (1 - v / yMax) * (H - M.t - M.b);
  const pathOf = (p: Series['points']) => p.map(([a, b], i) => `${i && (bridge || a - p[i - 1][0] <= gap) ? 'L' : 'M'}${x(a).toFixed(1)},${y(b).toFixed(1)}`).join('');
  /** Where one was at a moment: between its readings, and nowhere once it is over. */
  function read(p: Series['points'], v: number): number | null {
    const i = p.findIndex((q) => q[0] >= v);
    if (i < 0) return null;
    if (!i) return p[0][1];
    const [a, b] = [p[i - 1], p[i]];
    if (!bridge && b[0] - a[0] > gap) return null;
    return a[1] + ((v - a[0]) / Math.max(1e-9, b[0] - a[0])) * (b[1] - a[1]);
  }
  const fig = (v: number | null) => (v == null ? '—' : `${v < 10 ? v.toFixed(1) : Math.round(v)} ${yUnit}`);
  const step = $derived([0.5, 1, 2, 5, 10, 15, 30, 60, 120, 240].find((s) => xMax / s <= 6) ?? 480);
  const ticks = $derived(Array.from({ length: Math.floor(xMax / step) + 1 }, (_, i) => i * step));
  function move(e: PointerEvent & { currentTarget: SVGSVGElement }) {
    const r = e.currentTarget.getBoundingClientRect();
    at = Math.max(0, Math.min(xMax, ((((e.clientX - r.left) / r.width) * W - M.l) / (W - M.l - M.r)) * xMax));
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') { at = null; return; }
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    at = Math.max(0, Math.min(xMax, (at ?? 0) + ((e.key === 'ArrowRight' ? 1 : -1) * xMax) / 40));
  }
</script>

<figure bind:clientWidth={w}>
  <figcaption>{label}<span>{at == null ? 'Hover, or use the arrow keys' : `${at < 10 ? at.toFixed(1) : Math.round(at)} ${xUnit}`}</span></figcaption>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} role="img" tabindex="0" aria-label={`${label}, for ${series.length} journeys. Arrow keys read a moment; the table above has the figures.`} onpointermove={move} onpointerleave={() => (at = null)} onkeydown={key}>
    {#each [0, 0.5, 1] as k (k)}<line x1={M.l} x2={W - M.r} y1={y(k * yMax)} y2={y(k * yMax)} class="grid" /><text x={M.l - 6} y={y(k * yMax) + 4} text-anchor="end">{+(k * yMax).toFixed(1)}</text>{/each}
    {#each ticks as t, i (i)}<text x={x(t)} y={H - M.b + 16} text-anchor={i === 0 ? 'start' : 'middle'}>{t}</text>{/each}
    <text x={W - M.r} y={H - 2} text-anchor="end">{xUnit}</text>
    {#each series as s (s.n)}
      <path d={pathOf(s.points)} stroke={INK[s.n - 1]} stroke-dasharray={DASH[s.n - 1]} />
      {#if s.points.length}{@const end = s.points.at(-1)!}<text class="end" x={x(end[0]) + 5} y={y(end[1]) + 4}>{s.n}</text>{/if}
    {/each}
    {#if at != null}
      <line x1={x(at)} x2={x(at)} y1={M.t} y2={H - M.b} class="hair" />
      {#each series as s (s.n)}{@const v = read(s.points, at)}{#if v != null}<circle cx={x(at)} cy={y(v)} r="5" fill={INK[s.n - 1]} />{/if}{/each}
    {/if}
  </svg>
  <ul>
    {#each series as s (s.n)}
      <li><svg width="30" height="10" aria-hidden="true"><line x1="0" x2="30" y1="5" y2="5" stroke={INK[s.n - 1]} stroke-width="2.5" stroke-dasharray={DASH[s.n - 1]} /></svg>{s.n}. {s.name}{#if at != null}<b>{fig(read(s.points, at))}</b>{/if}</li>
    {/each}
  </ul>
</figure>

<style>
  figure {
    margin: 0 0 22px;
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
  text.end {
    font-weight: 700;
    fill: var(--text-primary);
  }
  path {
    fill: none;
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
    stroke: var(--bg);
    stroke-width: 2;
  }
  ul {
    list-style: none;
    margin: 4px 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 4px 20px;
    font-size: var(--fs-body-sm);
  }
  li {
    display: flex;
    align-items: center;
    gap: 7px;
    font-variant-numeric: tabular-nums;
  }
</style>
