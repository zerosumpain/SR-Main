<script lang="ts">
  let { title }: { title: string[] } = $props();
</script>

<h1>{title.join(' ')}</h1>
