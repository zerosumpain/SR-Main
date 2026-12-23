<script lang="ts">
  // LockScreen — what lands on the phone when the site writes back: the whole note, or, with
  // private notifications on, only that there is one.
  let { quiet }: { quiet: boolean } = $props();
</script>

<svg viewBox="0 0 620 560" role="img" aria-label={quiet ? 'A phone with a private notification that only says there is something to see.' : 'A phone with a notification showing its detail.'}>
  <rect x="130" y="0" width="360" height="700" rx="50" fill="var(--c-ink)" /><rect x="148" y="18" width="324" height="700" rx="34" fill="var(--c-petrol)" /><rect x="262" y="34" width="96" height="26" rx="13" fill="var(--c-ink)" />
  <path d="M214 96H262V176H214ZM270 96H318V176H270ZM338 96H386V176H338ZM394 96H442V176H394Z" transform="translate(-18 0)" fill="var(--c-deep)" /><path d="M306 116H316V128H306ZM306 144H316V156H306Z" fill="var(--c-pale)" />
  <g class="note" class:quiet>
    <rect class="sheet-back" x="60" y="230" width="500" height="230" fill="var(--c-paper)" />
    <rect x="84" y="254" width="42" height="42" fill="var(--c-orange)" /><text x="142" y="284" class="from">The site</text>
    <g class="detail"><path d="M84 324H530V344H84ZM84 364H470V384H84ZM84 404H380V424H84Z" fill="var(--c-ink)" /></g>
    <text x="84" y="350" class="only">Something to see</text>
  </g>
</svg>

<style>
  svg { display: block; width: 100%; max-width: 640px; margin: 0 auto clamp(-96px, -6vw, -48px); }
  .sheet-back { transform-box: fill-box; transform-origin: top; transition: transform 0.4s cubic-bezier(0.3, 0.9, 0.3, 1); }
  .quiet .sheet-back { transform: scaleY(0.62); }
  .detail, .only { transition: opacity 0.25s; }
  .only, .quiet .detail { opacity: 0; }
  .quiet .only { opacity: 1; }
  .note { animation: buzz 5s infinite; }
  @keyframes buzz { 0%, 86%, 100% { transform: none; } 88%, 92%, 96% { transform: translateX(-5px); } 90%, 94%, 98% { transform: translateX(5px); } }
  text { font-family: var(--font-display); font-weight: var(--font-display-weight); letter-spacing: -0.03em; fill: var(--c-ink); }
  .from { font-size: 28px; }
  .only { font-size: 38px; }
</style>
