<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // The /home family's page frame — House is a WORKBENCH (decision 1), so it
  // opens under the design system's slim ink title band, carries a jump row
  // when a page has in-page views, and lays its content out in the system's
  // vocabulary (`sr-system.css`, fenced under PageFrame's `.sr-page`).
  //
  // Before 2026-12-12 this frame wore the daydream vocabulary (`DsVocab`) and
  // its own lede: ink painted with --text-primary, an outlined second title
  // line, hand-written cream alphas. The system's vocabulary is that same
  // vocabulary promoted and night-safe, so the pages inside moved without a
  // markup change. The outlined line went: one title treatment, sitewide.
  //
  // The sub-pages are ROUTES and the site bar's section strip is how you move
  // between them; `tabs` is only for a view inside one page (the voice log's
  // Overview / Log).
  import type { Snippet } from 'svelte';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import HomeCheck from './HomeCheck.svelte';

  interface SummaryCell {
    label: string;
    value: string;
    sub?: string | null;
  }
  interface Tab {
    id: string;
    label: string;
    count?: number;
  }

  let {
    path,
    kicker,
    title,
    standfirst,
    summary = [],
    tabs = [],
    active = null,
    ontab,
    footer = [],
    navBack = true,
    children,
  }: {
    /** Rendered after `strangeramblings.com`, e.g. `/home/voice`. */
    path: string;
    kicker: string;
    /** One or two lines. */
    title: [string, string] | [string];
    standfirst: string;
    /** Up to four cells on the right of the title band. */
    summary?: SummaryCell[];
    tabs?: Tab[];
    active?: string | null;
    ontab?: (id: string) => void;
    footer?: string[];
    /**
     * Whether the site bar offers "one level up". False for a household
     * viewer on /home/people: its parent, /home, needs the `home` area, and
     * without it the link would bounce them to the front page.
     */
    navBack?: boolean;
    children: Snippet;
  } = $props();
</script>

{#snippet jump()}
  <nav class="jump" aria-label="Views">
    <div class="inner">
      {#each tabs as t (t.id)}
        <button
          type="button"
          aria-current={active === t.id ? 'page' : undefined}
          onclick={() => ontab?.(t.id)}
        >
          {t.label}{#if t.count}<span class="count">{t.count}</span>{/if}
        </button>
      {/each}
    </div>
  </nav>
{/snippet}

<PageFrame type="workbench" {path} themed {navBack} {footer}>
  <Layout tools={tabs.length ? jump : undefined}>
    {#snippet head()}
      <TitleBand {kicker} {title} strap={standfirst} {summary} />
    {/snippet}
    <HomeCheck />
    {@render children()}
  </Layout>
</PageFrame>
