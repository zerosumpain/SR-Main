<script lang="ts">
  // THE RECORD, for a reader who is not the owner: every change this page may
  // describe, under the day it went live.
  //
  // The list is COMPLETE: no paging. It is an archive meant to be read straight
  // through and indexed, so nothing in it waits for a script or a scroll: an
  // IntersectionObserver gate left this page blank once.
  import type { ShowcaseItem } from '$lib/releases/public';
  import Day from './Day.svelte';
  import Entry from './Entry.svelte';

  interface Props {
    items: ShowcaseItem[];
    /** Surfaces this viewer can open; the rest print as text (see the loader). */
    linkable: readonly string[];
    today: string;
  }
  let { items, linkable, today }: Props = $props();
  const openable = $derived(new Set(linkable));

  const groups = $derived.by(() => {
    const by = new Map<string, ShowcaseItem[]>();
    for (const it of items) {
      const day = it.deployedAt.slice(0, 10);
      const list = by.get(day);
      if (list) list.push(it);
      else by.set(day, [it]);
    }
    return [...by.entries()].map(([day, group]) => ({ day, items: group }));
  });
</script>

{#each groups as g (g.day)}
  <Day day={g.day} {today} count={g.items.length} one="change">
    {#each g.items as item (item.title + item.version)}
      <Entry kinds={[item.kind]} title={item.title} summary={item.summary}>
        {#snippet facts()}
          <span class="ver">{item.version}</span>
          {#each item.surfaces.slice(0, 5) as s (s)}
            {#if openable.has(s)}<a href={s}>{s}</a>{:else}<span>{s}</span>{/if}
          {/each}
        {/snippet}
      </Entry>
    {/each}
  </Day>
{:else}
  <div class="empty"><p class="kicker">Nothing here</p><p>Nothing matches that. Take a filter off, or look for something else.</p></div>
{/each}

<style>
  .ver { font-family: var(--font-mono); font-size: var(--fs-label-xs); }
  /* A route path is one unbreakable word, and can be longer than a phone is wide. */
  a, span { min-width: 0; overflow-wrap: anywhere; }
  a { color: var(--accent-ink); text-underline-offset: 3px; }
</style>
