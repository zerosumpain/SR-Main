<script lang="ts">
  // TwoRooms — why a web search can't carry my data out with it. Two rooms with a solid wall
  // between them: one holds my own data, the other opens on the internet. A thinking cycle is
  // the little figure, and it is let into exactly one. Switch the cycle and watch it cross
  // and the other door shut behind it.
  import Drawing from '$lib/components/now/Drawing.svelte';
  import { figure } from '../../../lib/paint/figure';

  interface Props {
    /** Channel labels a private cycle may start from (the research channel is the web room's). */
    privateChannels: string[];
    privateTools: number;
    webTools: number;
  }
  let { privateChannels, privateTools, webTools }: Props = $props();
  let mode = $state<'private' | 'web'>('private');
</script>

{#snippet door(open: boolean)}
  <svg class="tr-door" viewBox="0 0 120 190" aria-hidden="true">
    <rect width="120" height="190" fill="var(--c-ink)" /><rect x="12" y="12" width="96" height="178" fill="var(--c-paper)" />
    <g class="leaf" class:open><rect x="12" y="12" width="96" height="178" fill="var(--c-burnt)" /><circle cx="92" cy="106" r="7" fill="var(--c-ink)" /></g>
  </svg>
{/snippet}

<div class="tr" data-mode={mode}>
  <div class="er-chips" role="group" aria-label="Which kind of cycle">
    <button class="er-btn quiet" aria-pressed={mode === 'private'} onclick={() => (mode = 'private')}>A private cycle</button>
    <button class="er-btn quiet" aria-pressed={mode === 'web'} onclick={() => (mode = 'web')}>A research cycle</button>
  </div>

  <div class="rooms">
    <section class="room" data-ground="petrol" aria-label="My own data">
      <h3 class="title">My own data</h3>
      <p class="say"><b>{privateTools}</b> tools that can only read</p>
      <p class="sub">{privateChannels.join(', ')}</p>
      {@render door(mode === 'private')}
    </section>
    <div class="wall" aria-hidden="true"></div>
    <section class="room" data-ground="olive" aria-label="The open web">
      <h3 class="title">The open web</h3>
      <p class="say"><b>{webTools}</b> tools to search and read</p>
      <p class="sub">And nothing of mine to give away</p>
      {@render door(mode === 'web')}
    </section>
    <div class="being" aria-hidden="true"><Drawing painting={figure} data={{ tall: 166, shape: 0, fill: 'orange', going: mode }} touch /></div>
  </div>

  <p class="say" aria-live="polite">
    {#if mode === 'private'}
      This cycle can look at my own data and nothing else. It has no way to search the web, so nothing it reads can leave.
    {:else}
      This cycle can search and read the web, and holds none of my data, so there is nothing of mine for it to give away.
    {/if}
  </p>
</div>

<style>
  .tr { display: grid; gap: 22px; }
  .rooms { position: relative; display: flex; border-bottom: 18px solid var(--c-ink); }
  .room { --title: clamp(1.75rem, 4cqi, 4rem); position: relative; flex: 1 1 0; min-width: 0; box-sizing: border-box; min-height: clamp(380px, 34cqi, 520px); padding: 24px; display: grid; align-content: start; gap: 10px; }
  .room b { font-weight: 800; }
  .wall { flex: none; width: clamp(18px, 2.4cqi, 36px); background: var(--c-ink); }
  .tr-door { position: absolute; bottom: 0; right: 24px; width: clamp(80px, 9cqi, 130px); display: block; }
  .leaf { transform-origin: 12px 0; transition: transform 0.6s cubic-bezier(0.3, 0.9, 0.3, 1); }
  .leaf.open { transform: scaleX(0.16); }
  .being { position: absolute; bottom: 0; left: 24px; width: clamp(84px, 10cqi, 140px); aspect-ratio: 120 / 226; transition: left 0.9s cubic-bezier(0.5, 0, 0.3, 1); }
  [data-mode='web'] .being { left: calc(50% + 42px); }
  @container (max-width: 620px) {
    .rooms { flex-direction: column; }
    .room { min-height: 300px; }
    .wall { width: auto; height: 18px; }
    .being { bottom: 318px; }
    [data-mode='web'] .being { left: 24px; bottom: 0; }
    .being { transition-property: bottom; }
  }
</style>
