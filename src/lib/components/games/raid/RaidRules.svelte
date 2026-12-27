<script lang="ts">
  // Before the first night: the three rules, and which mouse is whose.
  import type { ScreenRoom } from '$lib/games/biscuit-raid';
  import RaidMouse from './RaidMouse.svelte';
  import RaidThing from './RaidThing.svelte';

  let { mice }: { mice: ScreenRoom['players'] } = $props();
</script>

<div class="raid-rules">
  <ol>
    <li style:--i="0">
      <span class="raid-rule-art"><RaidThing thing="ginger" /></span>
      <b>Food is shared</b>
      <span>Everyone still on the shelf gets an equal helping.</span>
    </li>
    <li style:--i="1">
      <span class="raid-rule-art"><RaidThing thing="cat" /></span>
      <b>Trouble comes twice</b>
      <span>Once is a scare. The same one again and you drop the lot.</span>
    </li>
    <li style:--i="2">
      <span class="raid-rule-art"><RaidMouse seat={0} /></span>
      <b>Run home to keep it</b>
      <span>Go alone and you take the treats as well.</span>
    </li>
  </ol>
  <div class="raid-roll">
    {#each mice as p (p.id)}
      <span class="raid-roll-mouse"><RaidMouse seat={p.seat} /><b>{p.name}</b></span>
    {/each}
  </div>
</div>

<style>
  b {
    font-weight: inherit;
  }
  /* Lobby and countdown: the three rules. */
  .raid-rules {
    position: absolute;
    inset: 7cqw 4cqw 5cqw;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .raid-rules ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 2cqw;
  }
  .raid-rules li {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.8cqw;
    padding: 2cqw 1.6cqw;
    text-align: center;
    border-radius: 2px;
    background: rgb(10 12 26 / 72%);
    animation: raid-pop 420ms ease-out both;
    animation-delay: calc(var(--i) * 700ms);
  }
  .raid-rule-art {
    width: 11cqw;
    height: 12.4cqw;
    display: grid;
    align-items: end;
  }
  .raid-rules li b {
    font-family: var(--font-display);
    font-size: 2.5cqw;
    line-height: 1.15;
  }
  .raid-rules li > span:last-child {
    font-size: 1.8cqw;
    line-height: 1.35;
    color: #e6dcc6;
  }
  .raid-roll {
    display: flex;
    justify-content: center;
    gap: 1.4cqw;
  }
  .raid-roll-mouse {
    width: 8.4cqw;
    padding: 0 0.9cqw;
    text-align: center;
  }
  .raid-roll-mouse b {
    display: block;
    margin: 0.4cqw -0.9cqw 0;
    font-family: var(--font-display);
    font-size: 1.6cqw;
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  @keyframes raid-pop {
    0% {
      opacity: 0;
      transform: scale(0.5);
    }
    70% {
      opacity: 1;
      transform: scale(1.12);
    }
  }
</style>
