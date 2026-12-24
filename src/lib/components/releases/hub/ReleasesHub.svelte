<script lang="ts">
  // /releases — what has shipped. One address, two readers.
  //
  //   The cover   SHIPPED, the newest release on the hook, and the yard: a stack
  //               of containers a week, which is also how you pick a date
  //   The log     the filters, then every release under its day
  //
  // Signed out, or a member, the log is the publicly describable changes,
  // complete and indexable. The owner gets every release with its commits,
  // evidence, sessions and the summariser, and a strip to the three pages beside
  // it: what it cost, the repositories and the pull requests.
  //
  // The loader has already built one payload or the other; this component
  // chooses a view over what it was given and never a filter on top of it.
  // `{#if owner}` in a template still ships the bytes to the browser, which is
  // the whole reason the split lives upstream — see the loader's note, and
  // $lib/releases/public-filter for what a release summary can accidentally
  // quote.
  import { invalidateAll } from '$app/navigation';
  import CoverBand from '$lib/components/sr/CoverBand.svelte';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import StatDeck, { type StatTile } from '$lib/components/sr/StatDeck.svelte';
  import CapabilityRecord from './CapabilityRecord.svelte';
  import Landed from './Landed.svelte';
  import LogBar from './LogBar.svelte';
  import ReleaseLog from './ReleaseLog.svelte';
  import Rooms from './Rooms.svelte';
  import Yard from './Yard.svelte';
  import type { ReleasesData } from './types';

  let { data }: { data: ReleasesData } = $props();

  function fmt(n: number): string {
    return n.toLocaleString('en-GB');
  }

  /** `1 entry` / `664 entries`. A filtered view lands on one often enough. */
  function plural(n: number, one: string, many: string): string {
    return `${fmt(n)} ${n === 1 ? one : many}`;
  }

  // The summariser is owned here, so the queue's buttons and each release's own
  // Regenerate share one in-flight flag.
  let busy = $state(false);
  let busyMsg = $state<string | null>(null);

  // A plain `let`, never `$state`: nothing reactive reads it, and a timer
  // handle a function both reads and writes is the documented read-own-write
  // loop that ends in `effect_update_depth_exceeded`.
  let clearTimer: ReturnType<typeof setTimeout> | undefined;

  /** One summariser request. Throws a sentence the owner can act on. */
  async function postSummarise(body: Record<string, unknown>) {
    const res = await fetch('/api/releases/summarise', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result = await res.json().catch(() => null);
    if (res.status === 524) {
      // Cloudflare's page, not ours: the edge gave up at 100s but the server
      // carries on and writes what it finishes.
      throw new Error('Cloudflare timed out at 100s. The server is still working; reload in a minute');
    }
    if (!res.ok || !result) throw new Error(result?.message || `HTTP ${res.status}`);
    return result as {
      processed?: number;
      summarised?: number;
      failed?: number;
      remaining?: number;
      error?: string;
      result?: string;
    };
  }

  function settle(msg: string, linger: boolean) {
    busyMsg = msg;
    clearTimeout(clearTimer);
    // A failure stays on screen until the next action; a success clears.
    if (!linger) clearTimer = setTimeout(() => (busyMsg = null), 4000);
  }

  /** Regenerate one release. */
  async function summarise(body: Record<string, unknown>, label: string) {
    busy = true;
    busyMsg = label;
    try {
      const result = await postSummarise(body);
      await invalidateAll();
      settle(result.remaining ? `${fmt(result.remaining)} still pending` : 'done', false);
    } catch (err) {
      settle(err instanceof Error ? err.message : 'failed', true);
    } finally {
      busy = false;
    }
  }

  // Six releases at three at a time is two model rounds, about 30s: well inside
  // the 100s Cloudflare allows a request. One click used to send 25 in one
  // request, which ran 85-110s and so often came back as "HTTP 524" with the
  // count never refreshed, although the server had done the work.
  const DRAIN_BATCH = 6;
  let draining = $state(false);
  // Plain `let`: only the loop reads it, the template never does.
  let stopRequested = false;

  /** Work through the whole queue in small batches until it is empty, the
   *  owner presses Stop, or a batch summarises nothing (a usage limit or a
   *  model outage will not clear on the next batch, so it stops and says why). */
  async function drain(retryFailed: boolean) {
    busy = true;
    draining = true;
    stopRequested = false;
    clearTimeout(clearTimer);
    busyMsg = retryFailed ? 'retrying…' : 'summarising…';
    let done = 0;
    let failed = 0;
    let remaining = 0;
    let lastError: string | null = null;
    try {
      while (!stopRequested) {
        const r = await postSummarise({ limit: DRAIN_BATCH, ...(retryFailed ? { retryFailed: true } : {}) });
        done += r.summarised ?? 0;
        failed += r.failed ?? 0;
        remaining = r.remaining ?? 0;
        if (r.error) lastError = r.error;
        busyMsg = `${fmt(done)} summarised${failed ? `, ${fmt(failed)} failed` : ''} · ${fmt(remaining)} left`;
        await invalidateAll();
        if (!remaining || !r.processed || !r.summarised) break;
      }
      const tally = `${fmt(done)} summarised${failed ? `, ${fmt(failed)} failed` : ''}`;
      if (lastError && !done) settle(`Stopped: ${lastError}`, true);
      else if (stopRequested) settle(`Stopped · ${tally} · ${fmt(remaining)} left`, false);
      else if (failed) settle(`${tally}. Last error: ${lastError ?? 'unknown'}`, true);
      else settle(remaining ? `${tally} · ${fmt(remaining)} left` : `${tally} · queue empty`, false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'failed';
      settle(done ? `${fmt(done)} summarised, then: ${msg}` : msg, true);
    } finally {
      busy = false;
      draining = false;
    }
  }

  function stopDrain() {
    stopRequested = true;
    busyMsg = 'stopping after this batch…';
  }

  const filtered = $derived.by(() => {
    const f = data.filters;
    const owners = data.mode === 'owner' && (data.filters.repo !== 'all' || data.filters.impact !== 'all' || data.filters.via !== 'all');
    return owners || f.kind !== 'all' || !!(f.q || f.from || f.to);
  });

  /** 8,867,594 is 8.9m on a cover: the exact figure is not the point there. */
  const short = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}m` : fmt(n));

  const figures = $derived.by((): StatTile[] => {
    if (data.mode === 'owner') {
      const t = data.totals;
      return [
        { label: 'Releases', value: fmt(t.releases), sub: filtered ? 'in this view' : 'since the first one' },
        { label: 'Commits', value: fmt(t.commits), sub: `${fmt(t.files)} file changes` },
        { label: 'Lines added', value: short(t.insertions), sub: `${short(t.deletions)} taken out again` },
        { label: 'Lines of code now', value: short(data.source.code), sub: `in ${plural(data.source.repositories, 'repository', 'repositories')}`, href: '/releases/repositories' },
      ];
    }
    const t = data.totals;
    return [
      { label: 'Releases', value: fmt(t.releases), sub: `over ${fmt(t.days)} days` },
      { label: 'Changes', value: fmt(t.shipped), sub: 'described here' },
      { label: 'Lines added', value: fmt(t.insertions), sub: `in ${plural(t.commits, 'commit', 'commits')}` },
      { label: 'Lines of code now', value: fmt(data.source.code), sub: `${fmt(data.source.tests)} more of tests, ${fmt(data.source.documentation)} of documentation` },
    ];
  });

  const kindMix = $derived(data.mode === 'owner' ? data.kindDist : data.kindMix);
  const result = $derived(
    data.mode === 'owner'
      ? `${plural(data.totals.releases, 'release', 'releases')} matched`
      : `${plural(data.items.length, 'entry', 'entries')} matched`,
  );

  const footer = $derived(
    data.mode === 'owner'
      ? ['strangeramblings.com/releases · full read', `${fmt(data.totals.pending)} pending · ${fmt(data.totals.failed)} failed`, 'Owner view, with the evidence']
      : ['strangeramblings.com/releases', `${fmt(data.totals.releases)} releases · ${fmt(data.totals.shipped)} described`, 'Written from the commits that went live'],
  );
  const note = $derived(
    data.mode === 'owner'
      ? null
      : 'Work behind the scenes, and anything touching a private project, is counted in the releases but not listed here. The earliest ones were read back from git, so their times are approximate.',
  );
</script>

<PageFrame type="report" path="/releases" {note} {footer}>
  {#snippet head()}
    <div class="wall">
      <CoverBand kicker={data.mode === 'owner' ? 'Every release, every repository' : 'Every release of this site'} title={['Shipped']}>
        <div class="state sr-grid" data-kind="split" data-ratio="side" class:alone={!data.latest}>
          {#if data.latest}<Landed latest={data.latest} now={data.now} />{/if}
          <StatDeck tiles={figures} dark />
        </div>
        <Yard weeks={data.cadence} {kindMix} filters={data.filters} />
      </CoverBand>
    </div>
  {/snippet}

  {#snippet nav()}{#if data.mode === 'owner'}<Rooms here="log" />{/if}{/snippet}

  <section class="band log" id="release-log" aria-labelledby="log-title">
    <div class="inner">
      <h2 class="visually-hidden" id="log-title">The log</h2>
      {#if data.mode === 'owner'}
        {#if data.sampleData}<p class="note">Local preview, with made-up sessions and releases.</p>{/if}
        <LogBar owner filters={data.filters} today={data.today} vias={data.vias} repos={data.repos} {result} />
        {#if data.totals.pending || data.totals.failed || busyMsg}
          <div class="queue">
            <p role="status">
              {#if busyMsg}{busyMsg}{:else}
                {#if data.totals.pending}<b>{plural(data.totals.pending, 'release', 'releases')}</b> in this view {data.totals.pending === 1 ? 'has' : 'have'} no summary yet{/if}{#if data.totals.pending && data.totals.failed}, and{' '}{/if}{#if data.totals.failed}<b>{plural(data.totals.failed, 'summary', 'summaries')}</b> failed{/if}.
              {/if}
            </p>
            <div class="actions">
              {#if draining}
                <button type="button" class="btn" onclick={stopDrain}>Stop</button>
              {:else}
                {#if data.totals.pending}<button type="button" class="cta" disabled={busy} onclick={() => drain(false)}>{busy ? 'Working…' : `Summarise all ${fmt(data.totals.pending)}`}</button>{/if}
                {#if data.totals.failed}<button type="button" class="btn" disabled={busy} onclick={() => drain(true)}>Retry {fmt(data.totals.failed)} failed</button>{/if}
              {/if}
            </div>
          </div>
        {/if}
        <ReleaseLog
          items={data.items}
          days={data.days}
          sessions={data.sessions}
          ideas={data.ideas}
          filters={data.filters}
          hasMore={data.hasMore}
          today={data.today}
          {busy}
          onRegenerate={(id, version) => summarise({ id, force: true }, `Summarising ${version} again…`)}
        />
      {:else}
        <LogBar filters={data.filters} today={data.today} kinds={data.kindOptions} {result} />
        <CapabilityRecord items={data.items} linkable={data.linkable} today={data.today} />
      {/if}
    </div>
  </section>
</PageFrame>

<style>
  /* One word, so it is set as a poster's: up to the width of the page. */
  .wall { --fs-title-poster: clamp(4rem, 23vw, 12.5rem); }
  .state { display: grid; align-items: end; gap: 26px clamp(28px, 4vw, 64px); margin-top: clamp(12px, 1.6vw, 22px); }
  /* The crane's beam, over the whole yard. */
  .state:not(.alone) { border-top: 6px solid var(--p-text); }
  .state.alone { grid-template-columns: minmax(0, 1fr); }
  .state :global(.deck) { --min: 150px; }
  .log { padding-top: clamp(20px, 2.4vw, 34px); }
  .log :global(.found) { margin-bottom: clamp(14px, 1.6vw, 22px); }
  .queue { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 24px; margin: 0 0 clamp(24px, 2.8vw, 40px); padding: 12px 16px; background: var(--surface-sunken); border-left: 6px solid var(--warn); }
  .queue p { margin: 0; font-size: var(--fs-body-sm); }
  .queue .actions { margin: 0; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
