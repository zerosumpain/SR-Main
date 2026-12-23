<script lang="ts">
  // NightShift — the nightly run as a street, with the moon going over. Each phase is a
  // building, in the order the run takes them, and its lights are on while the run is in it.
  // The retired phase is still there, boarded up, because every night's record keeps its
  // place. Pick a phase and the moon moves there; Play walks the whole night.
  //
  // Phase names are buttons in HTML under their buildings, so they read on a phone.
  import { Tween } from 'svelte/motion';
  import { cubicInOut } from 'svelte/easing';
  import { noise } from '$lib/now/maths';
  import { still } from '../../../lib/motion';

  interface Phase { id: string; label: string; text: string; skipped?: boolean }
  let { phases, selected = $bindable(phases[0]?.id) }: { phases: Phase[]; selected?: string } = $props();

  const W = 1400, H = 430;
  const n = $derived(phases.length);
  const pos = (i: number) => ({ x: ((i + 0.5) / n) * W, y: 118 - 56 * Math.sin((((i + 0.5) / n) * Math.PI)) });
  const houses = $derived(phases.map((_, i) => {
    const wide = W / n, w = Math.min(150, wide - 14), tall = 130 + Math.round(noise(i, 9) * 110), x = i * wide + (wide - w) / 2;
    const cols = Math.max(2, Math.floor((w - 16) / 38)), rows = Math.floor((tall - 30) / 42);
    return { x, w, tall, panes: Array.from({ length: cols * rows }, (_, k) => ({ x: x + (w - cols * 38 + 16) / 2 + (k % cols) * 38, y: H - tall + 20 + Math.floor(k / cols) * 42 })) };
  }));
  const idx = $derived(Math.max(0, phases.findIndex((p) => p.id === selected)));
  const current = $derived(phases[idx]);

  const t = new Tween(0, { duration: 900, easing: cubicInOut });
  $effect(() => { t.set(idx, { duration: still() ? 0 : 900 }); });
  const moon = $derived(pos(t.current));

  let playing = $state(false);
  $effect(() => {
    if (!playing) return;
    const h = setInterval(() => {
      const next = idx + 1;
      if (next >= n) { playing = false; return; }
      selected = phases[next].id;
    }, 1700);
    return () => clearInterval(h);
  });
  function play() {
    if (playing) { playing = false; return; }
    if (idx >= n - 1) selected = phases[0].id;
    playing = !still();
  }
  const stars = Array.from({ length: 30 }, (_, i) => ({ x: Math.round(noise(i, 1) * W), y: Math.round(16 + noise(i, 2) * 190), r: 4 + (i % 3) * 2, d: (i % 7) * 0.4 }));
</script>

<div class="night">
  <svg viewBox="0 0 {W} {H}" aria-hidden="true">
    <rect width={W} height={H} fill="var(--c-deep)" />
    {#each stars as s, i (i)}<path d="M{s.x} {s.y - s.r}l{s.r} {s.r}l{-s.r} {s.r}l{-s.r} {-s.r}Z" class="star" style="animation-delay: {s.d}s" />{/each}
    <g transform="translate({moon.x} {moon.y})"><circle r="46" fill="var(--c-cream)" /><circle cx="20" cy="-14" r="38" fill="var(--c-deep)" /></g>
    {#each houses as b, i (i)}
      <g class="house" class:past={i < idx} class:on={i === idx} class:shut={phases[i].skipped}>
        <rect x={b.x} y={H - b.tall} width={b.w} height={b.tall} fill="var(--c-ink)" />
        {#if i % 3 === 1}<path d="M{b.x} {H - b.tall + 1}l{b.w / 2} -34l{b.w / 2} 34Z" fill="var(--c-ink)" />{/if}
        {#each b.panes as p, k (k)}<rect class="pane" x={p.x} y={p.y} width="22" height="26" />{/each}
        {#if phases[i].skipped}<path d="M{b.x + 14} {H - b.tall + 22}l{b.w - 28} {b.tall - 56}m0 {56 - b.tall}l{28 - b.w} {b.tall - 56}" stroke="var(--c-pale)" stroke-width="12" />{/if}
      </g>
    {/each}
  </svg>
  <ol class="phases" style="--n:{n}">
    {#each phases as p, i (p.id)}
      <li><button aria-pressed={i === idx} class:shut={p.skipped} onclick={() => { playing = false; selected = p.id; }}><b>{i + 1}</b><span>{p.label}</span></button></li>
    {/each}
  </ol>
  <div class="tell">
    <p class="say" aria-live="polite"><b>{current?.label}{current?.skipped ? ', retired' : ''}.</b> {current?.text}</p>
    <button class="er-btn" onclick={play} aria-pressed={playing}>{playing ? 'Pause' : 'Play the night'}</button>
  </div>
</div>

<style>
  .night > svg { display: block; width: calc(100% + 2 * var(--gutter)); margin-inline: calc(-1 * var(--gutter)); }
  .star { fill: var(--c-cream); animation: twinkle 3s ease-in-out infinite alternate; }
  @keyframes twinkle { to { opacity: 0.25; } }
  .pane { fill: var(--c-petrol); transition: fill 0.4s; }
  .past .pane { fill: var(--c-burnt); }
  .on .pane { fill: var(--c-orange); }
  .shut .pane { fill: var(--c-ink); }
  .phases { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 0; margin-inline: calc(-1 * var(--gutter)); }
  .phases button { width: 100%; height: 100%; display: grid; gap: 6px; align-content: start; justify-items: center; padding: 14px 6px 16px; border: 0; background: none; color: inherit; cursor: pointer; font: inherit; font-size: var(--fs-body-sm); font-weight: 600; line-height: 1.2; text-align: center; }
  .phases span, .tell b { display: inline-block; }
  .phases span::first-letter { text-transform: uppercase; }
  .phases b { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-sm); line-height: 0.9; letter-spacing: var(--tracking-title); }
  .phases button:hover { background: var(--c-deep); }
  .phases button[aria-pressed='true'] { background: var(--c-orange); color: var(--c-ink); }
  .phases .shut { text-decoration: line-through; }
  .tell { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 18px 48px; margin-top: 28px; min-height: 6em; }
  .tell .say { flex: 1 1 380px; }
  .tell b::first-letter { text-transform: uppercase; }
  @container (max-width: 700px) { .phases { display: flex; flex-wrap: wrap; margin: 14px 0 0; gap: 6px; } .phases button { display: flex; align-items: center; min-height: 44px; padding: 4px 12px; border: 2px solid var(--p-line); } .phases b { font-size: var(--fs-body-lg); } }
</style>
