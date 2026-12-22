<script lang="ts">
  // What would change, or did, line by line and grouped by where it applies.
  import type { Change } from '$lib/design/diff';

  let { changes, onrevert }: { changes: Change[]; onrevert?: (c: Change) => void } = $props();
  const places = $derived([...new Set(changes.map((c) => c.where))]);
</script>

{#each places as where (where)}
  <h4>{where}</h4>
  <ul>
    {#each changes.filter((c) => c.where === where) as c (c.key)}
      <li>
        <div>
          <strong>{c.label}</strong>
          <span class="v">
            {#if c.colours?.[0]}<i style="background: {c.colours[0]}"></i>{/if}{c.from}
            <span class="to">to</span>
            {#if c.colours?.[1]}<i style="background: {c.colours[1]}"></i>{/if}<b>{c.to}</b>
          </span>
        </div>
        {#if onrevert}<button type="button" aria-label="Put back {c.label}" onclick={() => onrevert(c)}>Put back</button>{/if}
      </li>
    {/each}
  </ul>
{/each}

<style>
  h4 {
    margin: 0;
    padding: 12px 0 4px;
    font-size: var(--fs-label);
    font-weight: 600;
    color: var(--text-muted);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 0;
    font-size: var(--fs-label);
    border-bottom: 1px solid var(--line-hair);
  }
  strong {
    display: block;
    font-weight: 600;
  }
  .v {
    color: var(--text-secondary);
  }
  .to {
    margin: 0 3px;
    color: var(--text-muted);
  }
  b {
    font-weight: 600;
    color: var(--text-primary);
  }
  i {
    display: inline-block;
    width: 11px;
    height: 11px;
    margin-right: 5px;
    vertical-align: -1px;
    border: 1px solid var(--line-strong);
  }
  button {
    flex: none;
    padding: 0;
    font: inherit;
    color: var(--accent-text);
    background: none;
    border: 0;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
</style>
