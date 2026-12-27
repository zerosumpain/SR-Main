<script lang="ts">
  // A jar of crumbs, filled to `level` (0 to 1). Its lid takes the colour of
  // the mouse around it (`--mouse`), or gold.
  let { level }: { level: number } = $props();
</script>

<svg class="raid-jar-svg" viewBox="0 0 60 70" aria-hidden="true">
  <rect class="raid-jar-glass" x="4" y="12" width="52" height="55" rx="9" />
  <g class="raid-jar-fill" style:transform="scaleY({Math.min(1, level)})">
    <path d="M7 64 V18 C16 13 22 20 30 16 C38 12 46 20 53 17 V64 Z" />
  </g>
  <rect class="raid-jar-rim" x="9" y="4" width="42" height="9" rx="3" />
</svg>

<style>
  .raid-jar-svg {
    display: block;
    width: 100%;
  }
  .raid-jar-glass {
    fill: rgb(214 232 255 / 20%);
    stroke: #c9d8ee;
    stroke-width: 2.5;
  }
  .raid-jar-fill {
    transform-origin: 30px 64px;
    transition: transform 700ms ease-out;
    fill: #e3a94f;
  }
  .raid-jar-rim {
    fill: var(--mouse, var(--raid-gold));
    stroke: var(--raid-ink);
    stroke-width: 2;
  }
</style>
