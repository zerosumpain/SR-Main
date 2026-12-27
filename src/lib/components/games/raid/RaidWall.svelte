<script lang="ts">
  // The larder behind Biscuit Raid: a window with the moon in it and, in front,
  // a shelf of dark jars that slides by a little with every thing turned over.
  let { step, late }: { step: number; late: boolean } = $props();

  /** The jars and bottles on the back shelf, dark against the dark: [x, width, height, kind]. */
  const PANTRY: [number, number, number, 'jar' | 'bottle' | 'tin'][] = [
    [2, 6, 9, 'jar'], [10, 3.4, 13, 'bottle'], [15, 8, 6, 'tin'], [25, 5, 10, 'jar'], [32, 5, 8, 'jar'], [39, 3.4, 12, 'bottle'],
    [44, 3.4, 14, 'bottle'], [50, 9, 7, 'tin'], [61, 6, 10, 'jar'], [69, 6, 8, 'jar'], [78, 3.4, 13, 'bottle'], [84, 8, 5, 'tin'],
    [95, 5, 10, 'jar'], [102, 3.4, 12, 'bottle'], [108, 6, 9, 'jar'], [116, 9, 7, 'tin'], [128, 6, 10, 'jar'], [136, 3.4, 13, 'bottle'],
    [142, 6, 8, 'jar'], [150, 8, 6, 'tin'],
  ];
</script>

<div class="raid-wall" class:raid-wall-late={late} aria-hidden="true">
  <div class="raid-window">
    <svg viewBox="0 0 300 200">
      <rect class="raid-sky" x="5" y="5" width="290" height="190" />
      <circle class="raid-moon" cx="226" cy="62" r="34" />
      <path class="raid-crater" d="M212 52 a7 7 0 1 0 1 0 M234 72 a5 5 0 1 0 1 0 M236 44 a4 4 0 1 0 1 0" />
      <path class="raid-stars" d="M36 40 h0.1 M70 90 h0.1 M112 34 h0.1 M130 116 h0.1 M44 132 h0.1 M176 124 h0.1 M270 120 h0.1" />
      <path class="raid-frame" d="M5 5 H295 V195 H5 Z M150 5 V195 M5 104 H295" />
    </svg>
  </div>
  <div class="raid-pantry" style:transform="translateX({-1.9 * Math.min(24, step)}cqw)">
    {#each PANTRY as [x, w, h, kind] (x)}
      <span class="raid-shape raid-shape-{kind}" style:left="{x}cqw" style:width="{w}cqw" style:height="{h}cqw"></span>
    {/each}
    <span class="raid-backshelf"></span>
  </div>
</div>

<style>
  /* The back wall. */
  .raid-wall {
    position: absolute;
    inset: 0;
    overflow: hidden;
  }
  .raid-window {
    position: absolute;
    right: 3cqw;
    top: 16cqw;
    width: 30cqw;
  }
  .raid-window svg {
    display: block;
    width: 100%;
  }
  .raid-sky {
    fill: #2f4172;
  }
  .raid-moon {
    fill: #f3ecd0;
  }
  .raid-crater {
    fill: #dcd2ae;
  }
  .raid-stars {
    stroke: #f3ecd0;
    stroke-width: 4;
    stroke-linecap: round;
  }
  .raid-frame {
    fill: none;
    stroke: #3d3047;
    stroke-width: 9;
  }
  .raid-wall-late .raid-sky {
    fill: #b3707a;
  }
  .raid-pantry {
    position: absolute;
    left: 0;
    top: 15cqw;
    width: 160cqw;
    height: 16cqw;
    transition: transform 1.8s ease-in-out;
  }
  .raid-shape {
    position: absolute;
    bottom: 1cqw;
    background: #242a47;
  }
  .raid-shape-jar {
    border-radius: 0.9cqw 0.9cqw 0.5cqw 0.5cqw;
    border-top: 1.1cqw solid #2f365a;
  }
  .raid-shape-bottle {
    border-radius: 1.6cqw 1.6cqw 0.3cqw 0.3cqw;
    border-top: 2.6cqw solid #1f2540;
  }
  .raid-shape-tin {
    border-top: 0.6cqw solid #333a60;
    border-bottom: 0.6cqw solid #333a60;
  }
  .raid-backshelf {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 1cqw;
    background: #2b3153;
  }
</style>
