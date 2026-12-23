<script lang="ts">
  // What he said yes to, each on a line with five stops. The big disc is where
  // it has got to; the last stop is the check a month after it goes live.
  import { STOPS, type LineItem } from '$lib/site-review/view';

  let { items }: { items: LineItem[] } = $props();
</script>

<div class="line" style="--stops: {STOPS.length}">
  <ol class="stops" aria-hidden="true">{#each STOPS as s (s)}<li>{s}</li>{/each}</ol>
  <ol class="rows">
    {#each items as i (i.slug)}
      <li>
        <div class="what">
          <h3><a href="/jkai/develop/backlog?item={encodeURIComponent(i.slug)}">{i.title}</a></h3>
          <p>{i.where}</p>
          {#if i.promise && !i.worked}<p class="soft">{i.promise}</p>{/if}
          {#if i.link}<a class="cta" href={i.link} rel="noopener">Test it</a>{/if}
        </div>
        <div class="track" aria-hidden="true" style="--at: {i.stop}">
          {#each STOPS as s, n (s)}<i class:past={n < i.stop} class:here={n === i.stop} data-worked={n === 4 ? i.worked : null}></i>{/each}
        </div>
      </li>
    {/each}
  </ol>
</div>

<style>
  ol { list-style: none; margin: 0; padding: 0; }
  .line { --cols: minmax(0, 5fr) minmax(0, 6fr); --gap: clamp(20px, 3vw, 48px); }
  .stops { display: grid; grid-template-columns: repeat(var(--stops), minmax(0, 1fr)); width: calc((100% - var(--gap)) * 6 / 11); margin: 0 0 12px auto; font-size: var(--fs-body-sm); font-weight: 600; text-align: center; }
  .rows > li { display: grid; grid-template-columns: var(--cols); align-items: center; gap: 14px var(--gap); padding: 18px 0 20px; border-top: 4px solid var(--p-text); }
  h3 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); line-height: 1.12; letter-spacing: -0.03em; }
  h3 a { color: inherit; text-decoration: none; }
  h3 a:hover { text-decoration: underline; text-decoration-thickness: 3px; text-underline-offset: 0.18em; }
  p { margin: 6px 0 0; line-height: 1.4; }
  .soft { color: var(--p-soft); }
  .cta { margin-top: 14px; }
  .track { position: relative; display: grid; grid-template-columns: repeat(var(--stops), minmax(0, 1fr)); align-items: center; justify-items: center; height: 48px; }
  .track::before, .track::after { content: ''; position: absolute; left: 10%; top: 50%; translate: 0 -50%; }
  .track::before { width: 80%; height: 2px; background: var(--p-text); }
  .track::after { width: calc(var(--at) * 20%); height: 8px; background: var(--p-text); }
  .track i { z-index: 1; box-sizing: border-box; width: 18px; height: 18px; border-radius: 50%; border: 2px solid var(--p-text); background: var(--p-ground); }
  .track .past { background: var(--p-text); }
  .track .here { width: 44px; height: 44px; border-width: 8px; background: var(--p-mark); }
  /* The verdict: a full disc worked, half of one partly, an empty one did not. */
  .track [data-worked='worked'] { background: var(--p-text); }
  .track [data-worked='partly'] { background: linear-gradient(90deg, var(--p-text) 50%, var(--p-mark) 50%); }
  @media (max-width: 820px) {
    .stops { width: 100%; font-size: var(--fs-label); }
    .rows > li { grid-template-columns: minmax(0, 1fr); }
    .track { order: -1; }
  }
</style>
