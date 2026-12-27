<script lang="ts">
  // One box for both: something to buy goes to the page's own form action;
  // anything else becomes a watch through the API. Which one is chosen starts
  // from a plain rule (`guessKind`) and is always his to change.
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import { guessKind, HOW_OFTEN, howOften, type AddKind } from '$lib/daydream/watches';

  interface Answer {
    error?: string;
    ask?: string;
    id?: string;
    added?: string;
    dropped?: string[];
  }
  let { form }: { form: Answer | null } = $props();

  // svelte-ignore state_referenced_locally
  let text = $state(form?.ask ?? '');
  let picked = $state<AddKind | null>(null);
  let often = $state('auto');
  let busy = $state(false);
  let made = $state<string | null>(null);
  let failed = $state<string | null>(null);

  const kind = $derived(picked ?? guessKind(text));
  const CHOICES: [AddKind, string][] = [
    ['buy', 'Something to buy'],
    ['other', 'Anything else'],
  ];

  function done() {
    text = '';
    picked = null;
    often = 'auto';
  }

  async function watch() {
    busy = true;
    failed = made = null;
    const cron = HOW_OFTEN.find((h) => h.id === often)?.cron;
    try {
      const res = await fetch('/api/jkai/monitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: text.trim(), cron: cron ?? undefined }),
      });
      const out: { error?: string; monitor?: { cron?: string } } = await res.json().catch(() => ({}));
      if (res.ok) {
        made = `Set up. It looks ${howOften(out.monitor?.cron ?? cron ?? '').replace(/^./, (c) => c.toLowerCase())}.`;
        done();
        await invalidateAll();
      } else failed = `That watch was not set up. ${out.error ?? 'Try again in a minute.'}`;
    } catch {
      failed = 'That watch was not set up. The site did not answer.';
    }
    busy = false;
  }
</script>

<form
  method="POST"
  action="?/add"
  use:enhance={({ cancel }) => {
    if (!text.trim() || busy) return cancel();
    if (kind === 'other') {
      cancel();
      void watch();
      return;
    }
    busy = true;
    failed = made = null;
    return async ({ result, update }) => {
      await update({ reset: false });
      if (result.type === 'success') done();
      busy = false;
    };
  }}
>
  <label class="ask" for="watch-ask">What should jkai look out for?</label>
  <textarea
    id="watch-ask"
    name="ask"
    class="text-input area"
    rows="3"
    placeholder="A 55in TV under £600. Or: tell me when the council posts the school term dates."
    bind:value={text}
  ></textarea>
  <input type="hidden" name="kind" value={kind} />
  <div class="row" role="group" aria-label="What kind of thing is it?">
    {#each CHOICES as [id, label] (id)}
      <button type="button" class="btn" aria-pressed={kind === id} onclick={() => (picked = id)}>{label}</button>
    {/each}
  </div>
  <p class="dim">
    {kind === 'buy'
      ? 'Give a product link to watch its price, or say what it has to be and the most you would pay.'
      : 'A listing, a page being updated, a reply you are waiting for. It tells you only when something new turns up.'}
  </p>
  <div class="row">
    {#if kind === 'other'}
      <label for="watch-often">How often</label>
      <select id="watch-often" class="text-input" bind:value={often}>
        {#each HOW_OFTEN as h (h.id)}<option value={h.id}>{h.label}</option>{/each}
      </select>
    {/if}
    <button type="submit" class="cta" disabled={busy || !text.trim()}>
      {busy ? (kind === 'buy' ? 'Reading that…' : 'Setting it up…') : kind === 'buy' ? 'Add to the list' : 'Watch for it'}
    </button>
  </div>
  {#if busy && kind === 'other'}<p class="dim" role="status">jkai is working out where to look. It can take up to a minute.</p>{/if}
  {#if made}<p class="note good" role="status">{made}</p>{/if}
  {#if failed}<p class="note warn" role="alert">{failed}</p>{/if}
  {#if form?.error && !form.id}<p class="note warn" role="alert">{form.error}</p>{/if}
  {#if form?.added && form.dropped?.length}
    <p class="note" role="status">Added. Left out: {form.dropped.join('; ')}.</p>
  {:else if form?.added}
    <p class="note good" role="status">Added. The first check is running now.</p>
  {/if}
</form>

<style>
  form {
    display: grid;
    gap: 10px;
    padding: 18px clamp(16px, 2vw, 24px);
    background: var(--surface-card);
    border: 1px solid var(--line-strong);
  }
  .ask {
    font-size: var(--fs-body-lg);
    font-weight: 600;
  }
  textarea {
    width: 100%;
    box-sizing: border-box;
    resize: vertical;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
  }
  select {
    flex: 0 1 280px;
  }
  p {
    margin: 0;
    line-height: 1.55;
    overflow-wrap: anywhere;
  }
  .dim {
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  @media (max-width: 760px) {
    .row > * {
      flex: 1 1 100%;
      min-height: 44px;
      justify-content: center;
    }
    .row label {
      min-height: 0;
    }
  }
</style>
