<script lang="ts">
  // ThoughtClock — the think loop's schedule as a twenty-four hour dial. The pale part is the
  // day it is awake for; each tick on the rim is one thinking slot. The numbered markers are the real
  // next questions, computed by the same clock the loop uses (facts.daydream.upcoming), and
  // the hand sweeps round to the first of them when the dial comes into view.
  //
  // Pick a marker, on the dial or in the list, to read that slot's question. A slot that falls
  // outside waking hours stands in the dark part: the clock still reaches it, but it passes unasked.
  import { untrack } from 'svelte';
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';
  import { inView } from '../../../lib/motion';
  import { still } from '../../../lib/motion';

  interface Slot { at: string; channel: string; outcome: string }
  interface Props {
    upcoming: Slot[];
    channelLabel: Map<string, string>;
    outcomeLabel: Map<string, string>;
    cadence: number;
    activeHours: { start: number; end: number };
  }
  let { upcoming, channelLabel, outcomeLabel, cadence, activeHours }: Props = $props();

  const CX = 260, CY = 260, R = 200;
  const hourOf = (iso: string) => {
    const parts = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: 'numeric', hourCycle: 'h23', timeZone: 'Europe/London' }).formatToParts(new Date(iso));
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0), m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
    return h + m / 60;
  };
  const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
  const deg = (h: number) => (h / 24) * 360;
  const pt = (r: number, a: number) => ({ x: CX + r * Math.sin((a * Math.PI) / 180), y: CY - r * Math.cos((a * Math.PI) / 180) });
  const awake = (h: number) => h >= activeHours.start && h < activeHours.end;

  const arcPath = $derived.by(() => {
    const a0 = deg(activeHours.start), a1 = deg(activeHours.end), r = R + 44;
    const p0 = pt(r, a0), p1 = pt(r, a1);
    return `M${CX} ${CY}L${p0.x.toFixed(1)} ${p0.y.toFixed(1)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}Z`;
  });
  const ticks = $derived(Array.from({ length: Math.round((24 * 60) / cadence) }, (_, i) => (i * cadence) / 60));
  const marks = $derived(upcoming.map((u, i) => ({ ...u, i, h: hourOf(u.at), awake: awake(hourOf(u.at)) })));

  let pick = $state(0);
  const cur = $derived(marks[pick]);

  // The hand: a tween in degrees, sent to the picked slot. It starts at midnight and sweeps
  // round the first time the dial is seen.
  const hand = new Tween(0, { duration: 1600, easing: cubicOut });
  let seen = $state(false);
  // Clocks only go forward: a later pick that is earlier in the day goes round again.
  $effect(() => {
    if (!seen || !cur) return;
    const now = untrack(() => hand.target);
    let t = deg(cur.h);
    while (t < now - 0.01) t += 360;
    hand.set(t, { duration: still() ? 0 : 1600 });
  });
  function watch(el: Element) {
    if (still()) { seen = true; hand.set(cur ? deg(cur.h) : 0, { duration: 0 }); return; }
    return inView(el, () => { seen = true; }, { amount: 0.4 });
  }
</script>

<div class="tc">
  <svg viewBox="0 0 520 520" {@attach watch} role="img"
    aria-label="A twenty-four hour clock. It thinks from {activeHours.start}:00 to {activeHours.end}:00, once every {cadence} minutes. The next question is {cur ? `${channelLabel.get(cur.channel)} towards ${outcomeLabel.get(cur.outcome)} at ${time(cur.at)}` : 'unknown'}.">
    <circle class="face" cx={CX} cy={CY} r={R + 44} />
    <path class="wake" d={arcPath} />
    {#each ticks as h}
      {@const a = pt(R + 26, deg(h))}{@const b = pt(R + 44, deg(h))}
      <line class="tick" class:on={awake(h)} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
    {/each}
    {#each [0, 3, 6, 9, 12, 15, 18, 21] as h}
      {@const p = pt(R - 62, deg(h))}
      <text class="hr" class:night={!awake(h)} x={p.x} y={p.y + 8} text-anchor="middle">{String(h).padStart(2, '0')}</text>
    {/each}

    <g class="hand" style="transform: rotate({hand.current}deg)">
      <path d="M{CX - 9} {CY + 44}H{CX + 9}V{CY - R + 52}H{CX - 9}Z" />
    </g>
    <circle class="pin" cx={CX} cy={CY} r="20" />

    {#each marks as m (m.at)}
      {@const p = pt(R - 6, deg(m.h))}
      <g class="mark" class:on={m.i === pick} class:asleep={!m.awake} role="button" tabindex="0"
        aria-label="{time(m.at)}: {channelLabel.get(m.channel)} towards {outcomeLabel.get(m.outcome)}{m.awake ? '' : ', outside waking hours'}"
        onclick={() => (pick = m.i)} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick = m.i; } }}>
        <circle cx={p.x} cy={p.y} r="19" />
        <text x={p.x} y={p.y + 6} text-anchor="middle">{m.i + 1}</text>
      </g>
    {/each}
  </svg>

  <div class="tc-side">
    {#if cur}
      <div class="now" aria-live="polite">
        <p class="label">{pick === 0 ? 'Next question' : `Question ${pick + 1} from now`}, {time(cur.at)}</p>
        <p class="n-q"><b>{channelLabel.get(cur.channel)}</b> <svg viewBox="0 0 100 80" role="img" aria-label="towards"><path d="M0 26H54V0L100 40L54 80V54H0Z" /></svg> <b>{outcomeLabel.get(cur.outcome)}</b></p>
        <p class="say">{cur.awake ? 'It starts from this part of my life, looking for this kind of thing.' : 'Outside waking hours, so this slot passes unasked.'}</p>
      </div>
    {/if}
    <ol class="list">
      {#each marks as m (m.at)}
        <li><button class:on={m.i === pick} class:asleep={!m.awake} onclick={() => (pick = m.i)}>
          <span class="l-n">{m.i + 1}</span><time>{time(m.at)}</time><span class="l-q">{channelLabel.get(m.channel)}, {outcomeLabel.get(m.outcome)?.toLowerCase()}</span>
        </button></li>
      {/each}
    </ol>
  </div>
</div>

<style>
  .tc { display: flex; flex-wrap: wrap; align-items: center; gap: 32px clamp(32px, 5cqi, 88px); }
  .tc > svg { flex: 1 1 380px; min-width: 0; max-width: 640px; height: auto; margin: 0 auto; }
  .tc-side { flex: 1.1 1 380px; min-width: 0; display: grid; gap: 28px; }
  @container (max-width: 480px) { .tc > svg, .tc-side { flex-basis: 100%; } }
  .face { fill: var(--c-ink); }
  .wake { fill: var(--c-pale); }
  .tick { stroke: var(--c-petrol); stroke-width: 5; }
  .tick.on { stroke: var(--c-ink); }
  .hr { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: 24px; letter-spacing: -0.03em; fill: var(--c-ink); }
  .hr.night { fill: var(--c-cream); }
  .hand { transform-origin: 260px 260px; transform-box: view-box; }
  .hand path { fill: var(--c-ink); }
  .pin { fill: var(--c-orange); }
  .mark { cursor: pointer; outline: none; }
  .mark circle { fill: var(--c-ink); transition: fill 0.25s, transform 0.3s var(--er-ease); transform-box: fill-box; transform-origin: center; }
  .mark text { font-family: var(--font-display); font-size: 20px; font-weight: var(--font-display-weight); fill: var(--c-cream); text-anchor: middle; pointer-events: none; }
  .mark.asleep circle { fill: var(--c-petrol); }
  .mark:hover circle { transform: scale(1.15); }
  .mark.on circle { fill: var(--c-orange); transform: scale(1.4); }
  .mark.on text { fill: var(--c-ink); }
  .mark:focus-visible circle { stroke: var(--c-paper); stroke-width: 6; }

  .now { display: grid; gap: 12px; }
  .n-q { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(2.25rem, 5cqi, 5rem); line-height: 0.95; letter-spacing: var(--tracking-title); text-transform: uppercase; }
  .n-q svg { width: 0.72em; height: 0.56em; fill: var(--p-mark); }
  .list { list-style: none; margin: 0; padding: 0; border-bottom: 2px solid var(--p-line); }
  .list button { width: 100%; min-height: 44px; display: grid; grid-template-columns: 26px 56px minmax(0, 1fr); gap: 10px; align-items: center; text-align: left; background: none; border: 0; border-top: 2px solid var(--p-line); padding: 6px 10px; cursor: pointer; color: inherit; font: inherit; font-size: var(--fs-body); }
  .list button:hover { background: var(--wash); }
  .list button.on { background: var(--p-text); color: var(--p-ground); }
  .list time, .l-n { font-family: var(--font-mono); font-size: var(--fs-label); }
</style>
