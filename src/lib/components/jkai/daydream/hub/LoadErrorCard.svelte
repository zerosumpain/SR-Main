<script lang="ts">
  // The one card a page shows when its own load failed: what did not load, why
  // in plain words, and a way to ask again. The words go through
  // `plainMessage`, so a database error handed straight to the card can never
  // print the query, or the values it was run with, on the page.
  import { invalidateAll } from '$app/navigation';
  import { plainMessage } from '$lib/daydream/plain-error';

  interface Props {
    kicker: string;
    message: string;
    note?: string | null;
  }
  let { kicker, message, note = 'Nothing has been lost. The full error is in the server log.' }: Props = $props();

  let trying = $state(false);
  let tried = $state(false);
  async function again() {
    trying = true;
    await invalidateAll();
    trying = false;
    tried = true;
  }
</script>

<div class="card t-urgent" role="alert">
  <p class="card-kicker">{kicker}</p>
  <p class="card-body">{plainMessage(message)}</p>
  {#if note}<p class="note">{note}</p>{/if}
  <p class="again">
    <button type="button" class="btn sm" disabled={trying} onclick={again}>{trying ? 'Trying…' : 'Try again'}</button>
    {#if tried && !trying}<span class="note">Still the same.</span>{/if}
  </p>
</div>

<style>
  .again {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    margin: 12px 0 0;
  }
  .again .note {
    margin: 0;
  }
  @media (max-width: 760px) {
    .again .btn {
      min-height: 44px;
    }
  }
</style>
