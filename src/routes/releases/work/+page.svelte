<script lang="ts">
  import WorkDesk from '$lib/components/releases/hub/WorkDesk.svelte';

  let { data } = $props();
</script>

<svelte:head>
  <title>On the way · Shipped</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<WorkDesk desk={data.desk} />
