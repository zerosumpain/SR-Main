<script lang="ts">
  // One Daft Derby racer, standing in a 100 × 120 box with its feet on 114.
  // `plain` draws the bare group, for use inside another drawing.
  import { RACERS, type RacerId } from '$lib/games/daft-derby-racers';
  import { ART, INK, LIMB, oval, type Shape } from './racer-art';

  let { racer, plain = false }: { racer: RacerId; plain?: boolean } = $props();
  const a = $derived(ART[racer]);
</script>

{#snippet shapes(list: Shape[] | undefined)}
  {#each list ?? [] as [d, fill, line], i (i)}
    <path {d} {fill} stroke={line === 0 ? 'none' : INK} stroke-width={(line ?? 3) + (fill === 'none' && (line ?? 0) >= 4 ? 4 : 0)} stroke-linejoin="round" stroke-linecap="round" />
    {#if fill === 'none' && (line ?? 0) >= 4}<path {d} fill="none" stroke={LIMB} stroke-width={line} stroke-linejoin="round" stroke-linecap="round" />{/if}
  {/each}
{/snippet}

{#snippet drawing()}
  {@render shapes(a.back)}
  {#if a.legs !== false}
    <path d="M40 98v14h-7M60 98v14h7" fill="none" stroke={INK} stroke-width="9" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M40 98v14h-7M60 98v14h7" fill="none" stroke={LIMB} stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" />
  {/if}
  {@render shapes(a.body)}
  {#if a.eyes && a.shut}
    <path d="M{a.eyes[0] - 6} {a.eyes[1]}q6 6 12 0M{a.eyes[2] - 6} {a.eyes[3]}q6 6 12 0" fill="none" stroke={INK} stroke-width="3" stroke-linecap="round" />
  {:else if a.eyes}
    {@const [x1, y1, x2, y2, r] = a.eyes}
    <path d={oval(x1, y1, r) + oval(x2, y2, r)} fill="#fff" stroke={INK} stroke-width="2.5" />
    <path d={oval(x1 + r * 0.25, y1, r * 0.45) + oval(x2 + r * 0.25, y2, r * 0.45)} fill={INK} />
  {/if}
  {#if a.mouth}
    <path d={a.mouth} fill={a.mouth.endsWith('z') ? '#7a2230' : 'none'} stroke={INK} stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
  {/if}
  {@render shapes(a.front)}
{/snippet}

{#if plain}
  {@render drawing()}
{:else}
  <svg viewBox="0 0 100 120" role="img" aria-label={RACERS[racer].name}>{@render drawing()}</svg>
{/if}

<style>
  svg {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
</style>
