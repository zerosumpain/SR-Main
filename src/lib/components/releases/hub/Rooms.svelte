<script lang="ts">
  // The owner's four pages about shipping, under the cover of each of them.
  // Nobody else is offered this strip: the other three are not theirs to open.
  type Room = 'log' | 'cost' | 'repositories' | 'pulls';
  let { here }: { here: Room } = $props();

  const ROOMS: { id: Room; href: string; label: string }[] = [
    { id: 'log', href: '/releases', label: 'The log' },
    { id: 'cost', href: '/releases/cost', label: 'What it cost' },
    { id: 'repositories', href: '/releases/repositories', label: 'Repositories' },
    { id: 'pulls', href: '/releases/pulls', label: 'Pull requests' },
  ];
</script>

<nav class="jump" aria-label="Shipping pages">
  <div class="inner">
    {#each ROOMS as r (r.id)}
      <a href={r.href} aria-current={r.id === here ? 'page' : undefined}>{r.label}</a>
    {/each}
  </div>
</nav>
