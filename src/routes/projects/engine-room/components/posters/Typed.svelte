<script lang="ts">
  // Nothing here is typed by hand: the three places the study's facts come from, each a slab
  // that points at the page it ends up on, and what stops the page lying.
  import Poster from '$lib/components/now/Poster.svelte';
  import { useStage } from '$lib/now/stage.svelte';
  import { app } from '../../lib/appState.svelte';
  import { OVERVIEW_COPY as C } from '../../lib/story';

  const arrive = useStage()?.arrive;
  const SOURCES = [
    { name: 'Feature code', what: 'names, limits and schedules', how: 'imported at every deploy', on: 'petrol' },
    { name: 'Database', what: 'live totals, never anyone’s data', how: 're-read every few minutes', on: 'orange' },
    { name: 'App source', what: 'tabs, widgets and permissions', how: 'read from its Swift', on: 'olive' },
  ] as const;
</script>

<Poster id="er-typed" ground="ink" label="Why you can believe the numbers">
  <div class="typed">
    <div class="t-words">
      <h3 class="title">Nothing here is typed by hand</h3>
      <p class="say">{app.narrative === 'eli5' ? C.trust.plain : C.trust.eng}</p>
    </div>
    <div class="flow" {@attach arrive}>
      <ul>
        {#each SOURCES as s, i (s.name)}
          <li data-ground={s.on} style="--i: {i}"><b>{s.name}</b><span>{s.what}, {s.how}</span></li>
        {/each}
      </ul>
      <div class="sheet-of" data-ground="cream" data-cut-from>
        <b>This page</b>
        <span>put together from all three, every time it’s served</span>
        <i style="--w: 92%"></i><i style="--w: 74%"></i><i style="--w: 86%"></i><i style="--w: 40%"></i>
      </div>
    </div>
    <p class="stop"><svg viewBox="0 0 60 60" aria-hidden="true"><path d="M18 0H42L60 18V42L42 60H18L0 42V18Z" fill="var(--c-burnt)" /><path d="M14 24H46V36H14Z" fill="var(--c-paper)" /></svg>
      <span class="say"><b>If a feature changes and the words don’t,</b> the site refuses to build, so the page can’t quietly lie.</span></p>
  </div>
</Poster>

<style>
  .typed { flex: 1; display: flex; flex-direction: column; justify-content: space-between; gap: clamp(16px, 2.6svh, 36px); }
  .t-words { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 18px clamp(28px, 4cqi, 64px); }
  .title { --title: clamp(2.75rem, min(6.6cqi, 11svh), 7.5rem); flex: 1.35 1 420px; }
  .t-words .say { flex: 1 1 320px; font-size: var(--fs-body-lg); }
  .flow { display: flex; align-items: stretch; }
  ul { flex: 2.2 1 0; min-width: 0; list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
  li { display: grid; gap: 4px; align-content: center; min-height: clamp(68px, 10svh, 120px); padding: 8px 90px 10px 22px; clip-path: polygon(0 0, calc(100% - 64px) 0, 100% 50%, calc(100% - 64px) 100%, 0 100%); transition: transform 0.9s cubic-bezier(0.2, 0.9, 0.2, 1) calc(var(--i) * 0.12s); }
  .flow:global([data-wait]) li { transform: translateX(-104%); }
  li b, .sheet-of b { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(1.625rem, 3cqi, 3rem); line-height: 1; letter-spacing: var(--tracking-title); text-transform: uppercase; }
  li span, .sheet-of span { font-size: var(--fs-body); line-height: 1.35; }
  .sheet-of { flex: 1 1 0; min-width: 0; display: grid; align-content: start; gap: 12px; padding: 24px 24px 28px; clip-path: polygon(0 0, calc(100% - 56px) 0, 100% 56px, 100% 100%, 0 100%); }
  .sheet-of i { width: var(--w); height: 12px; background: var(--p-line); }
  .stop { margin: 0; display: flex; align-items: center; gap: 18px; }
  .stop svg { flex: none; width: 54px; height: 54px; }
  @media (max-width: 820px) {
    .flow { flex-direction: column; gap: 10px; }
    ul, .sheet-of { flex: none; }
    li { padding-right: 70px; clip-path: polygon(0 0, 100% 0, 100% calc(100% - 12px), 54% calc(100% - 12px), 50% 100%, 46% calc(100% - 12px), 0 calc(100% - 12px)); padding-bottom: 22px; }
    .stop { align-items: flex-start; }
  }
</style>
