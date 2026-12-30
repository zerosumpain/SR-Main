<script lang="ts">
  // Things made, as tiles. While one is waiting or being made it asks the page
  // to read them again.
  import { onMount } from 'svelte';
  import Look from './Look.svelte';
  import Tile from './Tile.svelte';
  import { pending, type Thing } from '$lib/research/words/studio';

  let {
    things,
    owner,
    topics,
    reload,
  }: {
    things: Thing[];
    owner: boolean;
    topics?: Record<string, string>;
    reload: () => void | Promise<void>;
  } = $props();

  let openId = $state<string | null>(null);
  const opened = $derived(things.filter((t) => t.id === openId));
  let opener: HTMLElement | null = null;

  function open(t: Thing) {
    opener = document.activeElement as HTMLElement | null;
    openId = t.id;
  }
  function close() {
    openId = null;
    opener?.focus();
  }

  onMount(() => {
    let reading = false;
    let ticks = 0;
    const timer = setInterval(async () => {
      ticks++;
      if (reading || document.visibilityState !== 'visible' || !things.some(pending)) return;
      // One that is waiting for the owner changes slowly.
      if (things.filter(pending).every((t) => t.error) && ticks % 6) return;
      reading = true;
      await Promise.resolve(reload()).finally(() => (reading = false));
    }, 4000);
    return () => clearInterval(timer);
  });

  const news = $derived(things.filter(pending).length);
</script>

<p class="sr-only" aria-live="polite">{news ? `${news} still being made.` : ''}</p>
<ul class="sr-grid" data-kind="tiles">
  {#each things as t (t.id)}
    <li><Tile thing={t} {owner} topic={topics?.[t.sessionId ?? '']} onopen={open} onchange={reload} /></li>
  {/each}
</ul>
<!-- A list of one, so the panel keeps its thing while it is being taken down. -->
{#each opened as t (t.id + t.updatedAt)}
  <Look thing={t} onclose={close} />
{/each}

<style>
  ul { margin: 0; padding: 0; list-style: none; gap: var(--tile-gap); --layout-tile-min: 280px; }
  li { min-width: 0; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
