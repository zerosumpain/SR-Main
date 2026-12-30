<script lang="ts">
  // "Check a claim": one sentence in, a verdict and its passages in place.
  import { onDestroy } from 'svelte';
  import type { ResearchCheck } from '$lib/db/schema';
  import CheckCard from './CheckCard.svelte';
  import { refusal } from '$lib/research/words/board';

  let claim = $state('');
  let busy = $state(false);
  let error = $state<string | null>(null);
  let check = $state.raw<ResearchCheck | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(timer));

  const pending = (c: ResearchCheck) => c.status !== 'done' && c.status !== 'failed';

  /** A check that ran out of time is finished in the background. */
  async function follow(id: string) {
    const res = await fetch(`/api/research/checks/${id}`).catch(() => null);
    if (check?.id !== id) return;
    if (res?.ok) check = ((await res.json()) as { check: ResearchCheck }).check;
    else if (res) error = await refusal(res);
    if (check && pending(check)) timer = setTimeout(() => void follow(id), 5000);
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    if (!claim.trim()) {
      error = 'Type the claim first.';
      return;
    }
    busy = true;
    error = null;
    check = null;
    clearTimeout(timer);
    try {
      const res = await fetch('/api/research/checks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ claim, wait: true }),
      });
      if (!res.ok) {
        error = await refusal(res);
        return;
      }
      const out = (await res.json()) as { check: ResearchCheck; complete: boolean };
      check = out.check;
      if (pending(out.check)) timer = setTimeout(() => void follow(out.check.id), 5000);
    } catch {
      error = 'The server could not be reached. Try again.';
    } finally {
      busy = false;
    }
  }
</script>

<form onsubmit={submit}>
  <label for="claim">Check a claim</label>
  <div class="line">
    <input id="claim" class="text-input" bind:value={claim} placeholder="One sentence you want to test" />
    <button type="submit" class="btn" disabled={busy}>{busy ? 'Checking…' : 'Check'}</button>
  </div>
  {#if error}<p class="err" role="alert">{error}</p>{/if}
</form>
<div aria-live="polite">
  {#if busy}<p class="wait">Looking for passages. This can take half a minute.</p>{/if}
  {#if check}<div class="result"><CheckCard {check} open /></div>{/if}
</div>

<style>
  label {
    display: block;
    margin-bottom: 8px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.1;
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .line input,
  .line button {
    min-height: 44px;
  }
  .wait {
    margin: 12px 0 0;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .result {
    margin-top: var(--tile-gap);
  }
</style>
