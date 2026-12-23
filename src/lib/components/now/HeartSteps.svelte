<script lang="ts">
  // My heart rate and today's steps. Both are read once, with the page, and
  // are never in /api/now. The pulse is printed only when readPulse says
  // 'fresh'; otherwise there is no reading, and nothing here may say how long
  // that has been so.
  import type { Pulse } from '$lib/now/pulse';
  import { body, prints, ROUND } from '$lib/now/heart';
  import { full, plural } from '$lib/now/maths';
  import { readAt } from '$lib/now/vitals';
  import Drawing from './Drawing.svelte';
  import Fact from './Fact.svelte';
  import Figure from './Figure.svelte';
  import Key from './Key.svelte';
  import Poster from './Poster.svelte';

  /** `opened` is when the page's data was put together. */
  let { pulse, steps, opened }: { pulse: Pulse; steps: number | null; opened: string } = $props();
  const bpm = $derived(pulse.state === 'fresh' ? pulse.bpm : null);
  const each = $derived(prints(steps).per);
</script>

<Poster id="me" ground="ink" label="Me, today">
  {#snippet key()}{#if steps}<Key colour="text" w={9} h={14} round>One footprint, {full(each)} steps. Once round, {full(each * ROUND)}.</Key>{/if}{/snippet}
  <div class="me">
    <div class="body" data-cut-from data-cut-to data-cut-part="heart">
      <Drawing painting={body} data={{ bpm, steps }} />
      <div class="rate" class:none={bpm === null}>
        {#if pulse.state === 'fresh'}
          <Figure value={pulse.bpm} hero />
          <p class="say">beats a minute,<br />at {readAt(pulse.at, opened)}</p>
        {:else}
          <p class="say">No recent heart rate.</p>
        {/if}
      </div>
    </div>
    <div class="steps"><Fact value={steps}>{#if steps === null}steps today. The count isn't answering just now.{:else}{plural(steps, 'step')} so far today, from my watch{/if}</Fact></div>
    <p class="sub aside">{#if bpm !== null}The circle beats at the last rate my watch sent.{/if}{' '}Both were read when you opened the page and stay as they are. <a href="/health">More of the health record</a></p>
  </div>
</Poster>

<style>
  .me { --ring: min(100svh - var(--site-nav-height) - 70px, 62cqi); position: relative; flex: 1; display: flex; align-items: flex-end; justify-content: space-between; gap: 40px; min-height: 620px; }
  .body { position: absolute; left: 50%; top: 50%; width: max(600px, var(--ring)); aspect-ratio: 1; translate: -50% calc(-50% - 14px); }
  .rate { --hero-fit: 25cqi; --hero-max: 13rem; position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-align: center; color: var(--c-ink); }
  .rate.none { color: var(--p-text); }
  .none .say { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-sm); line-height: 1.05; letter-spacing: -0.04em; width: 9.5cqi; min-width: 180px; }
  .steps, .aside { position: relative; flex: 0 1 19cqi; min-width: 0; }
  .steps :global(.fact) { font-size: clamp(3rem, 6cqi, 5.5rem); }
  @media (max-width: 1100px) {
    .me { flex-direction: column; align-items: stretch; justify-content: flex-start; gap: 20px; min-height: 0; }
    .body { position: relative; left: auto; top: auto; translate: none; width: min(100cqi - 16px, 640px); margin: 6px auto 8px; }
    .rate { --hero-fit: 29cqi; }
    /* The words stay inside the disc, which is just over half the drawing. */
    .rate:not(.none) .say { width: min(38cqi, 240px); text-wrap: balance; }
    .steps, .aside { flex: none; }
    .steps :global(.fact) { font-size: clamp(3.5rem, 18cqi, 6rem); }
  }
</style>
