<script lang="ts">
  import CostDesk from '$lib/components/releases/hub/CostDesk.svelte';

  let { data } = $props();
</script>

<svelte:head>
  <title>What it cost · Shipped</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<CostDesk spend={data.spend} from={data.from} to={data.to} today={data.today} />
