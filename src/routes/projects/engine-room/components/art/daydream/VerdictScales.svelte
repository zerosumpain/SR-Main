<script lang="ts">
  // VerdictScales — the double-check weighs its own note against the doubts it can raise.
  // Pick an answer and the balance settles the way that answer means: level when the note
  // holds, tipped against it when it was wrong, wobbling and undecided when it can't tell.
  // The answers are the feature's own list (RED_TEAM_VERDICTS); the words are VERDICT_COPY.
  interface Props {
    verdicts: string[];
    picked: string | null;
    onpick: (v: string) => void;
    label: (v: string) => string;
  }
  let { verdicts, picked, onpick, label }: Props = $props();
  const tilt = $derived(picked === 'wrong' ? 14 : 0);
</script>

<div class="vs">
  <svg viewBox="0 0 640 400" aria-hidden="true" data-v={picked ?? 'none'}>
    <path d="M302 60H338L362 356H278ZM200 356H440V400H200Z" fill="var(--p-text)" />
    <g class="beam" style="transform: rotate({tilt}deg)">
      <rect x="86" y="62" width="468" height="26" fill="var(--p-text)" />
      <g class="pan left" style="transform: rotate({-tilt}deg)">
        <path d="M100 76L28 226H172Z" fill="var(--p-line)" /><path class="sheet-in" d="M58 150H128L144 166V226H58Z" />
        <path d="M8 226H192A92 62 0 0 1 8 226Z" fill="var(--p-text)" />
      </g>
      <g class="pan right" style="transform: rotate({-tilt}deg)">
        <path d="M540 76L468 226H612Z" fill="var(--p-line)" />
        <text class="q" x="540" y="222">?</text>
        <path d="M448 226H632A92 62 0 0 1 448 226Z" fill="var(--p-text)" />
      </g>
      <circle cx="320" cy="75" r="30" fill="var(--p-mark)" />
    </g>
  </svg>
  <div class="er-chips" role="group" aria-label="What the double-check can conclude">
    {#each verdicts as v (v)}<button class="er-btn quiet" aria-pressed={picked === v} onclick={() => onpick(v)}>{label(v)}</button>{/each}
  </div>
</div>

<style>
  .vs { display: grid; gap: 24px; }
  .vs > svg { width: 100%; max-width: 640px; display: block; overflow: visible; }
  .beam { transform-origin: 320px 75px; transform-box: view-box; transition: transform 1s cubic-bezier(0.34, 1.56, 0.64, 1); }
  .pan { transition: transform 1s cubic-bezier(0.34, 1.56, 0.64, 1); transform-box: view-box; }
  .left { transform-origin: 100px 76px; } .right { transform-origin: 540px 76px; }
  .sheet-in { fill: var(--p-mark); transition: fill 0.4s; }
  [data-v='wrong'] .sheet-in { fill: var(--p-mark2); }
  .q { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: 120px; text-anchor: middle; fill: var(--p-mark2); }
  [data-v='unclear'] .beam { animation: wobble 2.4s ease-in-out infinite; }
  @keyframes wobble { 0%, 100% { transform: rotate(-7deg); } 50% { transform: rotate(7deg); } }
</style>
