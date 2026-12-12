<script lang="ts">
  import { enhance } from '$app/forms';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  const when = (ms: number | null) => (ms ? new Date(ms).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
  const live = $derived(data.tvs.filter((t) => !t.revokedAt));
  const gone = $derived(data.tvs.filter((t) => t.revokedAt));
</script>

<svelte:head><title>TVs · Access</title></svelte:head>

<PageWrap>
  {#snippet head()}
    <PageHeader
      kicker="Access"
      title="TVs"
      sub="The televisions that can host a family games party. On the TV open sr. tv (or strangeramblings.com/tv in its browser); it shows four letters. Type them here."
    />
  {/snippet}

  <section class="nm-sec">
    <form method="POST" action="?/link" use:enhance class="tvs-link">
      <label>
        <span class="field-label">Code on the TV</span>
        <input class="text-input tvs-code" name="code" autocomplete="off" autocapitalize="characters" maxlength="6" required value={form && 'code' in form ? form.code : ''} />
      </label>
      <label>
        <span class="field-label">Name</span>
        <input class="text-input" name="name" maxlength="40" placeholder="Living room TV" value={form && 'name' in form ? form.name : ''} />
      </label>
      <button class="cta" type="submit">Link this TV</button>
    </form>
    {#if form && 'error' in form && form.error}<p class="err" role="alert">{form.error}</p>{/if}
    {#if form && 'ok' in form && form.ok}<p class="note good" role="status">Done.</p>{/if}
    <p class="note">Installing the app: <a class="link" href="/games/tv/install">the install steps</a>.</p>
  </section>

  <h2 class="kicker">Linked</h2>
  {#if live.length === 0}
    <p class="muted">No TV is linked yet.</p>
  {:else}
    <ul class="tvs-list">
      {#each live as tv (tv.id)}
        <li class="card plain">
          <form method="POST" action="?/rename" use:enhance class="tvs-row">
            <input type="hidden" name="id" value={tv.id} />
            <input class="text-input" name="name" value={tv.name} maxlength="40" aria-label="Name" />
            <button class="btn" type="submit">Rename</button>
          </form>
          <p class="muted">Linked {when(tv.linkedAt)} · last seen {when(tv.lastSeenAt)}</p>
          <form method="POST" action="?/revoke" use:enhance>
            <input type="hidden" name="id" value={tv.id} />
            <button type="submit" class="btn sm danger">Unlink</button>
          </form>
        </li>
      {/each}
    </ul>
  {/if}

  {#if gone.length}
    <h2 class="kicker">Unlinked</h2>
    <ul class="tvs-list">
      {#each gone as tv (tv.id)}
        <li class="muted">{tv.name} · unlinked {when(tv.revokedAt)}</li>
      {/each}
    </ul>
  {/if}
</PageWrap>

<style>
  .kicker { margin-top: 1.5rem; }
  .tvs-link { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: flex-end; }
  label { display: flex; flex-direction: column; }
  label .field-label { margin-bottom: 6px; }
  label .text-input { flex: none; }
  .tvs-code { width: 7rem; flex: none; font-family: var(--font-mono); letter-spacing: 0.2em; text-transform: uppercase; }
  .tvs-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 0.75rem; }
  .tvs-list li.card { display: grid; gap: 0.6rem; }
  .tvs-row { display: flex; gap: 0.5rem; }
  .muted { color: var(--text-muted); font-size: var(--fs-nav); margin: 0; }
</style>
