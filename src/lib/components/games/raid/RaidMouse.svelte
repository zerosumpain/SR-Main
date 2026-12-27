<script lang="ts">
  // One mouse of Biscuit Raid: nightcap and nightshirt in its player's
  // colour, face on, drawn to be told apart from across a living room. The
  // same drawing on the TV and the phone; only its eyes and mouth change.
  import { mouseColour, type Mood } from './mice';

  let { seat, mood = 'calm', size = '100%' }: { seat: number; mood?: Mood; size?: string } = $props();
</script>

<svg class="raid-mouse-svg" viewBox="0 0 100 120" style:width={size} style:--mouse={mouseColour(seat)} aria-hidden="true">
  <path class="rm-tail" d="M72 104 C96 108 98 84 88 80" />
  <!-- Nightshirt, arms and feet. -->
  <ellipse class="rm-fur" cx="38" cy="114" rx="11" ry="5" />
  <ellipse class="rm-fur" cx="62" cy="114" rx="11" ry="5" />
  <path class="rm-shirt" d="M50 62 C70 62 80 84 80 112 L20 112 C20 84 30 62 50 62 Z" />
  <path class="rm-hem" d="M21 104 L79 104" />
  <!-- Ears, head. -->
  <circle class="rm-fur" cx="21" cy="34" r="16" />
  <circle class="rm-pink" cx="21" cy="35" r="9" />
  <circle class="rm-fur" cx="79" cy="34" r="16" />
  <circle class="rm-pink" cx="79" cy="35" r="9" />
  <path class="rm-fur" d="M50 24 C72 24 80 40 78 54 C76 68 62 78 50 78 C38 78 24 68 22 54 C20 40 28 24 50 24 Z" />
  <!-- Nightcap with a bobble. -->
  <path class="rm-shirt" d="M29 30 C34 10 56 4 72 12 C80 15 84 20 88 26 C78 20 72 22 71 30 Z" />
  <circle class="rm-cream" cx="89" cy="27" r="6" />
  <path class="rm-cream" d="M27 28 C40 22 60 22 73 28 L73 35 C60 29 40 29 27 35 Z" />
  {#if mood === 'dizzy'}
    <path class="rm-line" d="M32 44 L42 54 M42 44 L32 54 M58 44 L68 54 M68 44 L58 54" />
    <path class="rm-line" d="M42 70 C45 66 48 72 50 69 C53 66 55 72 58 69" />
  {:else if mood === 'asleep'}
    <path class="rm-line" d="M31 50 C34 54 39 54 42 50 M58 50 C61 54 66 54 69 50" />
    <path class="rm-line" d="M45 68 C48 71 52 71 55 68" />
  {:else if mood === 'scared'}
    <circle class="rm-white" cx="37" cy="48" r="9" />
    <circle class="rm-white" cx="63" cy="48" r="9" />
    <circle class="rm-ink" cx="37" cy="48" r="3.4" />
    <circle class="rm-ink" cx="63" cy="48" r="3.4" />
    <ellipse class="rm-ink" cx="50" cy="71" rx="5" ry="4.5" />
  {:else}
    <circle class="rm-ink" cx="37" cy="48" r="5" />
    <circle class="rm-ink" cx="63" cy="48" r="5" />
    <circle class="rm-white rm-glint" cx="39" cy="46" r="1.7" />
    <circle class="rm-white rm-glint" cx="65" cy="46" r="1.7" />
    <path class="rm-line" d="M44 67 C47 71 53 71 56 67" />
  {/if}
  <ellipse class="rm-pink" cx="50" cy="60" rx="5" ry="3.6" />
  <path class="rm-whisker" d="M30 60 L14 57 M30 64 L15 67 M70 60 L86 57 M70 64 L85 67" />
</svg>

<style>
  .raid-mouse-svg {
    --rm-ink: #1b1411;
    display: block;
    aspect-ratio: 100 / 120;
    overflow: visible;
    stroke: var(--rm-ink);
    stroke-width: 3;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .rm-fur {
    fill: #b8a392;
  }
  .rm-pink {
    fill: #e9a79c;
  }
  .rm-shirt {
    fill: var(--mouse);
  }
  .rm-cream {
    fill: #fff6e2;
  }
  .rm-white {
    fill: #fffdf6;
  }
  .rm-ink {
    fill: var(--rm-ink);
  }
  .rm-glint {
    stroke: none;
  }
  .rm-line,
  .rm-whisker,
  .rm-tail,
  .rm-hem {
    fill: none;
  }
  .rm-line {
    stroke-width: 3.6;
  }
  .rm-whisker {
    stroke-width: 1.6;
  }
  .rm-hem {
    stroke-width: 2;
    opacity: 0.4;
  }
  .rm-tail {
    stroke: #d58f85;
    stroke-width: 5;
  }
</style>
