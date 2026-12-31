<script lang="ts">
  import type { Snippet } from 'svelte';
  let { head, children }: { head?: Snippet; children: Snippet } = $props();
</script>

{@render head?.()}
{@render children()}
