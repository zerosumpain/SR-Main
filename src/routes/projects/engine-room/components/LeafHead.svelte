<script lang="ts">
  // LeafHead — the opening band of a chapter, on its part's colour.
  //
  // The feature's own name is the H1, set as wide as the page, because that is the word a
  // reader will meet on the real site. Under it, the question the chapter answers and one
  // sentence of answer. The optional art is the chapter's explainer, seen before any
  // instrument.
  import type { Snippet } from 'svelte';
  import { app } from '../lib/appState.svelte';
  import { partById, href, type PartId } from '../lib/nav';
  import Band from './kit/Band.svelte';
  import Word from './kit/Word.svelte';

  interface Props {
    part: PartId;
    title: string;
    /** One sentence. Keep it under thirty words — the instruments make the argument. */
    line: string;
    /** Same sentence without the jargon. */
    lineEli5?: string;
    art?: Snippet;
  }
  let { part, title, line, lineEli5, art }: Props = $props();
  const p = $derived(partById(part));
  const i = $derived(p.leaves.findIndex((l) => l.label === title));
  const leaf = $derived(i >= 0 ? p.leaves[i] : null);
  const eli = $derived(app.narrative === 'eli5');
</script>

<Band ground="part" {part} pad="hero">
  <header class="lh">
    <p class="label">{p.name}{#if i >= 0}, chapter {i + 1} of {p.leaves.length}{/if}</p>
    <Word text={title} cap="40svh" />
    <div class="lh-words">
      {#if leaf}<p class="title lh-ask">{leaf.ask}</p>{/if}
      <div class="lh-line">
        <p class="say">{eli && lineEli5 ? lineEli5 : line}</p>
        <p class="sub"><a href={href(p.id)}>All of {p.name}</a></p>
      </div>
    </div>
  </header>
  {#if art}<div class="lh-art">{@render art()}</div>{/if}
</Band>

<style>
  .lh { display: grid; gap: clamp(18px, 2vw, 30px); }
  .lh-words { display: flex; flex-wrap: wrap; gap: 16px clamp(28px, 4cqi, 64px); padding-top: clamp(14px, 1.6vw, 24px); border-top: 4px solid var(--p-text); }
  .lh-ask { --title: clamp(1.75rem, 3.4cqi, 3.25rem); flex: 1 1 340px; min-width: 0; line-height: 0.98; }
  .lh-line { flex: 1.2 1 340px; min-width: 0; display: grid; gap: 10px; align-content: start; }
  .lh-art { margin-top: clamp(32px, 4vw, 64px); }
</style>
