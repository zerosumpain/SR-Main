<script lang="ts">
  // IdeaRivers — every channel that can file a backlog idea, drawn as a pipe falling into
  // one queue. The point is the shape: many ways in, exactly one way through.
  //
  // The channel names are HTML, so they stay legible on a phone; the drawing beneath carries
  // no text at all. Picking a channel follows its pipe and names it. Ideas travel the pipes
  // while the drawing is on screen, unless the reader has asked for reduced motion.
  import { onMount } from 'svelte';
  import { inView } from '../../../lib/motion';
  import { still } from '../../../lib/motion';

  interface Props {
    sources: Array<{ id: string; label: string }>;
    /** Optional sentence under the picked channel. */
    note?: (id: string) => string;
  }
  let { sources, note }: Props = $props();

  const W = 1200, H = 380;
  const QX = W / 2, QY = 290;
  const n = $derived(sources.length);
  const x = (i: number) => ((i + 0.5) / n) * W;
  const path = (i: number) => {
    const sx = x(i), off = (i - (n - 1) / 2) * 17;
    return `M${sx} 0C${sx} ${H * 0.42} ${QX + off} ${H * 0.28} ${QX + off} ${QY - 30}`;
  };

  let picked = $state<string | null>(null);
  let svg: SVGSVGElement | undefined = $state();
  let moving = $state(false);
  onMount(() => {
    if (still() || !svg) return;
    moving = true;
    return inView(svg, () => { svg?.unpauseAnimations(); return () => svg?.pauseAnimations(); }, { amount: 0 });
  });
</script>

<div class="rivers" class:focused={!!picked} style="--n:{n}">
  <div class="tops" role="group" aria-label="Where ideas come from">
    {#each sources as s (s.id)}
      <button aria-pressed={picked === s.id} onclick={() => (picked = picked === s.id ? null : s.id)} onpointerenter={() => (picked = s.id)}>{s.label}</button>
    {/each}
  </div>

  <svg bind:this={svg} viewBox="0 0 {W} {H}" aria-hidden="true">
    {#each sources as s, i (s.id)}<path class="pipe" class:on={picked === s.id} d={path(i)} />{/each}
    {#if moving}
      {#each sources as s, i (s.id)}
        <path class="idea" class:on={picked === s.id} d="M-9 -7H5L9 -3V7H-9Z">
          <animateMotion dur="{3.2 + (i % 3) * 0.5}s" begin="{-(i * 0.7)}s" repeatCount="indefinite" path={path(i)} />
        </path>
      {/each}
    {/if}
    <path d="M{QX - n * 9} {QY - 40}H{QX + n * 9}V{QY + 6}H{QX - n * 9}Z" fill="var(--c-ink)" />
    {#each Array(5) as _, i (i)}<rect x={QX - 78 + (i % 2) * 8} y={QY + 14 + i * 11} width="150" height="8" fill="var(--c-paper)" />{/each}
    <path d="M{QX - 110} {QY + 20}H{QX - 92}V{H - 16}H{QX + 92}V{QY + 20}H{QX + 110}V{H}H{QX - 110}Z" fill="var(--c-ink)" />
  </svg>

  <p class="say" aria-live="polite">
    {#if picked}
      {@const s = sources.find((x) => x.id === picked)}
      <b>{s?.label}.</b>{note ? ` ${note(picked)}` : ''}
    {:else}
      {n} ways in, one queue. Pick a pipe to follow it.
    {/if}
  </p>
</div>

<style>
  .tops { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 0; align-items: end; }
  .tops button { min-height: 72px; display: flex; align-items: flex-end; justify-content: center; padding: 6px 3px 8px; border: 0; background: none; color: inherit; cursor: pointer; font: inherit; font-size: var(--fs-body-sm); font-weight: 600; line-height: 1.15; text-align: center; overflow-wrap: anywhere; }
  .tops button:hover, .tops button[aria-pressed='true'] { background: var(--c-ink); color: var(--c-cream); }
  svg { display: block; width: 100%; }
  .pipe { fill: none; stroke: var(--c-ink); stroke-width: 15; transition: stroke 0.25s, opacity 0.25s; }
  .focused .pipe:not(.on) { opacity: 0.3; }
  .idea { fill: var(--c-paper); }
  .focused .idea:not(.on) { opacity: 0.3; }
  .rivers .say { margin-top: 24px; min-height: 3em; }
  @container (max-width: 820px) {
    /* Too many pipes to name across a phone, so the names stand in a block above them. */
    .tops { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 18px; }
    .tops button { min-height: 44px; align-items: center; padding: 6px 12px; border: 2px solid var(--c-ink); }
  }
</style>
