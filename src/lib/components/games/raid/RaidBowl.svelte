<script lang="ts">
  // What is under the bowl. The upturned bowl rattles while they creep, then
  // is flung off whatever `latest` turned out to be (or, at dawn, what `next`
  // would have been). It is told neither until it may show it.
  import type { Card, Phase } from '$lib/games/biscuit-raid';
  import RaidThing from './RaidThing.svelte';

  let { phase, latest, next }: { phase: Phase; latest: Card | null; next: Card | null } = $props();
  const up = $derived(!!latest || phase === 'dawn');
</script>

<section class="raid-stage">
  {#if latest}
    {#key latest.id}
      <span
        class="raid-thing"
        class:raid-thing-scare={latest.kind === 'danger' && phase === 'reveal'}
        class:raid-thing-out={phase === 'bust'}
      >
        <RaidThing thing={latest.thing} />
      </span>
    {/key}
  {:else if next}
    <span class="raid-thing raid-thing-next"><RaidThing thing={next.thing} /></span>
  {/if}
  {#key up}
    <span class="raid-bowl" class:raid-bowl-up={up} class:raid-bowl-rattle={phase === 'creep'} aria-hidden="true">
      <svg viewBox="0 0 200 130">
        <path class="raid-bowl-foot" d="M72 14 H128 L122 2 H78 Z" />
        <path class="raid-bowl-body" d="M10 118 C10 60 44 12 100 12 C156 12 190 60 190 118 Z" />
        <path class="raid-bowl-band" d="M17 86 C40 94 160 94 183 86 L187 100 C160 108 40 108 13 100 Z" />
        <rect class="raid-bowl-body" x="2" y="112" width="196" height="14" rx="7" />
        <path class="raid-bowl-shine" d="M44 66 C52 44 66 32 82 28" />
      </svg>
      {#if phase === 'creep'}<i class="raid-query">?</i>{/if}
    </span>
  {/key}
</section>

<style>
  /* Under the bowl. */
  .raid-stage {
    position: absolute;
    right: 2cqw;
    top: 15.6cqw;
    width: 32cqw;
    height: 21.4cqw;
  }
  .raid-thing {
    position: absolute;
    left: 50%;
    bottom: 0;
    width: 15.5cqw;
    margin-left: -7.75cqw;
    transform-origin: 50% 100%;
    animation: raid-tada 560ms ease-out 220ms both;
  }
  .raid-thing-scare {
    animation: raid-lunge 1.1s ease-out 220ms both;
  }
  .raid-thing-out {
    animation: raid-gone 300ms ease-in 500ms both;
  }
  .raid-thing-next {
    animation-delay: 1.3s;
  }
  .raid-bowl {
    position: absolute;
    left: 50%;
    bottom: -0.4cqw;
    width: 24cqw;
    margin-left: -12cqw;
    transform-origin: 90% 100%;
    animation: raid-settle 320ms ease-out both;
  }
  .raid-bowl svg {
    display: block;
    width: 100%;
    stroke: var(--raid-ink);
    stroke-width: 3;
    stroke-linejoin: round;
  }
  .raid-bowl-body {
    fill: #e8d3a8;
  }
  .raid-bowl-foot {
    fill: #cdb27e;
  }
  .raid-bowl-band {
    fill: #4a8ea8;
  }
  .raid-bowl-shine {
    fill: none;
    stroke: var(--raid-cream);
    stroke-width: 6;
    stroke-linecap: round;
  }
  .raid-bowl-rattle {
    animation: raid-rattle 620ms ease-in-out 3 both;
  }
  .raid-bowl-up {
    animation: raid-lift 620ms cubic-bezier(0.5, 0, 0.8, 0.5) both;
  }
  .raid-query {
    position: absolute;
    left: 0;
    right: 0;
    top: 22%;
    font-family: var(--font-display);
    font-style: normal;
    font-size: 6cqw;
    line-height: 1;
    text-align: center;
    color: var(--raid-ink);
  }
  @keyframes raid-rattle {
    0%,
    60%,
    100% {
      transform: none;
    }
    12% {
      transform: rotate(4deg);
    }
    24% {
      transform: rotate(-2deg) translateX(-0.5cqw);
    }
    36% {
      transform: rotate(6deg);
    }
    48% {
      transform: rotate(-1deg);
    }
  }
  @keyframes raid-lift {
    20% {
      transform: rotate(5deg) scale(1.03, 0.96);
      opacity: 1;
    }
    80% {
      opacity: 1;
    }
    100% {
      opacity: 0;
      transform: translate(12cqw, -20cqw) rotate(70deg);
    }
  }
  @keyframes raid-settle {
    from {
      opacity: 0;
      transform: translateY(-8cqw);
    }
  }
  @keyframes raid-tada {
    0% {
      opacity: 0;
      transform: scale(0.4);
    }
    60% {
      opacity: 1;
      transform: scale(1.18);
    }
  }
  @keyframes raid-lunge {
    0% {
      opacity: 0;
      transform: scale(0.4);
    }
    30% {
      opacity: 1;
      transform: scale(1.55) rotate(-5deg);
    }
    45% {
      transform: scale(1.5) rotate(5deg);
    }
    60% {
      transform: scale(1.5) rotate(-4deg);
    }
  }
  @keyframes raid-gone {
    to {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .raid-bowl-up,
    .raid-thing-out {
      display: none;
    }
  }
</style>
