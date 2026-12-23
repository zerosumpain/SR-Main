<script lang="ts">
  // The week's workflow runs as a hanging cloth, a thread each. The runs that
  // went wrong are the snapped ones; only how many is known, so
  // they are spread about and the words say that where they hang means nothing.
  import { broken, cloth, CROSS_CAP, THREAD_CAP } from '$lib/now/cloth';
  import { percent } from '$lib/now/now';
  import { eachWords, full, plural, tally } from '$lib/now/maths';
  import Drawing from './Drawing.svelte';
  import Figure from './Figure.svelte';
  import Key from './Key.svelte';
  import Poster from './Poster.svelte';

  /** `clean` is the share with no error, null when nothing ran. */
  let { runs }: { runs: { week: number; jobs: number; clean: number | null } | null } = $props();

  const week = $derived(runs?.week ?? 0);
  const jobs = $derived(runs?.jobs ?? 0);
  const bad = $derived(broken(week, runs?.clean ?? null));
  const data = $derived({ runs: week, jobs, bad });
  const thread = $derived(tally(week, THREAD_CAP).per);
  const cross = $derived(tally(jobs, CROSS_CAP).per);
</script>

<Poster id="cloth" ground="cream" label="Workflows, the week to midnight" quiet={runs ? null : "The loom is stopped, or at least it isn't talking to me."}>
  {#snippet key()}
    {#if week}<Key colour="mark2" w={4} h={18}>{eachWords('thread', thread, 'run', 'runs')}</Key>{/if}
    {#if jobs}<Key colour="text" w={18} h={4}>{eachWords('cross thread', cross, 'kind of job', 'kinds of job')}</Key>{/if}
    {#if bad}<Key colour="mark" w={4} h={18}>Snapped</Key>{/if}
  {/snippet}
  <div class="top">
    <div class="total"><Figure value={runs?.week} hero /></div>
    <div class="words">
      {#if week}
        <p class="say">{plural(week, 'job')} ran {week === 1 ? 'itself' : 'themselves'} while I got on with something else.{#if runs?.clean !== null}{' '}<b>{percent(runs?.clean)}</b> of them had no errors{#if bad}, and <b>{full(bad)}</b> snapped{/if}.{/if}</p>
        <p class="sub">{full(jobs)} different {plural(jobs, 'kind')} of job, on a timetable or when something happens.{#if bad}{' '}I spread the snapped {plural(bad, 'one')} about, so where {bad === 1 ? 'it hangs' : 'they hang'} says nothing about when.{/if}{' '}<a href="/projects/engine-room">How they work</a></p>
      {:else}
        <p class="say">jobs ran all week. The rail is up, the thread is ready, and nobody has turned the loom on.</p>
        <p class="sub"><a href="/projects/engine-room">How they work, when they do</a></p>
      {/if}
    </div>
  </div>
  <div class="weave" data-cut-from data-cut-to data-cut-part="weave"><Drawing painting={cloth} {data} touch /></div>
</Poster>

<style>
  .top { --hero-fit: 52cqi; --hero-max: min(21rem, 34svh); display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 14px 48px; }
  .total { flex: none; }
  .words { flex: 1 1 340px; max-width: 46cqi; display: grid; gap: 12px; padding-bottom: 8px; }
  .words b { font-weight: 700; }
  .weave { flex: 1; min-height: 440px; margin: 0 calc(var(--pad) * -1) calc(var(--pad) * -1); }
  @media (max-width: 820px) {
    .top { --hero-fit: calc(100cqi - 2 * var(--pad)); --hero-max: 13rem; }
    .words { flex-basis: 100%; max-width: none; }
    .weave { flex: none; height: 640px; margin-bottom: 0; }
  }
</style>
