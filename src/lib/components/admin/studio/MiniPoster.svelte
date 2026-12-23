<script lang="ts">
  // A poster the size of a stamp: a flat ground, a word set as a poster sets
  // it, and its two marks. Drawn from the design's own colours and face.
  import type { GroundRoles } from '$lib/design/paint-mix';
  import { longestEms } from '$lib/design/word-width';

  interface Props {
    roles: GroundRoles;
    word: string;
    /** The headline face and weight of the design it stands for. */
    face?: string;
    weight?: number;
    tall?: boolean;
  }
  let { roles, word, face, weight = 800, tall = false }: Props = $props();
</script>

<span class="mp" class:tall style="--g: {roles.ground}; --t: {roles.text}; --m: {roles.mark}; --n: {roles.mark2}; --w: {weight}; {face ? `--font-display: ${face}` : ''}" aria-hidden="true">
  <span class="word" style="--em: {longestEms(word.split(/\s+/))}">{word}</span>
  <span class="marks"><i></i><i></i></span>
</span>

<style>
  .mp {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 6px;
    box-sizing: border-box;
    container-type: inline-size;
    width: 100%;
    min-height: 52px;
    padding: 8px;
    overflow: hidden;
    color: var(--t);
    background: var(--g);
  }
  .tall {
    min-height: 74px;
  }
  .word {
    font-family: var(--font-display);
    font-weight: var(--w);
    /* A long word gets smaller; it does not break. */
    font-size: min(var(--fs-label), calc(94cqi / var(--em)));
    line-height: 0.95;
    letter-spacing: -0.03em;
    text-align: left;
    text-transform: var(--case-title);
  }
  .marks {
    display: flex;
    gap: 4px;
  }
  i {
    width: 9px;
    height: 9px;
    background: var(--m);
  }
  i + i {
    border-radius: 100px;
    background: var(--n);
  }
</style>
