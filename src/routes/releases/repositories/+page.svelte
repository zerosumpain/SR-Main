<script lang="ts">
  import RepositoriesDesk from '$lib/components/releases/hub/RepositoriesDesk.svelte';

  let { data } = $props();
</script>

<svelte:head>
  <title>Repositories · Shipped</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<RepositoriesDesk footprint={data.footprint} spend={data.spend} released={data.released} />
