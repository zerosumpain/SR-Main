<script lang="ts">
  // The end of Biscuit Raid: every mouse on its jar, fullest first, the
  // winner biggest. Leaves the foot of the stage clear for the TV's buttons.
  import { hostLine } from '$lib/games/kelly';
  import type { ScreenRoom } from '$lib/games/biscuit-raid';
  import RaidJar from './RaidJar.svelte';
  import RaidMouse from './RaidMouse.svelte';
  import { crumbs } from './mice';

  let { room }: { room: ScreenRoom } = $props();

  const seed = $derived([...room.id].reduce((k, c) => k + c.charCodeAt(0), 0));
  const finishLine = $derived.by(() => {
    if (room.winnerIds.length > 1) return hostLine('draw', seed);
    if (!room.winnerIds.length) return hostLine('nobody', seed);
    const best = [...(room.standings ?? [])].sort((a, b) => b.bestNight - a.bestNight)[0];
    return `The best haul in one night was ${best.name}’s: ${crumbs(best.bestNight)}.`;
  });
  const seatOf = (id: string) => room.players.find((p) => p.id === id)?.seat ?? 0;
  const bestScore = $derived(Math.max(1, room.standings?.[0]?.score ?? 1));
</script>

<div class="raid-finish">
  <p class="raid-finish-line">{finishLine}</p>
  <ol class="raid-places">
    {#each room.standings ?? [] as s, i (s.id)}
      <li class="raid-place" class:raid-place-win={room.winnerIds.includes(s.id)} style:--i={i}>
        <span class="raid-place-mouse"><RaidMouse seat={seatOf(s.id)} mood={room.winnerIds.includes(s.id) ? 'calm' : 'asleep'} /></span>
        <span class="raid-place-jar"><RaidJar level={s.score / bestScore} /><b>{s.score}</b></span>
        <span class="raid-place-name">{s.name}</span>
        <span class="raid-place-note">Best night {s.bestNight}</span>
        <span class="raid-place-note">{s.caught ? `Caught ${s.caught === 1 ? 'once' : s.caught === 2 ? 'twice' : `${s.caught} times`}` : 'Never caught'}</span>
      </li>
    {/each}
  </ol>
</div>

<style>
  b {
    font-weight: inherit;
  }
  /* The finish: jars in order, the winner's mouse tallest. */
  .raid-finish {
    position: absolute;
    inset: 6.4cqw 3cqw 9cqw;
    display: flex;
    flex-direction: column;
  }
  .raid-finish-line {
    margin: 0;
    font-size: 2.2cqw;
    color: #e6dcc6;
  }
  .raid-places {
    flex: 1;
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    justify-content: center;
    align-items: flex-end;
    gap: 1cqw;
  }
  .raid-place {
    flex: 0 1 12cqw;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    animation: raid-rise 620ms ease-out both;
    animation-delay: calc((7 - var(--i)) * 160ms);
  }
  .raid-place-mouse {
    width: 7cqw;
    margin-bottom: -1.6cqw;
  }
  .raid-place-jar {
    position: relative;
    width: 9cqw;
    z-index: 1;
  }
  .raid-place-jar b {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 1.1cqw;
    font-family: var(--font-display);
    font-size: 2.7cqw;
    line-height: 1;
    text-align: center;
    font-variant-numeric: tabular-nums;
    color: var(--raid-ink);
    -webkit-text-stroke: 0.5cqw var(--raid-cream);
    paint-order: stroke fill;
  }
  .raid-place-jar b {
    bottom: 2cqw;
    font-size: 3.4cqw;
  }
  .raid-place-win {
    flex-basis: 16cqw;
  }
  .raid-place-win .raid-place-mouse {
    width: 12cqw;
    margin-bottom: -2.4cqw;
    animation: raid-tiptoe 700ms ease-in-out infinite;
  }
  .raid-place-win .raid-place-jar {
    width: 13cqw;
  }
  .raid-place-win .raid-place-jar b {
    bottom: 3cqw;
    font-size: 5cqw;
  }
  .raid-place-name {
    max-width: 100%;
    margin-top: 0.6cqw;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 2cqw;
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .raid-place-win .raid-place-name {
    color: var(--raid-gold);
  }
  .raid-place-note {
    font-size: 1.25cqw;
    line-height: 1.4;
    white-space: nowrap;
    color: #cfc8d4;
  }
  @keyframes raid-tiptoe {
    0%,
    100% {
      transform: translate(0, 0) rotate(-4deg);
    }
    50% {
      transform: translate(0.4cqw, -0.7cqw) rotate(4deg);
    }
  }
  @keyframes raid-rise {
    from {
      opacity: 0;
      transform: translateY(6cqw);
    }
  }
</style>
