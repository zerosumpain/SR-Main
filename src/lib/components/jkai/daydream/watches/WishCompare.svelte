<script lang="ts">
  // The same listings side by side: value and price first, then a column for
  // each thing that was asked for.
  import type { WishRow } from '$lib/wishlist/page.server';
  import { explainValue, heaviestOf, host, sortRows, specLine, VERDICT, type SortKey } from './wish-words';

  let { row, sort }: { row: WishRow; sort: SortKey } = $props();

  const heaviest = $derived(heaviestOf(row.factors));
  const dated = $derived(row.item.criteria.constraints.some((c) => c.field === 'dates'));
</script>

<div class="tbl-wrap">
  <table class="tbl compact wl-compare">
    <thead>
      <tr>
        <th>Value</th><th class="right">Price</th><th>Listing</th>
        {#if dated}<th class="wl-spec">When</th>{/if}
        {#each row.factors as f (f.label)}<th class="wl-spec">{f.label}</th>{/each}
      </tr>
    </thead>
    <tbody>
      {#each sortRows(row.compare, sort, heaviest) as r (r.key)}
        <tr>
          <td class="nowrap">
            {#if r.value !== null}
              <span class="num">{r.value}</span>
              <span class="wl-meter" aria-hidden="true"><span style:width="{r.value}%"></span></span>
              {#if r.coverage < 1}<br /><small class="dim" title="How much of the value score the listing actually states">states {Math.round(r.coverage * 100)}%</small>{/if}
            {:else}
              <small class="dim">no {row.factors[heaviest]?.label ?? 'spec'} stated</small>
            {/if}
          </td>
          <td class="right num nowrap">
            {r.priceLabel}{#if r.priceNote}<br /><small class="dim">{r.priceNote}</small>{/if}
          </td>
          <td class="cell-wrap">
            <a class="link" href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a>
            <br /><small class="dim">{r.merchant ? `${r.merchant} · ` : ''}{host(r.url)} · <span class="pill {VERDICT[r.verdict].tone}">{VERDICT[r.verdict].label}</span></small>
            {#if r.factors.length || r.when}<br /><small class="wl-specline">{[r.when, r.factors.length ? specLine(r) : null].filter(Boolean).join(' · ')}</small>{/if}
          </td>
          {#if dated}<td class="wl-spec">{r.when ?? '—'}</td>{/if}
          {#each r.factors as f (f.label)}
            <td class="nowrap wl-spec">{f.shown ?? '—'}{#if f.sub}<br /><small class="dim">{f.sub}</small>{/if}</td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>
<p class="card-body sm dim">{explainValue(row.factors)}</p>

<style>
  .wl-specline {
    display: none;
  }
  .wl-meter {
    display: inline-block;
    width: 3.5rem;
    height: 6px;
    margin-left: 0.375rem;
    vertical-align: middle;
    background: var(--line-strong);
  }
  .wl-meter span {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  /* A phone cannot hold the columns: each listing becomes a block, value and
     price on one line, the spec columns folded into `.wl-specline`. */
  @media (max-width: 640px) {
    .wl-compare .wl-spec,
    .wl-compare thead {
      display: none;
    }
    .wl-specline {
      display: inline;
    }
    .wl-compare,
    .wl-compare tbody {
      display: block;
    }
    .wl-compare tr {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 0.25rem 0.75rem;
      padding: 0.75rem 0;
    }
    .wl-compare td {
      display: block;
      padding: 0;
      border: 0;
      text-align: left;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .wl-compare td:nth-child(3) {
      grid-column: 1 / -1;
    }
    .wl-compare a.link {
      display: inline-block;
      padding: 0.75rem 0;
    }
  }
</style>
