<script lang="ts" module>
  export type PairStep = 'code' | 'scan' | 'key' | 'hash';
</script>

<script lang="ts">
  // Pairing — four drawings for the four steps of pairing a phone: a short-lived code on the
  // site, the phone reading it, a key of the phone's own, and the fingerprint that is all the
  // site keeps. The reader steps through; nothing plays by itself. The lifetimes come from
  // native-auth through facts, and are printed by the page beside this.
  let { step }: { step: PairStep } = $props();
</script>

<svg viewBox="0 0 700 380" data-step={step} role="img" aria-label="Pairing, step: {step}">
  <!-- the site's screen, with the code -->
  <g class="scene" class:on={step === 'code' || step === 'scan'}>
    <path d="M30 40H410V290H30ZM0 290H440V316H0Z" fill="var(--c-ink)" /><path d="M50 60H390V270H50Z" fill="var(--c-cream)" />
    {#each Array(6) as _, i (i)}<g class="cell" style="--d: {i * 0.08}s"><rect x={70 + i * 51} y="140" width="44" height="70" fill="var(--c-ink)" /><rect x={81 + i * 51} y="170" width="22" height="10" fill="var(--c-orange)" /></g>{/each}
    <circle cx="358" cy="98" r="24" fill="var(--c-pale)" /><circle class="timer" cx="358" cy="98" r="12" pathLength="1" />
  </g>

  <!-- how long its key lasts -->
  <g class="scene" class:on={step === 'key'}>
    <circle cx="210" cy="180" r="150" fill="var(--c-ink)" /><circle class="year" cx="210" cy="180" r="66" pathLength="1" /><circle cx="210" cy="180" r="34" fill="var(--c-ink)" />
  </g>

  <!-- all the site keeps: a fingerprint, in a drawer -->
  <g class="scene" class:on={step === 'hash'}>
    <path d="M50 20H370V346H50Z" fill="var(--c-ink)" /><path d="M70 40H350V180H70ZM70 196H350V326H70Z" fill="var(--c-burnt)" /><path d="M170 250H250V268H170Z" fill="var(--c-ink)" />
    <rect x="130" y="58" width="160" height="104" fill="var(--c-paper)" />
    {#each Array(4) as _, i (i)}<path class="whorl" d="M{196 - i * 15} 146V{118 - i * 8}A{14 + i * 15} {14 + i * 15} 0 0 1 {224 + i * 15} {118 - i * 8}V146" />{/each}
  </g>

  <!-- the phone -->
  <g class="phone" class:near={step === 'scan'}>
    <rect x="490" y="20" width="180" height="330" rx="30" fill="var(--c-ink)" /><rect x="506" y="38" width="148" height="294" rx="14" fill="var(--c-cream)" />
    <g class="scene" class:on={step === 'scan'}><path d="M522 92V54H560V66H534V92ZM638 92V54H600V66H626V92ZM522 230V268H560V256H534V230ZM638 230V268H600V256H626V230Z" fill="var(--c-ink)" /><rect class="laser" x="528" y="154" width="104" height="12" fill="var(--c-orange)" /></g>
    <g class="scene" class:on={step === 'key' || step === 'hash'}><path d="M580 96A40 40 0 1 1 579.9 96ZM580 120A16 16 0 1 0 580.1 120ZM570 172H590V282H570ZM590 224H616V242H590ZM590 258H610V276H590Z" fill="var(--c-orange)" fill-rule="evenodd" /></g>
  </g>
  <rect x="0" y="346" width="700" height="20" fill="var(--c-ink)" />
</svg>

<style>
  svg { display: block; width: 100%; overflow: visible; }
  .scene { opacity: 0; transition: opacity 0.4s; }
  .scene.on { opacity: 1; }
  [data-step='code'] .cell { animation: in 0.4s var(--d) var(--er-ease) both; }
  @keyframes in { from { opacity: 0; transform: translateY(14px); } }
  .timer, .year { fill: none; stroke-dasharray: 1; transform: rotate(-90deg); transform-box: fill-box; transform-origin: center; }
  .timer { stroke: var(--c-burnt); stroke-width: 24; }
  [data-step='code'] .timer { animation: drain 6s linear infinite; }
  @keyframes drain { to { stroke-dashoffset: 1; } }
  .year { stroke: var(--c-orange); stroke-width: 132; }
  .on .year { animation: wind 1.8s var(--er-ease) both; }
  @keyframes wind { from { stroke-dashoffset: 1; } }
  .phone { transition: transform 0.7s var(--er-ease); transform-origin: 580px 190px; transform-box: view-box; }
  .phone.near { transform: translateX(-90px) rotate(-7deg); }
  .on .laser { animation: laser 1.6s ease-in-out infinite alternate; }
  @keyframes laser { from { transform: translateY(-70px); } to { transform: translateY(70px); } }
  .whorl { fill: none; stroke: var(--c-ink); stroke-width: 8; }
</style>
