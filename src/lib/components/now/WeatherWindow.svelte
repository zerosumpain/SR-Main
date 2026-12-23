<script lang="ts">
  // The weather where I am, through a window, with the sun where it really is.
  // The feed sends one of six conditions; it carries made-up defaults for a
  // quiet source, so nothing is read unless `sources.weather` vouches for it.
  import { emVar } from '$lib/design/word-width';
  import { compass, DARKS, frameOf, groundFor, leanOf, lightOf, sky, skyFrom, sunWords, townLines, WEATHER_WORDS } from '$lib/now/sky';
  import type { NowVitals } from '$lib/now/vitals';
  import Drawing from './Drawing.svelte';
  import Fact from './Fact.svelte';
  import Figure from './Figure.svelte';
  import Poster from './Poster.svelte';

  /** Undefined while the page is still asking; null if nothing came back. */
  let { vitals }: { vitals: NowVitals | null | undefined } = $props();
  const town = $derived(vitals?.town?.trim() || null);
  const now = $derived(skyFrom(vitals));
  const weather = $derived(town && now.weather && vitals ? { ...vitals.weather, ...WEATHER_WORDS[now.weather] } : null);
  const light = $derived(lightOf(now.sun, now.dark));
  const name = $derived(townLines(town ?? ''));
  const wide = $derived(frameOf(now.sun, false));
  const small = $derived(frameOf(now.sun, true));
  const degrees = (n: number) => `${n < 0 ? '−' : ''}${Math.abs(n)}°`;
</script>

<Poster id="window" ground={town ? groundFor(light, now.weather) : 'sky'} label="Where I am, to the nearest town" quiet={town ? null : vitals === undefined ? 'Just going to the window to look.' : 'No town to report, so no weather either.'}>
  <div class="view" style="--ground: {wide.ground}px; --ground-s: {small.ground}px; --deepest: {wide.deepest}">
    <div class="scene" data-cut-from data-cut-to><Drawing painting={sky} data={now} /></div>
    <h3 style="--em: {emVar(name.em)}">{#each name.lines as line, i (i)}{#if i}{' '}{/if}<span>{line}</span>{/each}</h3>
    <div class="now">
      {#if weather}
        <div class="temp"><Figure value={Math.round(weather.temp)} format={degrees} hero /></div>
        <div class="says">
          <h4>{weather.name}</h4>
          <p class="say">{light === 'night' ? weather.night : weather.day}{#if now.sun !== null}{' '}{sunWords(now.sun, vitals?.sun?.rising ?? false)}{/if}</p>
        </div>
        <div class="wind">
          <Fact value={Math.round(now.wind)} unit="km/h">{Math.round(now.wind) ? `of wind, from the ${compass(now.from)}. The cups on the mast go round once for every five metres of it.` : 'of wind. The cups on the mast are having a rest.'}</Fact>
        </div>
      {:else}
        <p class="say">I know the town. For the weather I'd have to look out of the window.{#if now.sun !== null}{' '}{sunWords(now.sun, vitals?.sun?.rising ?? false)}{/if}</p>
      {/if}
    </div>
    <p class="sub">A town is as close as this page ever gets.{#if now.weather === 'rain' || now.weather === 'thunderstorm'}{' '}{Math.abs(leanOf(now.wind, now.from)) > 0.05 ? 'The rain leans the way the wind would push it, if you were looking north. ' : ''}I only know that it's raining, not how hard, so don't count the drops.{/if}</p>
    {#if now.sun !== null && now.sun < 0}
      <ul class="darks">
        {#each DARKS as s (s.from)}<li style="--at: {s.from}"><b>{s.from}°</b> {s.says}</li>{/each}
      </ul>
    {/if}
  </div>
</Poster>

<style>
  .view { flex: 1; display: flex; flex-direction: column; align-items: flex-start; gap: 14px; min-height: 720px; padding-bottom: calc(var(--ground) + 156px); }
  .view > :not(.scene, .darks) { position: relative; z-index: 1; }
  .scene { position: absolute; inset: 0; }
  h3 { margin: 0 0 0 -0.04em; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: min(14rem, 22svh, calc((100cqi - 2 * var(--pad)) / var(--em) * 0.97)); line-height: 0.86; letter-spacing: var(--tracking-title); text-transform: uppercase; }
  h3 span { display: block; white-space: nowrap; }
  h4 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-sm); line-height: 1; letter-spacing: -0.04em; }
  .now { --hero-fit: 24cqi; --hero-max: 11rem; display: flex; flex-wrap: wrap; align-items: flex-end; gap: 16px 40px; width: min(100%, 66cqi); }
  .temp { flex: none; }
  .says { flex: 1 1 280px; min-width: 0; display: grid; gap: 8px; }
  .wind { flex: 0 1 17rem; min-width: 0; }
  .sub { width: min(100%, 66cqi); }
  /* The sky behind these is never one colour, so they get the strongest one. */
  .view :global(.sub), :global(#window + .poster .label) { color: var(--p-text); }
  .darks { list-style: none; margin: 0; padding: 0; color: var(--c-cream); font-size: var(--fs-body-sm); }
  .darks li { position: absolute; left: var(--pad); bottom: calc(var(--g, var(--ground)) * (1 - var(--at) / var(--deepest))); translate: 0 calc(100% + 10px); }
  .darks b { display: inline-block; min-width: 34px; font-family: var(--font-mono); font-weight: 500; font-size: var(--fs-label); }
  @media (max-width: 1100px) {
    .now { width: 78cqi; }
  }
  @media (max-width: 820px) {
    .view { min-height: 0; padding-bottom: calc(var(--ground-s) + 300px); }
    .now { --hero-fit: 60cqi; --hero-max: 9rem; flex-direction: column; align-items: stretch; width: 100%; }
    .says, .wind { flex: none; }
    .sub { width: 100%; }
    .darks { --g: var(--ground-s); }
  }
</style>
