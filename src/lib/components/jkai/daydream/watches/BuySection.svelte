<script lang="ts">
  // Things to buy: what is being watched, then what has been bought or dropped.
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import type { WishRow } from '$lib/wishlist/page.server';
  import WishCard from './WishCard.svelte';

  interface Problem {
    error?: string;
    id?: string;
  }
  let { rows, problem = null }: { rows: WishRow[]; problem?: Problem | null } = $props();

  const live = $derived(rows.filter((r) => r.item.status === 'watching' || r.item.status === 'paused'));
  const settled = $derived(rows.filter((r) => r.item.status === 'bought' || r.item.status === 'dropped'));
  const watching = $derived(rows.filter((r) => r.item.status === 'watching').length);
  const matches = $derived(rows.reduce((n, r) => n + r.offers.filter((o) => o.verdict === 'match').length, 0));

  const strap = $derived(
    `${watching} watching. ${matches} ${matches === 1 ? 'listing meets' : 'listings meet'} every ask. ${settled.length} bought or dropped.`,
  );
</script>

<SectionHead kicker="Watched for a price" title={['Things to buy']} {strap} />
<p class="how">
  jkai reads hotukdeals, PriceRunner, HolidayPirates and, for computers, Overclockers, Scan and Reddit. It searches the web
  up to five times a day for each thing, and messages you when something meets what you asked.
</p>

{#if live.length}
  <div class="stack">
    {#each live as row (row.item.id)}
      <WishCard {row} problem={problem?.id === row.item.id ? problem.error : null} />
    {/each}
  </div>
{:else}
  <div class="card t-quiet"><p class="card-body">Nothing to buy on the list. Add something above.</p></div>
{/if}

{#if settled.length}
  <h3 class="settled">Bought or dropped</h3>
  <div class="stack">
    {#each settled as row (row.item.id)}
      <WishCard {row} problem={problem?.id === row.item.id ? problem.error : null} />
    {/each}
  </div>
{/if}

<style>
  .how {
    margin: 0 0 16px;
    font-size: var(--fs-body-sm);
    line-height: 1.55;
    color: var(--text-secondary);
  }
  .settled {
    margin: 28px 0 12px;
    font-size: var(--fs-body-lg);
    font-weight: 600;
  }
</style>
