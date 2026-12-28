<script lang="ts">
  /** Days with no school, typed in by hand: what the diary does not say. Posts to `?/holidays`. */
  import { enhance } from '$app/forms';
  import type { Holiday } from '$lib/home/presence/forecast';

  let { holidays, today, form }: { holidays: Holiday[]; today: string; form: Record<string, unknown> | null } = $props();
</script>

<form method="POST" action="?/holidays" use:enhance class="hol">
  {#each [...holidays, { from: '', to: '', label: '' }] as h, i (i)}
    <div class="hol-row" class:past={h.to && h.to < today}>
      <label>From <input class="nm-text-input" type="date" name="from" value={h.from} /></label>
      <label>To <input class="nm-text-input" type="date" name="to" value={h.to} /></label>
      <label class="grow">Name <input class="nm-text-input" type="text" name="label" maxlength="60" placeholder={h.from ? '' : 'e.g. INSET day'} value={h.label ?? ''} /></label>
    </div>
  {/each}
  <p>Clear a row’s dates to remove it. A one-day INSET needs only “From”.</p>
  <button class="nm-save-btn" type="submit">Save days off</button>
  {#if form && 'saved' in form}<p role="status">Saved {form.saved}{form.dropped ? `; ${form.dropped} not understood and left out` : ''}.</p>{/if}
  {#if form && 'holidayError' in form}<p role="alert">Not saved: {form.holidayError}</p>{/if}
</form>

<style>
  .hol {
    display: grid;
    gap: 8px;
  }
  .hol-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: end;
  }
  .hol-row.past {
    opacity: 0.6;
  }
  label {
    display: grid;
    gap: 2px;
    font: var(--fs-label-xs) var(--font-mono);
    color: var(--text-muted);
  }
  .grow {
    flex: 1;
    min-width: 180px;
  }
  p {
    margin: 0;
    font-size: var(--fs-body-sm);
    color: var(--text-muted);
  }
  .nm-save-btn {
    justify-self: start;
  }
</style>
