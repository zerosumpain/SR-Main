<script lang="ts">
  // HeartbeatClock — the scheduler's registry as a day. Each activity is one ring of a
  // twenty-four hour dial, bright across the hours it may run and with a tick for every time
  // its cadence comes round. The ledger beside it is the same list in words; pointing at a row
  // lights its ring.
  //
  // Cadences and windows are read from the heartbeat registry (facts.build.activities).
  import { every } from '../../../lib/format';

  interface Act { name: string; cadenceMinutes: number; window: string | null; what: string }
  let { acts }: { acts: Act[] } = $props();

  const C = 200, R0 = 62, OUT = 200;
  const step = $derived((OUT - 6 - R0) / Math.max(1, acts.length));
  let hot = $state<string | null>(null);

  const hours = (w: string | null): [number, number] => {
    const m = w?.match(/(\d+)\D+(\d+)/);
    return m ? [Number(m[1]), Number(m[2])] : [0, 24];
  };
  const pt = (h: number, r: number) => {
    const a = (h / 24) * 2 * Math.PI - Math.PI / 2;
    return { x: C + r * Math.cos(a), y: C + r * Math.sin(a) };
  };
  function arc(r: number, [a, b]: [number, number]) {
    const span = ((b - a + 24) % 24) || 24;
    if (span >= 24) return `M ${C} ${C - r} A ${r} ${r} 0 1 1 ${C - 0.01} ${C - r}`;
    const s = pt(a, r), e = pt(a + span, r);
    return `M ${s.x} ${s.y} A ${r} ${r} 0 ${span > 12 ? 1 : 0} 1 ${e.x} ${e.y}`;
  }
  function ticks(r: number, w: [number, number], cadence: number) {
    const per = cadence / 60;
    if (per <= 0 || 24 / per > 48) return [];
    const span = ((w[1] - w[0] + 24) % 24) || 24;
    const out: Array<{ x: number; y: number }> = [];
    for (let h = 0; h < span; h += per) out.push(pt(w[0] + h, r));
    return out;
  }
</script>

<div class="hb">
  <svg viewBox="0 0 400 400" role="img" aria-label="A twenty-four hour dial, midnight at the top, with one ring per scheduled activity">
    <circle cx={C} cy={C} r={OUT} fill="var(--c-ink)" />
    {#each acts as a, i (a.name)}
      {@const r = R0 + (i + 0.5) * step}
      <g class="ring" class:hot={hot === a.name} class:cool={hot && hot !== a.name} style="stroke-width: {step - 3}">
        <circle class="track" cx={C} cy={C} {r} /><path class="span" d={arc(r, hours(a.window))} />
        {#each ticks(r, hours(a.window), a.cadenceMinutes) as t, k (k)}<circle class="tick" cx={t.x} cy={t.y} r={Math.min(2.6, step / 4)} />{/each}
      </g>
    {/each}
    {#each [0, 6, 12, 18] as h (h)}{@const p = pt(h, R0 - 14)}<text x={p.x} y={p.y + 6}>{String(h).padStart(2, '0')}</text>{/each}
  </svg>

  <ul>
    {#each acts as a (a.name)}
      <li>
        <button class:hot={hot === a.name} onpointerenter={() => (hot = a.name)} onpointerleave={() => (hot = null)} onfocus={() => (hot = a.name)} onblur={() => (hot = null)} onclick={() => (hot = hot === a.name ? null : a.name)}>
          <b>{a.what}</b><span>{every(a.cadenceMinutes)}{a.window ? `, ${a.window}` : ''}</span><code>{a.name}</code>
        </button>
      </li>
    {/each}
  </ul>
</div>

<style>
  .hb { display: flex; flex-wrap: wrap; align-items: center; gap: 32px clamp(32px, 5cqi, 88px); }
  svg { display: block; flex: 1 1 400px; min-width: 0; max-width: 680px; margin: 0 auto; }
  .track { fill: none; stroke: var(--c-deep); }
  .span { fill: none; stroke: var(--c-pale); transition: opacity 0.3s, stroke 0.3s; }
  .tick { fill: var(--c-ink); }
  .cool .span { opacity: 0.3; }
  .hot .span { stroke: var(--c-orange); }
  text { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: 17px; letter-spacing: -0.03em; text-anchor: middle; fill: var(--c-cream); }
  ul { flex: 1.2 1 420px; min-width: 0; list-style: none; margin: 0; padding: 0; border-bottom: 2px solid var(--p-line); }
  button { width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 18px; align-items: baseline; padding: 10px; border: 0; border-top: 2px solid var(--p-line); background: none; color: inherit; text-align: left; cursor: pointer; font: inherit; font-size: var(--fs-body); line-height: 1.35; }
  button.hot { background: var(--p-text); color: var(--p-ground); }
  b { font-weight: 600; }
  code { grid-column: 1 / -1; font-family: var(--font-mono); font-size: var(--fs-label); }
  @container (max-width: 480px) { svg, ul { flex-basis: 100%; } button { grid-template-columns: minmax(0, 1fr); } }
</style>
