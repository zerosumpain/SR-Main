<script lang="ts">
  // One thing from the larder shelf in Biscuit Raid: something to eat, a
  // treat, or a danger. Bold original drawings in one 100 × 100 box with one
  // ink outline, sat on the bottom edge so each stands on the shelf. No
  // backing tile: they are lit against the dark.
  import type { Danger, Food, Treat } from '$lib/games/biscuit-raid';

  let { thing, size = '100%' }: { thing: Food | Treat | Danger; size?: string } = $props();
</script>

<svg class="raid-thing-svg" viewBox="0 0 100 100" style:width={size} aria-hidden="true">
  {#if thing === 'raisins'}
    {#each [[22, 88, 0], [40, 90, 20], [59, 88, -15], [78, 89, 10], [31, 76, -20], [50, 76, 8], [69, 75, 25], [41, 63, 12], [60, 62, -18], [51, 50, 0]] as [x, y, turn] (`${x}-${y}`)}
      <g transform="rotate({turn} {x} {y})">
        <ellipse class="rt-plum" cx={x} cy={y} rx="11" ry="8.5" />
        <path class="rt-thin" d="M{x - 5} {y - 2} C{x - 2} {y + 2} {x + 2} {y - 4} {x + 5} {y + 1}" />
      </g>
    {/each}
  {:else if thing === 'oats'}
    <path class="rt-oat" d="M4 96 C10 78 26 74 34 60 C40 48 58 46 66 60 C74 74 92 78 96 96 Z" />
    {#each [[24, 86, -20], [40, 76, 15], [54, 64, -10], [58, 84, 30], [74, 82, -25], [40, 91, 5], [86, 92, 12], [48, 54, 20]] as [x, y, turn] (`${x}-${y}`)}
      <ellipse class="rt-cream" cx={x} cy={y} rx="8" ry="4.6" transform="rotate({turn} {x} {y})" />
    {/each}
  {:else if thing === 'crust'}
    <path class="rt-crust" d="M8 92 L8 58 C2 44 14 30 30 32 L46 34 C60 26 84 28 92 44 C96 52 92 58 88 60 L88 92 L76 86 L64 94 L52 86 L40 94 L28 86 Z" />
    <path class="rt-crumb" d="M18 82 L18 56 C14 48 20 42 32 43 L48 45 C60 38 78 38 82 47 C84 52 80 54 78 56 L78 78 L64 84 L52 76 L40 84 L28 77 Z" />
    <path class="rt-thin" d="M34 58 h5 M54 54 h5 M46 68 h5 M66 64 h5" />
  {:else if thing === 'rind'}
    <path class="rt-cheese" d="M6 92 L6 66 L70 34 C86 38 94 50 94 66 L94 92 Z" />
    <path class="rt-gold" d="M6 66 L70 34 C86 38 94 50 94 66 Z" />
    <ellipse class="rt-gold" cx="26" cy="80" rx="8" ry="6.5" />
    <ellipse class="rt-gold" cx="54" cy="76" rx="6" ry="5" />
    <ellipse class="rt-gold" cx="76" cy="84" rx="8" ry="5" />
    <ellipse class="rt-cheese" cx="66" cy="53" rx="7" ry="4" />
  {:else if thing === 'walnut'}
    <path class="rt-crust" d="M8 60 C8 34 28 20 50 20 C72 20 92 34 92 60 C92 82 72 95 50 95 C28 95 8 82 8 60 Z" />
    <path class="rt-crumb" d="M20 60 C16 44 32 30 46 34 L46 84 C30 88 22 76 20 60 Z M80 60 C84 44 68 30 54 34 L54 84 C70 88 78 76 80 60 Z" />
    <path class="rt-line" d="M30 46 C38 48 32 56 40 58 C32 62 38 68 32 74 M70 46 C62 48 68 56 60 58 C68 62 62 68 68 74" />
  {:else if thing === 'ginger'}
    <circle class="rt-ginger" cx="50" cy="56" r="40" />
    <path class="rt-line" d="M22 44 L36 50 L34 62 L48 66 M54 22 L52 36 L64 42 L62 54 M80 60 L68 68 L70 82 M40 92 L46 80" />
    <circle class="rt-sugar" cx="34" cy="34" r="2.4" />
    <circle class="rt-sugar" cx="76" cy="44" r="2.4" />
    <circle class="rt-sugar" cx="58" cy="78" r="2.4" />
    <circle class="rt-sugar" cx="24" cy="70" r="2.4" />
    <circle class="rt-sugar" cx="44" cy="50" r="2.4" />
  {:else if thing === 'shortbread'}
    <g transform="rotate(-14 50 66)">
      <rect class="rt-crumb" x="4" y="50" width="92" height="30" rx="3" />
      <rect class="rt-oat" x="4" y="74" width="92" height="12" rx="3" />
      {#each [18, 34, 50, 66, 82] as x (x)}
        <circle class="rt-dot" cx={x} cy="58" r="2.2" />
        <circle class="rt-dot" cx={x} cy="68" r="2.2" />
      {/each}
    </g>
  {:else if thing === 'pie'}
    <path class="rt-crust" d="M10 60 L90 60 L80 95 L20 95 Z" />
    <path class="rt-thin" d="M30 64 L33 92 M43 64 L44 92 M57 64 L56 92 M70 64 L67 92" />
    <path class="rt-gold" d="M4 60 C6 36 28 26 50 26 C72 26 94 36 96 60 C90 66 84 58 78 62 C72 66 66 58 60 62 C54 66 46 66 40 62 C34 58 28 66 22 62 C16 58 10 66 4 60 Z" />
    <path class="rt-line" d="M40 42 L46 50 M52 38 L56 48 M64 42 L64 51" />
    <path class="rt-steam" d="M38 18 C32 12 44 8 38 2 M58 18 C52 12 64 8 58 2" />
  {:else if thing === 'cherry'}
    <path class="rt-stem" d="M52 40 C54 22 64 12 80 8" />
    <path class="rt-leaf" d="M80 8 C96 6 98 20 92 26 C82 26 76 18 80 8 Z" />
    <circle class="rt-red" cx="50" cy="66" r="30" />
    <path class="rt-shine" d="M32 58 C34 50 40 46 46 46" />
  {:else if thing === 'tart'}
    <path class="rt-crust" d="M12 66 L88 66 L78 95 L22 95 Z" />
    <path class="rt-thin" d="M30 70 L34 92 M44 70 L45 92 M58 70 L56 92 M71 70 L67 92" />
    <ellipse class="rt-crumb" cx="50" cy="62" rx="44" ry="17" />
    <ellipse class="rt-red" cx="50" cy="60" rx="33" ry="11" />
    <path class="rt-shine" d="M28 58 C34 53 42 52 48 52" />
  {:else if thing === 'bun'}
    <path class="rt-crust" d="M6 82 C4 58 24 44 50 44 C76 44 96 58 94 82 C92 96 8 96 6 82 Z" />
    <path class="rt-pinkice" d="M12 66 C16 46 34 36 50 36 C68 36 86 46 88 66 C84 76 78 64 72 70 C66 78 60 66 52 70 C44 76 38 66 32 70 C24 76 16 74 12 66 Z" />
    <circle class="rt-red" cx="50" cy="32" r="9" />
    <path class="rt-sprinkle" d="M28 56 l5 -3 M40 48 l1 5 M62 46 l5 3 M74 58 l-1 -5 M56 58 l5 -2" />
  {:else if thing === 'eclair'}
    <g transform="rotate(-10 50 66)">
      <rect class="rt-ginger" x="2" y="52" width="96" height="36" rx="18" />
      <path class="rt-cream" d="M8 70 C16 64 22 76 30 70 C38 64 44 76 52 70 C60 64 66 76 74 70 C82 64 88 74 93 69 L92 78 C70 84 30 84 9 78 Z" />
      <path class="rt-choc" d="M4 66 C2 48 12 42 24 42 L76 42 C90 42 98 50 96 66 C88 70 84 60 76 64 C68 70 62 60 52 64 C42 70 36 60 26 64 C18 70 12 62 4 66 Z" />
      <path class="rt-shine" d="M20 50 L44 49" />
    </g>
  {:else if thing === 'cake'}
    <ellipse class="rt-cream" cx="50" cy="93" rx="46" ry="5" />
    <rect class="rt-crumb" x="14" y="50" width="72" height="42" rx="3" />
    <rect class="rt-red" x="14" y="70" width="72" height="7" />
    <path class="rt-pinkice" d="M12 46 H88 V58 C82 58 84 67 78 67 C72 67 74 58 66 58 C60 58 62 70 55 70 C48 70 50 58 43 58 C36 58 38 66 31 66 C24 66 26 58 20 58 H12 Z" />
    {#each [30, 50, 70] as x (x)}
      <rect class="rt-cream" x={x - 3} y="28" width="6" height="18" />
      <path class="rt-flame" d="M{x} 10 C{x + 7} 18 {x + 5} 26 {x} 26 C{x - 5} 26 {x - 7} 18 {x} 10 Z" />
    {/each}
  {:else if thing === 'cat'}
    <path class="rt-cat" d="M14 34 L16 4 L40 20 C46 18 54 18 60 20 L84 4 L86 34 C94 50 92 74 78 86 C62 98 38 98 22 86 C8 74 6 50 14 34 Z" />
    <path class="rt-pink" d="M21 28 L22 14 L33 22 Z M79 28 L78 14 L67 22 Z" />
    <path class="rt-stripe" d="M50 20 V34 M39 22 L42 34 M61 22 L58 34 M9 58 H20 M91 58 H80 M12 70 L22 67 M88 70 L78 67" />
    <path class="rt-eye" d="M22 50 C28 38 40 40 44 52 C38 60 26 60 22 50 Z M78 50 C72 38 60 40 56 52 C62 60 74 60 78 50 Z" />
    <ellipse class="rt-ink" cx="34" cy="50" rx="2.6" ry="7" />
    <ellipse class="rt-ink" cx="66" cy="50" rx="2.6" ry="7" />
    <path class="rt-pink" d="M45 63 H55 L50 69 Z" />
    <path class="rt-cream" d="M28 74 C38 78 44 78 50 71 C56 78 62 78 72 74 C68 90 32 90 28 74 Z" />
    <path class="rt-line" d="M38 77 L41 84 L44 77 M56 77 L59 84 L62 77" />
  {:else if thing === 'trap'}
    <path class="rt-wood" d="M4 74 L82 74 L96 92 L16 92 Z" />
    <path class="rt-crust" d="M16 92 H96 V97 H16 Z" />
    <path class="rt-wire" d="M34 78 C30 40 40 14 56 10 C74 8 84 40 80 78" />
    <path class="rt-wire rt-spring" d="M28 80 l6 -8 l5 8 l6 -8 l5 8 l6 -8 l5 8 l6 -8 l5 8 l6 -8 l5 8" />
    <path class="rt-cheese" d="M46 72 L64 54 L72 72 Z" />
    <circle class="rt-gold" cx="62" cy="66" r="2.6" />
  {:else if thing === 'broom'}
    <g transform="rotate(20 50 50)">
      <rect class="rt-wood" x="46" y="-6" width="8" height="56" rx="3" />
      <path class="rt-crust" d="M32 48 H68 V60 H32 Z" />
      <path class="rt-straw" d="M32 60 H68 L82 98 L70 92 L62 99 L52 92 L42 99 L32 92 L18 98 Z" />
      <path class="rt-line" d="M40 64 L34 88 M50 64 V88 M60 64 L66 88" />
      <path class="rt-redline" d="M32 54 H68" />
    </g>
  {:else if thing === 'torch'}
    <path class="rt-beam" d="M46 44 L2 2 L-6 60 L38 62 Z" />
    <g transform="rotate(28 60 60)">
      <path class="rt-steel" d="M30 38 L48 46 V72 L30 80 Z" />
      <rect class="rt-red" x="48" y="46" width="48" height="26" rx="4" />
      <rect class="rt-cream" x="62" y="50" width="12" height="6" rx="3" />
      <path class="rt-line" d="M82 47 V71 M88 47 V71" />
      <ellipse class="rt-eye" cx="30" cy="59" rx="6" ry="21" />
    </g>
  {:else if thing === 'creak'}
    <path class="rt-wood" d="M2 78 H98 V94 H2 Z" />
    <path class="rt-ink" d="M34 78 L66 78 L62 94 H38 Z" />
    <path class="rt-wood" d="M30 80 L70 46 L80 56 L42 90 Z" />
    <path class="rt-thin" d="M42 78 L68 56 M46 82 L72 60" />
    <circle class="rt-steel" cx="70" cy="54" r="2.6" />
    <circle class="rt-steel" cx="12" cy="86" r="2.6" />
    <circle class="rt-steel" cx="88" cy="86" r="2.6" />
    <path class="rt-noise" d="M26 62 L14 52 M36 50 L30 32 M54 40 L56 20 M20 72 L6 68" />
  {/if}
</svg>

<style>
  .raid-thing-svg {
    --rt-ink: #1b1411;
    display: block;
    aspect-ratio: 1;
    overflow: visible;
    stroke: var(--rt-ink);
    stroke-width: 3;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .rt-ink,
  .rt-dot {
    fill: var(--rt-ink);
  }
  .rt-dot,
  .rt-sugar,
  .rt-beam {
    stroke: none;
  }
  .rt-plum {
    fill: #7d4a73;
  }
  .rt-oat {
    fill: #dcb77c;
  }
  .rt-crumb {
    fill: #f1d6a0;
  }
  .rt-cream {
    fill: #fff4dc;
  }
  .rt-sugar {
    fill: #fff4dc;
  }
  .rt-crust {
    fill: #bd7a38;
  }
  .rt-ginger {
    fill: #cf8440;
  }
  .rt-cheese {
    fill: #fbd75b;
  }
  .rt-gold {
    fill: #e9ae37;
  }
  .rt-red {
    fill: #d8392f;
  }
  .rt-pinkice {
    fill: #f7a9bd;
  }
  .rt-pink {
    fill: #ef9d95;
  }
  .rt-choc {
    fill: #6b3d27;
  }
  .rt-leaf {
    fill: #7cb35a;
  }
  .rt-flame {
    fill: #ffc93d;
  }
  .rt-cat {
    fill: #e0863a;
  }
  .rt-eye {
    fill: #f4f08a;
  }
  .rt-wood {
    fill: #cb9558;
  }
  .rt-straw {
    fill: #ebc25a;
  }
  .rt-steel {
    fill: #c3cad2;
  }
  .rt-beam {
    fill: #fff3a8;
    opacity: 0.55;
  }
  .rt-line,
  .rt-thin,
  .rt-shine,
  .rt-steam,
  .rt-stem,
  .rt-stripe,
  .rt-wire,
  .rt-sprinkle,
  .rt-noise,
  .rt-redline {
    fill: none;
  }
  .rt-thin {
    stroke-width: 2;
    opacity: 0.6;
  }
  .rt-shine {
    stroke: #fff4dc;
    stroke-width: 4;
  }
  .rt-steam,
  .rt-noise {
    stroke: #fff4dc;
    stroke-width: 4;
  }
  .rt-stem {
    stroke: #7cb35a;
    stroke-width: 5;
  }
  .rt-stripe {
    stroke: #8f4a18;
    stroke-width: 5;
  }
  .rt-wire {
    stroke: #c3cad2;
    stroke-width: 6;
  }
  .rt-spring {
    stroke-width: 3.5;
  }
  .rt-sprinkle {
    stroke: #46a9bd;
    stroke-width: 4;
  }
  .rt-redline {
    stroke: #d8392f;
    stroke-width: 4;
  }
</style>
