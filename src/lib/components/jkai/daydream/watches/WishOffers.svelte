<script lang="ts">
  // The listings worth a look, each with why: "why did it tell me about this"
  // must always have an answer on the page.
  import { formatPence } from '$lib/wishlist/match';
  import type { WishOffer } from '$lib/wishlist/types';
  import { history, host, reasons, VERDICT, WHEN } from './wish-words';

  let { offers }: { offers: WishOffer[] } = $props();
</script>

<div class="tbl-wrap">
  <table class="tbl compact wl-offers">
    <thead><tr><th>Verdict</th><th class="right">Price</th><th>Listing</th><th>Why</th><th>History</th></tr></thead>
    <tbody>
      {#each offers as o (o.key)}
        <tr>
          <td class="nowrap"><span class="pill {VERDICT[o.verdict].tone}">{VERDICT[o.verdict].label}</span></td>
          <td class="right num nowrap">
            {formatPence(o.pricePence)}
            {#if o.inStock === false}<br /><small class="dim">out of stock</small>{/if}
          </td>
          <td class="cell-wrap">
            <a class="link" href={o.url} target="_blank" rel="noopener noreferrer">{o.title}</a>
            <br /><small class="dim">{o.merchant ? `${o.merchant} · ` : ''}{host(o.url)} · seen {WHEN.format(new Date(o.lastSeenAt))}</small>
            {#if o.sellers && o.sellers.length > 1}
              <br /><small class="dim">{o.sellers.slice(0, 4).map((s) => `${s.merchant} ${formatPence(s.pricePence)}`).join(' · ')}</small>
            {/if}
          </td>
          <td class="cell-wrap"><small>{reasons(o)}</small></td>
          <td class="nowrap"><small class="dim">{history(o)}</small></td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  /* A phone cannot hold five columns: each listing becomes a block — verdict
     and price on one line, then the listing, why, and history in full width. */
  @media (max-width: 640px) {
    .wl-offers thead {
      display: none;
    }
    .wl-offers,
    .wl-offers tbody {
      display: block;
    }
    .wl-offers tr {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 0.25rem 0.75rem;
      padding: 0.75rem 0;
    }
    .wl-offers td {
      display: block;
      padding: 0;
      border: 0;
      text-align: left;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .wl-offers td:nth-child(n + 3) {
      grid-column: 1 / -1;
    }
    .wl-offers a.link {
      display: inline-block;
      padding: 0.75rem 0;
    }
  }
</style>
