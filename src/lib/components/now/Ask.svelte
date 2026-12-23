<script lang="ts">
  // Two halves: Daydream asks, and its question mark is made of the questions;
  // jkai answers, and its exclamation mark is made of the tools it used. The
  // marks stand together in the middle with the words outside them. Never name
  // the tools: the public feed says how many, not which.
  import { answer, badBars, BARS, question, RIBS } from '$lib/now/ask';
  import { percent } from '$lib/now/now';
  import { eachWords, full, plural, tally } from '$lib/now/maths';
  import Drawing from './Drawing.svelte';
  import Figure from './Figure.svelte';
  import Key from './Key.svelte';
  import Quiet from './Quiet.svelte';
  import Track from './Track.svelte';

  interface Props {
    /** Questions are for a week; `worth` is a share of the notes rated in the last `window` days. */
    dream: { questions: number | null; worth: number | null; rated: number; cadence: number; window: number } | null;
    jkai: { steps: number; clean: number | null } | null;
  }
  let { dream, jkai }: Props = $props();
  const asked = $derived(dream?.questions ?? null);
  const failed = $derived(jkai ? badBars(jkai.steps, jkai.clean, 1) : 0);
  const bar = $derived(tally(jkai?.steps, BARS).per);
</script>

<Track id="ask">
  <section class="poster" aria-label="Daydream asks, jkai answers">
    <div class="halves">
      <div class="half asks" data-ground="pale">
        <h2 class="label">Daydream asks, this week</h2>
        {#if dream && asked !== null}
          <div class="art" data-cut-from="asks"><Drawing painting={question} data={{ count: asked, share: dream.worth }} touch /></div>
          <div class="words">
            <Figure value={asked} hero />
            <p class="say">{plural(asked, 'question')} about my life{asked ? '' : ' so far'}. It thinks one up every {full(dream.cadence)} minutes in the day, then checks its own answer.</p>
            <p class="sub">{#if dream.worth !== null}The dot: <b>{percent(dream.worth)}</b> of the {full(dream.rated)} {plural(dream.rated, 'note')} I rated in the last {full(dream.window)} days {dream.rated === 1 ? 'was' : 'were'} worth knowing. The rest is daydreaming.{/if}{' '}<a href="/projects/engine-room/daydream">How it daydreams</a></p>
            {#if asked}<Key colour="text" w={18} h={4}>{eachWords('rib', tally(asked, RIBS).per, 'question', 'questions')}</Key>{/if}
          </div>
        {:else}<Quiet text="Which is a bit rich, for something that asks so many questions." />{/if}
      </div>
      <div class="half answers" data-ground="orange">
        <h2 class="label">jkai answers, the week to midnight</h2>
        {#if jkai}
          <div class="art" data-cut-from="answers"><Drawing painting={answer} data={{ count: jkai.steps, share: jkai.clean }} touch /></div>
          <div class="words">
            <Figure value={jkai.steps} hero />
            <p class="say">{plural(jkai.steps, 'time')} my assistant reached for a tool to answer me.</p>
            <p class="sub">{#if jkai.clean !== null}<b>{percent(jkai.clean)}</b> of them worked.{#if failed}{' '}{#if bar > 1}The pale bars stand for the {full(failed)}{:else}The pale {plural(failed, 'bar')} {failed === 1 ? 'is the one' : `are the ${full(failed)}`}{/if} that didn't.{/if}{/if}{' '}<a href="/projects/engine-room/build/develop#chat">How it builds what I ask for</a></p>
            {#if jkai.steps}<Key colour="text" w={18} h={6}>{eachWords('bar', bar, 'tool used', 'tools used')}</Key>{/if}
          </div>
        {:else}<Quiet text="Answering is the one thing it is for." />{/if}
      </div>
    </div>
  </section>
</Track>

<style>
  .halves { display: flex; }
  .half { --pad: var(--gutter); flex: 1 1 0; min-width: 0; container-type: inline-size; position: relative; display: flex; flex-direction: column; gap: 14px; min-height: max(760px, calc(100svh - var(--site-nav-height))); padding: var(--pad); overflow: clip; }
  .label, .words { position: relative; z-index: 1; }
  .art { flex: 1; min-height: 380px; touch-action: pan-y; }
  .words { --hero-max: 11rem; display: grid; gap: 12px; pointer-events: none; }
  .words a { pointer-events: auto; }
  /* Room beside the mark: the words stand in the corner it leaves free. The widths go with frameOf in ask.ts. */
  @container (min-width: 560px) {
    .art { position: absolute; inset: 0; }
    .words { --hero-fit: 39cqi; --hero-max: 17rem; width: 39cqi; margin-top: auto; }
    .answers .words { margin-left: auto; }
    .answers .label { align-self: flex-end; }
  }
  @media (max-width: 820px) {
    .half { --pad: 14px; min-height: 0; gap: 10px; padding-block: 18px 24px; }
    /* The rail is on this one's side. */
    .answers { padding-right: var(--gutter); }
    .label { min-height: 4.2em; }
    .art { flex: none; height: 74vw; min-height: 0; margin-inline: -8px; }
    .words { --hero-max: 6.5rem; gap: 8px; }
    .words .say { font-size: var(--fs-body); }
    .words .sub { font-size: var(--fs-body-sm); }
  }
</style>
