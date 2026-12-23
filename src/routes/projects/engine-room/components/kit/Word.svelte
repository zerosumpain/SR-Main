<script lang="ts">
  // Word — a title set as wide as its poster, whatever the word. Its size comes from the
  // width of its letters (lib/type), so the server gets it right and nothing jumps.
  // `cap` stops a short word growing past the height there is for it.
  import { emVar, wordEms } from '$lib/design/word-width';

  interface Props {
    text: string;
    level?: 1 | 2 | 3;
    /** Any CSS length. */
    cap?: string;
    id?: string;
  }
  let { text, level = 1, cap = '42svh', id }: Props = $props();
</script>

<svelte:element this={`h${level}`} class="word" {id} style="--em: {emVar(wordEms(text))}; --cap: {cap}">{text}</svelte:element>

<style>
  .word { margin: 0 0 0 -0.04em; font-family: var(--font-display); font-weight: var(--font-display-weight); text-transform: uppercase; white-space: nowrap;
    font-size: min(var(--cap), calc(var(--word-fit, calc(100cqi - 2 * var(--gutter))) / var(--em) * 0.99)); line-height: 0.76; letter-spacing: var(--tracking-title); padding-block: 0.02em 0.04em; }
</style>
