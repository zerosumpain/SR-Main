<script lang="ts">
  // The project's own rooms, as the Workbench jump row (design decision D1).
  import { ROUTE } from '$lib/curriculum/query';

  let { current, search = '' }: { current: 'explore' | 'progression' | 'statement'; search?: string } = $props();
</script>

<nav class="jump" aria-label="National curriculum explorer">
  <div class="inner">
    <a href="{ROUTE}{search}" aria-current={current === 'explore' ? 'page' : undefined}>Explore</a>
    <a href="{ROUTE}/progression{search}" aria-current={current === 'progression' ? 'page' : undefined}>Progression</a>
    <a href="{ROUTE}#about-the-data">About the data</a>
  </div>
</nav>
