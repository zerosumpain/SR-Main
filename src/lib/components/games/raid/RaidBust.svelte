<script lang="ts">
  // The same trouble twice: it leaps the length of the shelf, shouts, and the
  // night's crumbs go everywhere. Each danger arrives in its own way.
  import type { Danger } from '$lib/games/biscuit-raid';
  import RaidThing from './RaidThing.svelte';

  let { danger }: { danger: Danger } = $props();

  const CRIES: Record<Danger, string> = { cat: 'Miaow!', trap: 'Snap!', broom: 'Shoo!', torch: 'Who’s there?', creak: 'Creeeak!' };

  // The shower of crumbs when a night is lost: fixed paths, so nothing is worked out per frame.
  const SHOWER = Array.from({ length: 22 }, (_, i) => ({
    left: 4 + ((i * 37) % 60),
    dx: ((i * 53) % 24) - 12,
    turn: ((i * 97) % 700) - 350,
    delay: 500 + ((i * 131) % 600),
    size: 0.7 + ((i * 29) % 10) / 10,
  }));
</script>

<div class="raid-disaster raid-disaster-{danger}" aria-hidden="true">
  <span class="raid-flash"></span>
  <span class="raid-monster"><RaidThing thing={danger} /></span>
  {#each SHOWER as s, i (i)}
    <i class="raid-crumb" style:left="{s.left}cqw" style:width="{s.size}cqw" style:height="{s.size}cqw" style:--dx="{s.dx}cqw" style:--turn="{s.turn}deg" style:animation-delay="{s.delay}ms"></i>
  {/each}
  <span class="raid-cry">{CRIES[danger]}</span>
</div>

<style>
  /* A night lost. */
  .raid-disaster {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    z-index: 5;
  }
  .raid-flash {
    position: absolute;
    inset: 0;
    background: var(--raid-alarm);
    animation: raid-flash 900ms ease-out 450ms both;
  }
  .raid-disaster-torch .raid-flash {
    background: #fff3a8;
    animation-duration: 2s;
  }
  .raid-monster {
    position: absolute;
    left: 24cqw;
    top: 6cqw;
    width: 31cqw;
    animation: raid-pounce 5s ease-in-out 350ms both;
  }
  .raid-disaster-trap .raid-monster {
    animation-name: raid-clamp;
  }
  .raid-disaster-broom .raid-monster {
    animation-name: raid-sweep;
  }
  .raid-cry {
    position: absolute;
    left: 0;
    width: 66cqw;
    top: 32cqw;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 9.5cqw;
    line-height: 1;
    letter-spacing: -0.02em;
    text-align: center;
    white-space: nowrap;
    color: var(--raid-gold);
    -webkit-text-stroke: 1.4cqw var(--raid-ink);
    paint-order: stroke fill;
    animation: raid-cry 4.6s ease-out 700ms both;
  }
  .raid-crumb {
    position: absolute;
    top: 30cqw;
    border-radius: 2px;
    background: #e3a94f;
    animation: raid-scatter 1.7s cubic-bezier(0.2, 0.6, 0.6, 1) both;
  }
  @keyframes raid-flash {
    0% {
      opacity: 0;
    }
    15% {
      opacity: 0.85;
    }
    100% {
      opacity: 0;
    }
  }
  /* Each danger in its own way: the cat and the rest leap in, the trap slams, the broom goes right along the shelf. */
  @keyframes raid-pounce {
    0% {
      opacity: 0;
      transform: translate(46cqw, 14cqw) scale(0.4);
    }
    9% {
      opacity: 1;
      transform: translate(0, 0) scale(1.15) rotate(-8deg);
    }
    14%,
    76% {
      opacity: 1;
      transform: none;
    }
    92%,
    100% {
      opacity: 0;
      transform: translateY(40cqw);
    }
  }
  @keyframes raid-clamp {
    0% {
      opacity: 0;
      transform: translateY(-50cqw);
    }
    7% {
      opacity: 1;
      transform: scale(1.3, 0.55);
    }
    12% {
      transform: scale(0.92, 1.15);
    }
    17%,
    76% {
      opacity: 1;
      transform: none;
    }
    92%,
    100% {
      opacity: 0;
      transform: translateY(40cqw);
    }
  }
  @keyframes raid-sweep {
    0% {
      opacity: 1;
      transform: translate(74cqw, 0) rotate(20deg);
    }
    12% {
      transform: translate(-22cqw, 2cqw) rotate(-30deg);
    }
    24% {
      transform: translate(22cqw, 0) rotate(25deg);
    }
    36% {
      transform: translate(-22cqw, 2cqw) rotate(-30deg);
    }
    50%,
    76% {
      opacity: 1;
      transform: none;
    }
    92%,
    100% {
      opacity: 0;
      transform: translateY(46cqw);
    }
  }
  @keyframes raid-cry {
    0% {
      opacity: 0;
      transform: scale(0.2) rotate(-20deg);
    }
    8% {
      opacity: 1;
      transform: scale(1.25) rotate(-6deg);
    }
    14%,
    84% {
      opacity: 1;
      transform: rotate(-6deg);
    }
    100% {
      opacity: 0;
      transform: rotate(-6deg) scale(0.9);
    }
  }
  @keyframes raid-scatter {
    0% {
      opacity: 0;
      transform: none;
    }
    10% {
      opacity: 1;
    }
    45% {
      transform: translate(calc(var(--dx) * 0.6), -16cqw) rotate(calc(var(--turn) * 0.5));
    }
    100% {
      opacity: 1;
      transform: translate(var(--dx), 30cqw) rotate(var(--turn));
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .raid-flash,
    .raid-crumb {
      display: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .raid-cry {
      transform: rotate(-6deg);
    }
  }
</style>
