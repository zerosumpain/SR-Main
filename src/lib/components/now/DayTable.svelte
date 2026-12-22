<script lang="ts">
  // The same 28 days as numbers, for anyone who would rather read than look.
  let { days, unit }: { days: { date: string; count: number }[]; unit: string } = $props();
  const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
</script>

{#if days.length}
  <details>
    <summary>As a table</summary>
    <table>
      <thead><tr><th scope="col">Day</th><th scope="col">{unit}</th></tr></thead>
      <tbody>{#each days.toReversed() as d (d.date)}<tr><td>{day(d.date)}</td><td>{d.count.toLocaleString('en-GB')}</td></tr>{/each}</tbody>
    </table>
  </details>
{/if}

<style>
  details { font-size: var(--fs-body-sm); }
  summary { display: inline-flex; align-items: center; min-height: 44px; cursor: pointer; text-decoration: underline; text-underline-offset: 0.2em; }
  table { width: 100%; border-collapse: collapse; }
  :is(td, th) { padding: 4px 0; text-align: left; font-weight: 400; border-bottom: 1px solid var(--p-line); }
  th { font-weight: 700; }
  :is(td, th):last-child { text-align: right; font-variant-numeric: tabular-nums; }
</style>
