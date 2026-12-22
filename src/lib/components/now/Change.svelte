<script lang="ts">
  // "+2 since the last check", for a few seconds after a check that found
  // something. It keeps its line when it has nothing to say, so a change never
  // moves the words around it.
  import { onMount, untrack } from 'svelte';

  interface Props {
    value: number | null | undefined;
    /** What to say about a difference, or null to say nothing. */
    say: (by: number) => string | null;
  }
  let { value, say }: Props = $props();

  const SHOWN_MS = 6500;
  let words = $state<string | null>(null);
  let last: number | null = untrack(() => value ?? null);
  let timer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    const now = value ?? null;
    untrack(() => {
      const by = now !== null && last !== null ? now - last : 0;
      last = now;
      const next = by ? say(by) : null;
      if (!next) return;
      words = next;
      clearTimeout(timer);
      timer = setTimeout(() => (words = null), SHOWN_MS);
    });
  });
  onMount(() => () => clearTimeout(timer));
</script>

<span class="change" aria-hidden="true">{#if words}<span>{words}</span>{/if}</span>

<style>
  .change { display: block; height: 1.75rem; font-family: var(--font-mono); font-size: var(--fs-label); font-weight: 500; line-height: 1.75rem; }
  .change span { display: inline-block; padding: 0 8px; background: var(--p-text); color: var(--p-ground); animation: up 0.5s cubic-bezier(0.2, 0.8, 0.2, 1); }
  @keyframes up { from { transform: translateY(60%); opacity: 0; } }
</style>
