<script lang="ts">
  // One look by the clock: its switch and its hours.
  import { invalidateAll } from '$app/navigation';
  import { postThought } from '$lib/daydream/feed-client';
  import { paceWords } from '$lib/daydream/pace';
  import type { LookRow } from '$lib/daydream/schedule.server';

  let { look }: { look: LookRow } = $props();
  let edit = $state<{ start: string; end: string } | null>(null);
  let busy = $state(false);
  let failed = $state<string | null>(null);
  const start = $derived(edit?.start ?? look.start ?? '00:00');
  const end = $derived(edit?.end ?? look.end ?? '23:59');

  async function save(on: boolean) {
    busy = true;
    const r = await postThought({ action: 'set_look', name: look.name, on, start, end });
    failed = r.ok ? null : `Not changed: ${r.error}`;
    if (r.ok) {
      await invalidateAll();
      edit = null;
    }
    busy = false;
  }
</script>

<div class="look" class:off={!look.on}>
  <div class="says">
    <h3>{look.label}</h3>
    <p>{look.what} {look.paced ? 'At the pace below' : 'At its own pace'}: {paceWords(look.every).toLowerCase()}.</p>
    {#if look.last}
      <p>{look.last.line}.</p>
      {#if look.last.passed.length}
        <details>
          <summary>Passed over ({look.last.passed.length})</summary>
          <ul>{#each look.last.passed as p, i (i)}<li><strong>{p.title}</strong>: {p.why}</li>{/each}</ul>
        </details>
      {/if}
    {/if}
    {#if failed}<p class="err" role="alert">{failed}</p>{/if}
  </div>
  <div class="hours">
    <label>From <input type="time" class="text-input" value={start} disabled={busy} onchange={(e) => (edit = { start: e.currentTarget.value, end })} /></label>
    <label>to <input type="time" class="text-input" value={end} disabled={busy} onchange={(e) => (edit = { start, end: e.currentTarget.value })} /></label>
    {#if edit}<button type="button" class="btn" disabled={busy} onclick={() => save(look.on)}>Save hours</button>{/if}
  </div>
  <label class="switch"><input type="checkbox" role="switch" checked={look.on} disabled={busy} onchange={(e) => save(e.currentTarget.checked)} /> {look.on ? 'On' : 'Off'}<span class="sr-only">, {look.label}</span></label>
</div>

<style>
  .look {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 84px;
    align-items: center;
    gap: 10px 24px;
    padding: 14px 0;
  }
  h3 {
    margin: 0;
    font: inherit;
    font-weight: 600;
    letter-spacing: 0;
    text-transform: none;
  }
  .off h3 {
    color: var(--text-secondary);
  }
  p {
    margin: 3px 0 0;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
    color: var(--text-secondary);
  }
  .err {
    color: var(--error);
  }
  summary {
    min-height: 44px;
    align-content: center;
    cursor: pointer;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  ul {
    margin: 0;
    padding-inline-start: 18px;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .hours {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }
  label {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: var(--fs-body-sm);
  }
  .hours input {
    width: auto;
    min-height: 44px;
  }
  .switch {
    min-height: 44px;
    cursor: pointer;
  }
  .switch input {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--accent);
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  @media (max-width: 760px) {
    .look {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .hours {
      grid-row: 2;
      grid-column: 1 / -1;
    }
  }
</style>
