<script lang="ts">
  /** One Gmail account's row on Status, opened: what it may read, a search to try, and disconnecting. */
  import { invalidateAll } from '$app/navigation';
  import { BACKLOG_SOURCES, SOURCE_LABEL, grantedSources } from '$lib/daydream/mail-room';

  let { account }: { account: { id: number; email: string; scopes: string | null; since: string } } = $props();

  const granted = $derived(grantedSources(account.scopes));
  const missing = $derived(BACKLOG_SOURCES.filter((s) => !granted.includes(s)));

  type Sample = { headers?: { subject?: string; from?: string }; bodyText?: string };
  let query = $state('');
  let result = $state<{ count: number; sample?: Sample | null } | null>(null);
  let problem = $state('');
  let busy = $state<'test' | 'disconnect' | null>(null);
  let asking = $state(false);

  async function runTest() {
    if (!query.trim()) return;
    busy = 'test';
    result = null;
    problem = '';
    try {
      const res = await fetch(`/api/gmail/accounts/${account.id}/test`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: query.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) result = body;
      else problem = body.message ?? body.error ?? `Gmail did not answer (${res.status}).`;
    } catch {
      problem = 'The site could not be reached.';
    } finally {
      busy = null;
    }
  }

  async function disconnect() {
    busy = 'disconnect';
    problem = '';
    try {
      const res = await fetch(`/api/gmail/accounts?id=${account.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      await invalidateAll();
    } catch {
      problem = 'It was not disconnected. Try again.';
    } finally {
      busy = null;
    }
  }
</script>

<div class="detail">
  <p>
    Connected {new Date(account.since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}. Reads
    {granted.map((s) => SOURCE_LABEL[s]).join(', ') || 'nothing'} into the <a href="/jkai/daydreams/mail">Mail room</a>.
    {#if missing.length}
      {missing.map((s) => SOURCE_LABEL[s]).join(' and ')} not granted:
      <a href="/api/gmail/connect" data-sveltekit-reload>reconnect</a> to add {missing.length === 1 ? 'it' : 'them'}.
    {/if}
  </p>

  <form class="line" onsubmit={(e) => { e.preventDefault(); runTest(); }}>
    <input class="nm-text-input" type="text" aria-label="Search this mailbox" placeholder="Search this mailbox, e.g. newer_than:2d" bind:value={query} />
    <button class="nm-btn-ghost" disabled={busy !== null || !query.trim()}>{busy === 'test' ? 'Searching…' : 'Search'}</button>
  </form>
  {#if result}
    <div class="found" role="status">
      <p>{result.count} found.</p>
      {#if result.sample}
        <p>{result.sample.headers?.subject ?? 'No subject'}, from {result.sample.headers?.from ?? 'an unknown sender'}</p>
        {#if result.sample.bodyText}<pre>{result.sample.bodyText.slice(0, 280)}</pre>{/if}
      {/if}
    </div>
  {/if}

  <div class="line">
    {#if asking}
      <p>This also deletes the notes, graph facts and files taken from this mailbox.</p>
      <button class="nm-link-btn danger" disabled={busy !== null} onclick={disconnect}>{busy === 'disconnect' ? 'Disconnecting…' : 'Disconnect and delete'}</button>
      <button class="nm-link-btn" disabled={busy !== null} onclick={() => (asking = false)}>Keep it</button>
    {:else}
      <button class="nm-link-btn danger" onclick={() => (asking = true)}>Disconnect {account.email}</button>
    {/if}
  </div>
  {#if problem}<p class="bad" role="alert">{problem}</p>{/if}
</div>

<style>
  .detail { display: flex; flex-direction: column; gap: 10px; padding-top: 8px; font-size: var(--fs-label); color: var(--text-secondary); }
  p { margin: 0; }
  a { color: var(--accent-text); }
  .line { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
  .line input { flex: 1 1 220px; }
  .found { display: flex; flex-direction: column; gap: 4px; }
  pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); }
  .bad { color: var(--error); }
</style>
