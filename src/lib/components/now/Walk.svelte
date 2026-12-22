<script lang="ts">
  // Kilometres on foot this year, as one long folded line on a fixed scale. It
  // starts again from nought every January, and 46 km must look like 46 km.
  import { full, plural } from '$lib/now/maths';
  import { END_TO_END, FOLD, trackFor, walk, walkWords } from '$lib/now/walk';
  import Drawing from './Drawing.svelte';
  import Figure from './Figure.svelte';
  import Key from './Key.svelte';
  import Poster from './Poster.svelte';

  let { km, steps }: { km: number | null; steps: number | null } = $props();
  const far = $derived(km === null ? 0 : Math.max(0, Math.round(km)));
  const track = $derived(trackFor(far));
  const beside = $derived(walkWords(far));
  const { rows, short, from } = FOLD.wide;
  const hole = `--top: ${(short[0] / rows) * 100}%; --high: ${((short[1] - short[0] + 1) / rows) * 100}%; --side: ${from * 100}cqi`;
</script>

<Poster id="walk" ground="cream" label="On foot, this year" quiet={km === null ? "I did walk. You'll have to take my word for it." : null} bare={km !== null}>
  {#snippet key()}
    <Key colour="text" w={3} h={16}>A notch every {full(track / 25)} km. The whole track is {full(track)}.</Key>
  {/snippet}
  <div class="fold" style={hole}>
    <div class="line" data-cut-from data-cut-to><Drawing painting={walk} data={far} touch /></div>
    <div class="words">
      <Figure value={far} unit="km" hero />
      <p class="say">on foot so far this year{#if steps !== null}, in <b>{full(steps)}</b> {plural(steps, 'step')}{/if}.{#if beside}{' '}{beside}{/if}</p>
      <p class="sub">{#if far > END_TO_END}The line changes colour where the road would run out.{:else if far < 250}It goes back to nought every January.{/if}{' '}From my watch and phone. <a href="/health">More of the health record</a></p>
    </div>
  </div>
</Poster>

<style>
  .fold { position: relative; flex: 1; min-height: 720px; margin-bottom: 18px; }
  .line { position: absolute; inset: 0; touch-action: pan-y; }
  .words { --hero-fit: calc(var(--side) - var(--pad) - 60px); --hero-max: 12.5rem; position: absolute; left: var(--pad); top: var(--top); width: calc(var(--side) - var(--pad) - 40px); height: var(--high); display: flex; flex-direction: column; justify-content: center; gap: 12px; pointer-events: none; }
  .words a { pointer-events: auto; }
  .words b { font-weight: 700; }
  @media (max-width: 820px) {
    .fold { display: flex; flex-direction: column; gap: 24px; min-height: 0; margin-bottom: 22px; }
    .words { --hero-fit: calc(100cqi - 2 * var(--pad)); position: static; width: auto; height: auto; padding: 0 var(--pad); }
    .line { position: relative; inset: auto; order: 1; height: 590px; }
  }
</style>
