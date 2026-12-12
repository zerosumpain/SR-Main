<script lang="ts">
  // RETIRED fork (2026-12-12): this was a near-copy of /health's section head
  // with its own sizes. It now renders THE section head
  // (`$lib/components/sr/SectionHead.svelte`), keeping only this fork's wider
  // default standfirst, so every importer reads the same. New code imports the
  // sr one directly.
  import type { Snippet } from 'svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';

  interface Props {
    kicker: string;
    title: string[];
    strap?: string | null;
    dark?: boolean;
    strapCh?: number;
    aside?: Snippet;
  }

  let { kicker, title, strap = null, dark = false, strapCh = 44, aside = undefined }: Props = $props();
</script>

<SectionHead {kicker} {title} {strap} {dark} {strapCh} {aside} />
