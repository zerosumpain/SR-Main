<script lang="ts">
  // WeekColumns — my verdicts, week by week, as piles of paper: one sheet for every note,
  // useful at the bottom, not useful above it, and the ones still waiting on me on top.
  // Pick a verdict to bring its sheets forward. The three are told apart by where they lie
  // and how thick they are as well as by colour.
  import { eachWords } from '$lib/now/maths';
  import { useStage } from '$lib/now/stage.svelte';

  interface Week { start: string; useful: number; notUseful: number; undecided: number }
  type Key = 'useful' | 'notUseful' | 'undecided';
  let { weeks }: { weeks: Week[] } = $props();

  const KEYS: Array<{ k: Key; label: string }> = [
    { k: 'useful', label: 'Useful' }, { k: 'notUseful', label: 'Not useful' }, { k: 'undecided', label: 'No verdict yet' },
  ];
  let focus = $state<Key | null>(null);
  const top = $derived(Math.max(1, ...weeks.map((w) => w.useful + w.notUseful + w.undecided)));
  const HIGH = 360;
  /** How high one sheet is, in pixels. */
  const thick = $derived(Math.min(26, HIGH / top));
  const arrive = useStage()?.arrive;
  const week = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const total = (k: Key) => weeks.reduce((n, w) => n + w[k], 0);
</script>

<div class="wc" data-focus={focus ?? ''}>
  <div class="wc-head">
    <div class="er-chips" role="group" aria-label="Bring a verdict forward">
      {#each KEYS as x (x.k)}
        <button class="er-btn quiet" aria-pressed={focus === x.k} onclick={() => (focus = focus === x.k ? null : x.k)}>
          <span class="sw {x.k}" aria-hidden="true"></span>{x.label}, {total(x.k)}
        </button>
      {/each}
    </div>
    <p class="sub">{eachWords('sheet', 1, 'note', 'notes')}</p>
  </div>
  <div class="cols" style="--thick: {thick}px" {@attach arrive}
    role="img" aria-label={weeks.map((w) => `Week of ${week(w.start)}: ${w.useful} useful, ${w.notUseful} not useful, ${w.undecided} undecided`).join('; ')}>
    {#each weeks as w, i (w.start)}
      <div class="col" style="--i: {i}">
        <span class="sum">{w.useful + w.notUseful + w.undecided}</span>
        <div class="pile">
          {#each [...KEYS].reverse() as x (x.k)}<span class="seg {x.k}" style="height: {w[x.k] * thick}px"></span>{/each}
        </div>
        <span class="wk">{week(w.start)}</span>
      </div>
    {/each}
  </div>
</div>

<style>
  .wc-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 28px; margin-bottom: 28px; }
  .sw { width: 22px; height: 10px; }
  .useful { --s: var(--p-mark); }
  .notUseful { --s: var(--p-mark2); }
  .undecided { --s: var(--p-soft); }
  .sw { background: var(--s); }
  .cols { display: flex; gap: clamp(4px, 1cqi, 16px); min-height: 400px; align-items: flex-end; }
  .col { flex: 1 1 0; min-width: 0; display: grid; text-align: center; }
  .pile { display: grid; border-bottom: 12px solid var(--p-text); transition: clip-path 0.8s cubic-bezier(0.2, 0.9, 0.2, 1) calc(var(--i) * 60ms); clip-path: inset(0); }
  .cols:global([data-wait]) .pile { clip-path: inset(100% 0 0); }
  /* Sheets, with a sliver of light between them. */
  .seg { display: block; background: repeating-linear-gradient(to top, var(--s) 0 calc(var(--thick) * 0.78), transparent calc(var(--thick) * 0.78) var(--thick)); transition: opacity 0.3s; }
  .sum { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(1.0625rem, 2.4cqi, 2.25rem); letter-spacing: var(--tracking-title); line-height: 1; padding-bottom: 8px; }
  .wk { padding-top: 10px; font-size: var(--fs-body-sm); line-height: 1.2; }
  [data-focus='useful'] .seg:not(.useful), [data-focus='notUseful'] .seg:not(.notUseful), [data-focus='undecided'] .seg:not(.undecided) { opacity: 0.22; }
  @container (max-width: 700px) { .col:nth-last-child(even) .wk { visibility: hidden; } .wk { white-space: nowrap; margin-inline: -20px; } }
</style>
