<script lang="ts">
  // What kind of change it was, on the paint its containers have in the yard.
  import { KIND_LABEL, type ReleaseItemKind } from '$lib/releases/types';
  import { paintOf } from '$lib/releases/yard';

  let { kind }: { kind: string } = $props();
  const paint = $derived(paintOf(kind));
</script>

<span class="kt" class:dark={paint === 'ink'} style="--paint: var(--c-{paint})">{KIND_LABEL[kind as ReleaseItemKind] ?? kind}</span>

<style>
  .kt {
    display: inline-block;
    padding: 2px 8px 3px;
    background: var(--paint);
    color: var(--c-ink);
    font-family: var(--font-body);
    font-size: var(--fs-label);
    font-weight: 700;
    line-height: 1.3;
    white-space: nowrap;
  }
  /* The ink one stands on an ink page by night, so it has an edge. */
  .dark { color: var(--c-cream); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c-cream) 45%, var(--c-ink)); }
</style>
