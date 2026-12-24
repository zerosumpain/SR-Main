<script lang="ts">
  import PullsDesk from '$lib/components/releases/hub/PullsDesk.svelte';

  let { data } = $props();
</script>

<svelte:head>
  <title>On the way · Shipped</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<PullsDesk desk={data.desk} />
