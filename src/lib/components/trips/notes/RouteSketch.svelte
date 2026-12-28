<script lang="ts">
  // The plan sketched by hand on graph paper, for when there is no map (no
  // map token on this server, or the tiles will not load): every stop as a
  // numbered pencil dot where it really is (north up, the city kept in
  // shape), each day's walk between them as a wobbly pen line in that day's
  // colour, dashed when the leg has not been routed. Not a map — no streets,
  // no scale — and it says so in its caption. Labels read day·stop, as on the
  // real map, so colour is never the only code. v8: a proposal's preview is
  // pencilled over it as a ghost — a dashed ink line and hollow squares.
  import { inkLine, rng } from '$lib/landing/notes-ink';
  import type { MapDay } from '../TripMap.svelte';
  import { dayPaint } from '../line/trip-line';
  import { sketchPoints } from './notes';

  let { days, focus = null, ghost = [] }: { days: MapDay[]; focus?: string | null; ghost?: MapDay[] } = $props();

  // Drawn at the figure's own width, so labels stay their real size on a phone.
  let width = $state(640);
  const W = $derived(Math.max(300, Math.round(width) || 640));
  const H = $derived(Math.round(Math.min(380, Math.max(240, W * 0.56))));
  const PAD = 30;

  const sketch = $derived.by(() => {
    const shown = days.map((d, i) => ({ d, i })).filter(({ d }) => !focus || d.date === focus);
    const all = shown.flatMap(({ d }) => [...d.stops.map((s) => s.location), ...d.legs.flatMap((l) => [l.from, l.to])]);
    const ghostAll = ghost.flatMap((d) => [...d.stops.map((s) => s.location), ...d.legs.flatMap((l) => [l.from, l.to])]);
    const pts = sketchPoints([...all, ...ghostAll], W, H, PAD);
    let k = 0;
    const out = shown.map(({ d, i }) => {
      const stops = d.stops.map((s) => ({ ...s, p: pts[k++] }));
      const legs = d.legs.map((l, li) => {
        const a = pts[k++];
        const b = pts[k++];
        return { a, b, path: inkLine(rng(i * 97 + li * 13 + 1), a.x, a.y, b.x, b.y, 0.8, 0.04), routed: !!(l.line && l.line.length > 1) };
      });
      // Where a leg starts or ends at no numbered stop, it is the stay (or a meal held there): a small square.
      const near = (p: { x: number; y: number }) => stops.some((s) => Math.hypot(s.p.x - p.x, s.p.y - p.y) < 2);
      const ends = new Map<string, { x: number; y: number }>();
      for (const l of legs) for (const p of [l.a, l.b]) if (!near(p)) ends.set(`${p.x},${p.y}`, p);
      return { date: d.date, paint: dayPaint(i), dashed: i >= 5, n: i + 1, stops, legs, homes: [...ends.values()] };
    });
    const ghosts = ghost.map((d, gi) => ({
      key: `${d.date}:${gi}`,
      stops: d.stops.map((s) => ({ ...s, p: pts[k++] })),
      legs: d.legs.map((l, li) => {
        const a = pts[k++];
        const b = pts[k++];
        return inkLine(rng(gi * 61 + li * 17 + 5), a.x, a.y, b.x, b.y, 0.8, 0.04);
      }),
    }));
    return { days: out, ghosts };
  });
  // A name goes where it covers no other name and no dot; with no such place it is left off (the day's list has it).
  const labels = $derived.by(() => {
    const out = new Map<string, { x: number; y: number; left: boolean }>();
    if (!focus) return out;
    const stops = sketch.days.flatMap((d) => d.stops);
    const boxes = stops.map((s) => ({ id: s.id, x0: s.p.x - 10, x1: s.p.x + 10, y0: s.p.y - 10, y1: s.p.y + 10 }));
    for (const s of stops) {
      const w = s.title.length * 7;
      for (const [left, y] of [[false, -11], [false, 19], [true, -11], [true, 19]] as Array<[boolean, number]>) {
        const x0 = left ? s.p.x - 13 - w : s.p.x + 13;
        const box = { id: s.id, x0, x1: x0 + w, y0: s.p.y + y - 12, y1: s.p.y + y + 3 };
        if (box.x0 < 0 || box.x1 > W || box.y0 < 0 || box.y1 > H) continue;
        if (boxes.some((b) => b.id !== s.id && b.x0 < box.x1 && b.x1 > box.x0 && b.y0 < box.y1 && b.y1 > box.y0)) continue;
        boxes.push(box);
        out.set(s.id, { x: left ? -13 : 13, y, left });
        break;
      }
    }
    return out;
  });
  const count = $derived(sketch.days.reduce((s, d) => s + d.stops.length, 0) + sketch.ghosts.reduce((s, d) => s + d.stops.length, 0));
  const homes = $derived(sketch.days.some((d) => d.homes.length > 0));
</script>

{#if count}
  <figure class="sketch" bind:clientWidth={width}>
    <svg viewBox="0 0 {W} {H}" role="img" aria-label="A sketch of where the {count} stops are, north up. Each day has its own colour; the number in each is {focus ? 'its place in the day' : 'the day'}.">
      {#each sketch.days as d (d.date)}
        <g style:--day={d.paint}>
          {#each d.legs as l, li (li)}
            <path class="leg" class:unrouted={!l.routed || d.dashed} d={l.path} />
          {/each}
          {#each d.homes as h (`${h.x},${h.y}`)}<rect class="home" x={h.x - 5} y={h.y - 5} width="10" height="10" />{/each}
          {#each d.stops as s (s.id)}
            <g class="stop" transform="translate({s.p.x} {s.p.y})">
              <circle r="9" />
              <text y="4">{focus ? s.n : d.n}</text>
              {#if labels.has(s.id)}{@const l = labels.get(s.id)!}<text class="lab" class:left={l.left} x={l.x} y={l.y}>{s.title}</text>{/if}
            </g>
          {/each}
        </g>
      {/each}
      {#each sketch.ghosts as g (g.key)}
        <g class="ghost">
          {#each g.legs as path, li (li)}<path class="leg" d={path} />{/each}
          {#each g.stops as s (s.id)}
            <g class="stop" transform="translate({s.p.x} {s.p.y})">
              <rect x="-9" y="-9" width="18" height="18" />
              <text y="4">{s.n}</text>
              <text class="lab" class:left={s.p.x > W * 0.62} x={s.p.x > W * 0.62 ? -13 : 13} y="-9">{s.title}</text>
            </g>
          {/each}
        </g>
      {/each}
    </svg>
    <figcaption>A sketch, north up{homes ? '. The square is where the day starts' : ''}{sketch.ghosts.length ? '. The dashed line and hollow squares are the suggestion' : ''}.</figcaption>
  </figure>
{/if}

<style>
  .sketch {
    margin: 0;
    padding: 8px;
    background: var(--surface-card);
  }
  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }
  .leg {
    fill: none;
    stroke: var(--day);
    stroke-width: 2.5;
    stroke-linecap: round;
    opacity: 0.85;
  }
  .leg.unrouted {
    stroke-dasharray: 2 6;
  }
  .stop circle {
    fill: var(--surface-card);
    stroke: var(--day);
    stroke-width: 2;
  }
  .stop text {
    font-family: var(--font-mono);
    font-size: 12px;
    text-anchor: middle;
    fill: var(--text-primary);
  }
  .ghost .leg {
    stroke: var(--text-primary);
    stroke-width: 2.2;
    stroke-dasharray: 6 5;
    opacity: 0.9;
  }
  .ghost rect {
    fill: var(--surface-card);
    stroke: var(--text-primary);
    stroke-width: 2;
    stroke-dasharray: 3 2;
  }
  .home {
    fill: var(--day);
    opacity: 0.8;
  }
  .stop .lab.left {
    text-anchor: end;
  }
  .stop .lab {
    text-anchor: start;
    font-family: var(--font-body);
    font-size: 13px;
    paint-order: stroke;
    stroke: var(--surface-card);
    stroke-width: 4px;
    stroke-linejoin: round;
  }
  figcaption {
    margin-top: 6px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-note);
    line-height: var(--lh-note);
    color: var(--text-muted);
  }
</style>
