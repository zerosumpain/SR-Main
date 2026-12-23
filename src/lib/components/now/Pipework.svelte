<script lang="ts">
  // Which models did the week's thinking: a lane of pipe each, as wide as its
  // share of the calls, running down to a paddle wheel. The week's tokens are
  // on a shelf beside it, in copies of War and Peace. The names and the shares
  // are a real list, laid out so the wheels stand over it (LABELS and STAGE).
  import { percent, type NowMachines } from '$lib/now/now';
  import { eachWords, full, noise, plural, tally } from '$lib/now/maths';
  import { dotWorth, LABELS, laneFor, PHONE, PIPE_PAINTS, pipework, SHELF_CAP, STAGE, warAndPeace, wheelSize } from '$lib/now/pipes';
  import { useStage } from '$lib/now/stage.svelte';
  import { useSiteTheme } from '$lib/theme/site-theme.svelte';
  import Drawing from './Drawing.svelte';
  import Fact from './Fact.svelte';
  import Key from './Key.svelte';
  import Poster from './Poster.svelte';

  interface Props {
    /** One to five of them, largest first, "others" last. */
    week: { models: NowMachines['models']; calls: number; tokens: number } | null;
  }
  let { week }: Props = $props();

  const stage = useStage();
  const theme = useSiteTheme();
  const models = $derived((week?.models ?? []).slice(0, PIPE_PAINTS.length));
  const most = $derived(Math.max(0.0001, ...models.map((m) => m.share)));
  const lane = $derived(laneFor(models.length, theme?.value !== 'day'));
  const data = $derived({ shares: models.map((m) => m.share), calls: week?.calls ?? 0, lane });
  const worth = $derived(dotWorth(week?.calls ?? 0));
  const copies = $derived(warAndPeace(week?.tokens ?? 0));
  const shelf = $derived(tally(Math.max(copies > 0 ? 1 : 0, Math.round(copies)), SHELF_CAP));
  const spines = ['pale', 'cream', 'orange', 'pale', 'leaf', 'cream', 'ink'] as const;
</script>

<Poster id="models" ground="petrol" label="AI models, the week to midnight" tall={models.length > 0} quiet={week ? null : 'The pipes are there. I just cannot see what is in them.'}>
  {#if week && models.length}
    <div class="works" style="--labels: {LABELS}px; --stage: {STAGE}px; --n: {Math.max(2, models.length)}">
      <div class="top">
        <div class="lead">
          <h3 class="title">Who does the thinking</h3>
          <p class="say">Each pipe is as wide as that model's share of the week's <b>{full(week.calls)}</b> {plural(week.calls, 'call')}.</p>
          <Key colour="text" round>{eachWords('dot', worth, 'call', 'calls')}, at the week's average pace, with a day squeezed into a minute</Key>
        </div>
        <div class="shelf">
          <Fact value={week.tokens}>{plural(week.tokens, 'token')} that week, the bits of words a model reads and writes</Fact>
          {#if shelf.marks}
            <div class="books" data-cut-part="books" aria-hidden="true" {@attach stage?.arrive}>
              {#each { length: shelf.marks }, i}<i class:pull={i % 7 === 3} style="--c: var(--c-{spines[i % spines.length]}); --h: {Math.round(76 + noise(i, 4) * 24)}%; --i: {i}"></i>{/each}
            </div>
            <p class="sub">{copies < 0.95 ? 'Not quite one copy' : `About ${full(Math.round(copies))} ${plural(Math.round(copies), 'copy', 'copies')}`} of War and Peace, at roughly three words to four tokens.{shelf.per > 1 ? ` One book here is ${full(shelf.per)} of them.` : ''}</p>
          {/if}
        </div>
      </div>
      <div class="list">
      <div class="art" data-cut-from={PIPE_PAINTS[lane]}><Drawing painting={pipework} {data} /></div>
      <ol>
        {#each models as m (m.name)}
          <li style="--share: {m.share}; --r: {wheelSize(m.share, most)}; --bundle: {PHONE.bundle}; --wheel: {PHONE.wheel}; --gap: {PHONE.gap}px"><b>{percent(m.share)}</b><span class="name">{m.name}</span></li>
        {/each}
      </ol>
      </div>
    </div>
  {:else}
    <h3 class="title">Who does the thinking</h3>
    <p class="say">No calls recorded this week. Peace and quiet.</p>
  {/if}
</Poster>

<style>
  .works { position: relative; flex: 1; display: flex; flex-direction: column; margin: 0 calc(var(--pad) * -1) calc(var(--pad) * -1); padding: 0 var(--pad); }
  .list { margin-top: auto; }
  .art { position: absolute; inset: calc(-1 * var(--pad) - 42px) 0 0; pointer-events: none; }
  .top { position: relative; z-index: 1; display: flex; justify-content: space-between; gap: 40px; padding-right: clamp(150px, 15cqi, 250px); }
  .lead { flex: 1 1 0; min-width: 0; display: grid; align-content: start; gap: 14px; }
  .title { --title: clamp(2.5rem, 6.2cqi, 6.5rem); }
  .lead b { font-weight: 700; }
  .shelf { flex: none; width: 26cqi; }
  .books { display: flex; align-items: flex-end; gap: 2px; height: 66px; margin-top: 14px; border-bottom: 4px solid var(--p-text); }
  .books i { flex: 0 1 15px; height: var(--h); background: linear-gradient(var(--c-petrol), var(--c-petrol)) 50% 9px / 60% 2px no-repeat, linear-gradient(var(--c-petrol), var(--c-petrol)) 50% 14px / 60% 2px no-repeat, var(--c); border-radius: 2px 2px 0 0; transition: transform 0.7s cubic-bezier(0.2, 0.8, 0.2, 1) calc(var(--i) * 45ms), opacity 0.2s calc(var(--i) * 45ms); }
  .books:global([data-wait]) i { transform: translateY(-90px); opacity: 0; }
  /* Now and then somebody looks at one and puts it back. */
  .books .pull { animation: pull 9s ease-in-out calc(3s + var(--i) * 0.6s) infinite; }
  @keyframes pull { 0%, 78%, 100% { transform: none; } 84%, 92% { transform: translateY(-18px); } }
  .shelf .sub { margin-top: 10px; font-size: var(--fs-body-sm); }
  ol { display: flex; margin: 0; padding: calc(var(--stage) + 6px) calc(clamp(90px, 10cqi, 170px) + 40px) 0 0; list-style: none; }
  li { flex: 1 1 0; max-width: calc(100% / var(--n)); min-width: 0; height: calc(var(--labels)); position: relative; z-index: 1; padding: 14px 12px 0 0; }
  li b { display: block; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(2.375rem, 4.4cqi, 4rem); letter-spacing: var(--tracking-title); line-height: 1; }
  .name { display: block; margin-top: 6px; font-size: var(--fs-body-lg); line-height: 1.25; }
  @media (max-width: 820px) {
    .list { position: relative; margin: 26px calc(var(--pad) * -1) 0; border-top: 4px solid var(--p-text); }
    .art { inset: 0; }
    ol { display: block; padding: 0 20px 24px; }
    /* As high as the wheel beside it: the sum is layPipes's. */
    li { display: flex; flex-direction: column; justify-content: center; max-width: none; height: calc((var(--wheel) * 2 * var(--r) + var(--bundle) * var(--share)) * 1cqi + var(--gap)); padding: calc(var(--bundle) * var(--share) * 1cqi + 12px) calc(var(--bundle) * 1cqi) 0 calc(var(--wheel) * 2cqi + 16px); }
    .top { flex-direction: column; gap: 26px; padding-right: 0; }
    .shelf { width: auto; }
  }
</style>
