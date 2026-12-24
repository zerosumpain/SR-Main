<script lang="ts">
  /**
   * Whoop's row on Status, opened: fetch older days again. Only the LATEST
   * backfill is shown. The old page listed the last ten whatever their age, so
   * one that failed in October still read as a fault in December, although the
   * next one had worked eleven minutes later.
   */
  import { onDestroy, onMount, untrack } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import type { BackfillJob } from './backfill';
  import { isRunning, sayBackfill } from './backfill';

  let { job: stored }: { job: BackfillJob | null } = $props();

  let job = $state<BackfillJob | null>(untrack(() => stored));
  let start = $state('');
  let end = $state('');
  let problem = $state('');
  let starting = $state(false);
  let timer: ReturnType<typeof setTimeout> | null = null;

  const running = $derived(isRunning(job));

  async function poll() {
    timer = null;
    const before = job;
    try {
      const res = await fetch('/api/health/sync/jobs');
      if (res.ok) job = ((await res.json()).jobs?.[0] as BackfillJob | undefined) ?? null;
    } catch {
      // A missed poll says nothing about the job. Ask again.
    }
    if (isRunning(job)) timer = setTimeout(poll, 1500);
    // The row above says when Whoop last synced, so it is asked again once.
    else if (isRunning(before)) await invalidateAll();
  }

  onMount(() => {
    if (isRunning(job)) timer = setTimeout(poll, 1500);
  });
  onDestroy(() => {
    if (timer) clearTimeout(timer);
  });

  const iso = (local: string) => (local ? new Date(local).toISOString() : undefined);

  async function backfill() {
    problem = '';
    starting = true;
    try {
      const res = await fetch('/api/health/sync/backfill?service=whoop', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ start: iso(start), end: iso(end) }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        problem = body.message ?? body.error ?? `The health app did not start it (${res.status}).`;
        return;
      }
      // Shown as queued from here, so a missed first poll cannot leave the last
      // job's result up and the button inviting a second go.
      const { jobId } = (await res.json()) as { jobId: string };
      job = { id: jobId, status: 'queued', recordsSynced: 0, currentStep: null, startedAt: Math.floor(Date.now() / 1000), finishedAt: null, errorMessage: null };
      if (timer) clearTimeout(timer);
      await poll();
    } catch {
      problem = 'The site could not be reached.';
    } finally {
      starting = false;
    }
  }

  async function cancel() {
    if (!job) return;
    await fetch(`/api/health/sync/jobs/${job.id}/cancel`, { method: 'POST' }).catch(() => null);
  }
</script>

<div class="detail">
  <form class="line" onsubmit={(e) => { e.preventDefault(); backfill(); }}>
    <label>From <input class="nm-text-input" type="datetime-local" bind:value={start} disabled={running} /></label>
    <label>To <input class="nm-text-input" type="datetime-local" bind:value={end} disabled={running} /></label>
    <button class="nm-btn-ghost" disabled={running || starting}>{running || starting ? 'Fetching…' : 'Fetch these days again'}</button>
  </form>
  <p>Leave both empty for everything Whoop holds.</p>
  {#if job}
    <p class:bad={job.status === 'error'} role="status">
      {sayBackfill(job)}
      {#if running}<button class="nm-link-btn" onclick={cancel}>Stop</button>{/if}
    </p>
  {/if}
  {#if problem}<p class="bad" role="alert">{problem}</p>{/if}
</div>

<style>
  .detail { display: flex; flex-direction: column; gap: 8px; padding-top: 8px; font-size: var(--fs-label); color: var(--text-secondary); }
  p { margin: 0; overflow-wrap: anywhere; }
  .line { display: flex; flex-wrap: wrap; align-items: end; gap: 8px 12px; }
  label { display: grid; gap: 4px; flex: 1 1 180px; }
  .bad { color: var(--error); }
</style>
