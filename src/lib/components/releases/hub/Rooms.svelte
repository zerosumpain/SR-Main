<script lang="ts">
  // The owner's four pages about shipping, under the cover of each of them.
  // Nobody else is offered this strip: the other three are not theirs to open.
  import { onMount } from 'svelte';

  type Room = 'log' | 'cost' | 'repositories' | 'pulls';
  let { here }: { here: Room } = $props();

  const ROOMS: { id: Room; href: string; label: string }[] = [
    { id: 'log', href: '/releases', label: 'The log' },
    { id: 'cost', href: '/releases/cost', label: 'What it cost' },
    { id: 'repositories', href: '/releases/repositories', label: 'Repositories' },
    { id: 'pulls', href: '/releases/pulls', label: 'Pull requests' },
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
