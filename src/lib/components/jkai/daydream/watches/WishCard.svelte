<script lang="ts">
  // One thing to buy. It shows what jkai understood (so a misread is visible),
  // where it is looking, and the listings worth a look.
  import { enhance } from '$app/forms';
  import { describeConstraint, formatPence } from '$lib/wishlist/match';
  import type { WishRow } from '$lib/wishlist/page.server';
  import WishCompare from './WishCompare.svelte';
  import WishOffers from './WishOffers.svelte';
  import { feedLabel, heaviestOf, host, itemMeta, sortsFor, WHEN, type SortKey } from './wish-words';

  let { row, problem = null }: { row: WishRow; problem?: string | null } = $props();

  let busy = $state(false);
  /** The listings table, or the side-by-side comparison. */
  let view = $state<'list' | 'compare'>('list');
  let sort = $state<SortKey>('value');

  const i = $derived(row.item);
  const sorts = $derived(sortsFor(row.factors.length ? [row.factors[heaviestOf(row.factors)]] : []));
  const moves = $derived<[string, string][]>(
    i.status === 'watching' ? [['paused', 'Pause'], ['bought', 'Bought it'], ['dropped', 'Drop']] : [['watching', 'Watch again']],
  );

  const working = () => {
    busy = true;
    return async ({ update }: { update: () => Promise<void> }) => {
      await update();
      busy = false;
    };
  };
</script>

<article class="card" id={i.id} class:t-quiet={i.status !== 'watching'}>
  <p class="card-kicker">{itemMeta(i).join(' · ')}</p>
  <h3 class="card-title as-text">{i.title}</h3>
  <p class="card-body sm dim">“{i.ask}”</p>

  <div class="wl-chips">
    {#if i.criteria.maxPricePence !== null}<span class="pill t-steady">≤ {formatPence(i.criteria.maxPricePence)}</span>{/if}
    {#if i.targetPricePence !== null}<span class="pill t-steady">target {formatPence(i.targetPricePence)}</span>{/if}
    {#each i.criteria.constraints as c, n (n)}<span class="pill t-steady">{describeConstraint(c)}</span>{/each}
    {#each i.feeds as f (f.source + f.value)}<span class="pill t-quiet">{feedLabel(f)}</span>{/each}
    {#each i.urls as u (u)}<a class="pill t-quiet" href={u} target="_blank" rel="noopener noreferrer">{host(u)}</a>{/each}
  </div>

  {#if i.lastError}<p class="note warn">{i.lastError}</p>{/if}
  {#if problem}<p class="note warn" role="alert">{problem}</p>{/if}

  {#if row.offers.length}
    <div class="wl-viewbar" role="group" aria-label="How to show the listings">
      <button class="btn sm" type="button" aria-pressed={view === 'list'} onclick={() => (view = 'list')}>Listings</button>
      <button class="btn sm" type="button" aria-pressed={view === 'compare'} onclick={() => (view = 'compare')}>Compare</button>
      {#if view === 'compare'}
        <span class="wl-sort">
          <small class="dim">Sort</small>
          {#each sorts as [k, label] (k)}
            <button class="btn sm" type="button" aria-pressed={sort === k} onclick={() => (sort = k)}>{label}</button>
          {/each}
        </span>
      {/if}
    </div>
    {#if view === 'compare'}
      <WishCompare {row} {sort} />
    {:else}
      <WishOffers offers={row.offers} />
    {/if}
  {:else if i.lastCheckedAt}
    <p class="card-body sm dim">Nothing worth a look yet{row.hidden ? ` — ${row.hidden} seen that do not fit` : ''}.</p>
  {/if}
  {#if row.offers.length && row.hidden}<p class="card-body sm dim">{row.hidden} more seen that do not fit.</p>{/if}

  <div class="card-actions">
    {#if i.status === 'watching'}
      <form method="POST" action="?/check" use:enhance={working}>
        <input type="hidden" name="id" value={i.id} />
        <button class="btn sm" type="submit" disabled={busy}>{busy ? 'Checking…' : 'Check now'}</button>
      </form>
    {/if}
    <form method="POST" action="?/reread" use:enhance={working}>
      <input type="hidden" name="id" value={i.id} />
      <button class="btn sm" type="submit" disabled={busy} title="Read what you asked for again. This picks up shops added since.">Re-read</button>
    </form>
    {#each moves as [status, label] (status)}
      <form method="POST" action="?/status" use:enhance>
        <input type="hidden" name="id" value={i.id} />
        <input type="hidden" name="status" value={status} />
        <button class="btn sm" type="submit">{label}</button>
      </form>
    {/each}
    <form method="POST" action="?/remove" use:enhance>
      <input type="hidden" name="id" value={i.id} />
      <button class="btn sm danger" type="submit">Delete</button>
    </form>
    {#if row.nextCheckAt && i.status === 'watching'}<small class="dim">next check {WHEN.format(new Date(row.nextCheckAt))}</small>{/if}
  </div>
</article>

<style>
  /* A link to one item lands below the sticky tab rail. */
  article {
    scroll-margin-top: 72px;
    min-width: 0;
  }
  .wl-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    margin: 0.5rem 0 0.75rem;
  }
  .wl-chips :global(.pill) {
    max-width: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .wl-viewbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem;
    margin-bottom: 0.5rem;
  }
  .wl-sort {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem;
    margin-left: auto;
  }
  .card-actions form {
    display: inline;
  }
  @media (max-width: 640px) {
    .btn,
    a.pill {
      min-height: 44px;
    }
    a.pill {
      display: inline-flex;
      align-items: center;
    }
    .wl-sort {
      margin-left: 0;
    }
  }
</style>
