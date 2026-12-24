<script lang="ts">
  // The owner's five pages about shipping, under the cover of each of them.
  // Nobody else is offered this strip: the other four are not theirs to open.
  import { onMount } from 'svelte';

  type Room = 'work' | 'ideas' | 'log' | 'cost' | 'repositories';
  let { here }: { here: Room } = $props();

  const ROOMS: { id: Room; href: string; label: string }[] = [
    { id: 'work', href: '/releases/work', label: 'On the way' },
    { id: 'ideas', href: '/releases/ideas', label: 'Ideas' },
    { id: 'log', href: '/releases', label: 'The log' },
    { id: 'cost', href: '/releases/cost', label: 'What it cost' },
    { id: 'repositories', href: '/releases/repositories', label: 'Repositories' },
  ];

  // On a phone the strip is wider than the screen: start it at the room he is in.
  let strip: HTMLElement;
  onMount(() => {
    const at = strip.querySelector<HTMLElement>('[aria-current]');
    if (at) strip.scrollLeft = at.offsetLeft + at.offsetWidth - strip.clientWidth + 16;
  });
</script>

<nav class="jump" aria-label="Shipping pages">
  <div class="inner" bind:this={strip}>
    {#each ROOMS as r (r.id)}
      <a href={r.href} aria-current={r.id === here ? 'page' : undefined}>{r.label}</a>
    {/each}
  </div>
</nav>
