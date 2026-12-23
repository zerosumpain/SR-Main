<script lang="ts">
  // Masthead — a section's title, as the front page sets one: a short mono label, a headline
  // given as an array of lines so the break is designed, and one standfirst beside it.
  // A line wrapped in *asterisks* is underlined, for the one word that carries the headline.
  import type { Snippet } from 'svelte';
  import { emVar, longestEms } from '$lib/design/word-width';
  import { useStage } from '$lib/now/stage.svelte';

  interface Props {
    kicker?: string;
    lines: readonly string[];
    /** One sentence or two. Beside the headline on wide screens, under it on narrow. */
    strap?: string;
    size?: 'xl' | 'lg' | 'md';
    /** h1 for the page's title, h2 for a section. */
    level?: 1 | 2;
    aside?: Snippet;
    /** The standfirst under the headline, for a masthead that has only a column. */
    stack?: boolean;
  }
  let { kicker, lines, strap, size = 'lg', level = 2, aside, stack = false }: Props = $props();
  const arrive = useStage()?.arrive;

  const parts = (l: string) => l.split(/(\*[^*]+\*)/g).filter(Boolean).map((s) => (s.startsWith('*') ? { hl: true, t: s.slice(1, -1) } : { hl: false, t: s }));
</script>

<header class="mh size-{size}" class:stack style="--em: {emVar(longestEms(lines))}" {@attach arrive}>
  <div class="mh-main">
    {#if kicker}<p class="label">{kicker}</p>{/if}
    <svelte:element this={level === 1 ? 'h1' : 'h2'} class="title">
      {#each lines as l, i (i)}
        <span class="ln"><span class="ln-in" style="--i: {i}">{#each parts(l) as p, k (k)}{#if p.hl}<span class="hl">{p.t}</span>{:else}{p.t}{/if}{/each}</span></span>{' '}
      {/each}
    </svelte:element>
  </div>
  {#if strap || aside}
    <div class="mh-side">
      {#if strap}<p class="say">{strap}</p>{/if}
      {#if aside}{@render aside()}{/if}
    </div>
  {/if}
</header>

<style>
  .mh { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 20px clamp(28px, 4cqi, 64px); margin: 0 0 clamp(28px, 3.5vw, 52px); }
  /* Its lines are broken where they are for a reason, so they shrink before they wrap. */
  .mh-main { container-type: inline-size; flex: 1.6 1 480px; min-width: 0; display: grid; gap: 18px; }
  .mh-main .title { --title: min(1em, calc(100cqi / var(--em) * 0.97)); }
  .mh-side { flex: 1 1 320px; min-width: 0; display: grid; gap: 14px; }
  .stack { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; margin: 0; }
  .ln { display: block; overflow: clip; padding-bottom: 0.06em; margin-bottom: -0.06em; }
  .ln-in { display: inline-block; transition: transform 0.9s cubic-bezier(0.2, 0.9, 0.2, 1) calc(var(--i) * 70ms); }
  .mh:global([data-wait]) .ln-in { transform: translateY(105%); }
  .hl { background: linear-gradient(var(--p-mark), var(--p-mark)) 0 96% / 100% 0.1em no-repeat; }
  .size-xl .mh-main { font-size: clamp(2.75rem, 10cqi, 10rem); }
  .size-lg .mh-main { font-size: clamp(2.5rem, 7.4cqi, 7.5rem); }
  .size-md .mh-main { font-size: clamp(2.125rem, 5.4cqi, 5.5rem); }
</style>
