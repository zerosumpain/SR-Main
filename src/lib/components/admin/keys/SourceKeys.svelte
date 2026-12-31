<script lang="ts">
  /** Free research sources that need a key: where to get each one, and a box for it. */
  import { invalidateAll } from '$app/navigation';
  import { SOURCE_KEYS } from '$lib/research/sources/source-keys';
  import GroupHead from './GroupHead.svelte';

  let { saved }: { saved: Record<string, boolean> } = $props();

  let typed = $state<Record<string, string>>({});
  let busy = $state<string | null>(null);
  let said = $state<Record<string, { ok: boolean; text: string }>>({});

  async function send(id: string, method: 'PUT' | 'POST', body: Record<string, string>, done: string) {
    busy = id;
    try {
      const res = await fetch(`/api/admin/research/source-keys`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...body }),
      });
      const out = await res.json().catch(() => ({}));
      const ok = res.ok && out.ok !== false;
      said[id] = { ok, text: ok ? done : (out.error ?? 'That did not work. Try again.') };
      if (ok && method === 'PUT') {
        typed[id] = '';
        await invalidateAll();
      }
    } catch {
      said[id] = { ok: false, text: 'The site did not answer. Try again.' };
    } finally {
      busy = null;
    }
  }
</script>

<GroupHead id="research-sources" title="Research sources">
  {#snippet note()}Free sources that ask for a key. Research works without them and starts using each one as soon as its key is saved.{/snippet}
</GroupHead>

{#each SOURCE_KEYS as source (source.id)}
  <section class="nm-sec" id="source-{source.id}">
    <div class="nm-sec-hd">
      <span class="sr-label-tight">{source.label}</span>
      <span class="nm-pill" data-state={saved[source.id] ? 'connected' : 'disconnected'}>{saved[source.id] ? 'Saved' : 'Not set'}</span>
    </div>
    <p>{source.what}</p>
    <ol>
      {#each source.steps as step (step.link)}
        <li>{step.text} <a href={step.link} target="_blank" rel="noopener noreferrer">{step.linkText}</a></li>
      {/each}
      <li>Paste the key here and save it.</li>
    </ol>
    <p>{source.note}</p>
    <form onsubmit={(e) => { e.preventDefault(); void send(source.id, 'PUT', { value: typed[source.id] ?? '' }, 'Saved. Test it to be sure.'); }}>
      <label class="nm-field">
        <span class="sr-label-tight">API key</span>
        <input class="nm-text-input" type="password" autocomplete="off" bind:value={typed[source.id]} placeholder={saved[source.id] ? '********' : 'Paste the key'} />
      </label>
      <div class="row">
        <button class="nm-save-btn" disabled={busy !== null || !typed[source.id]?.trim()}>Save</button>
        {#if saved[source.id]}
          <button type="button" class="nm-btn-ghost" disabled={busy !== null} onclick={() => send(source.id, 'POST', {}, 'It works.')}>Test</button>
          <button type="button" class="nm-btn-ghost" disabled={busy !== null} onclick={() => send(source.id, 'PUT', { value: '' }, 'Removed.')}>Remove</button>
        {/if}
        {#if said[source.id]}<span role="status" class:bad={!said[source.id].ok}>{said[source.id].text}</span>{/if}
      </div>
    </form>
  </section>
{/each}

<style>
  p, ol { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  ol { padding-left: 1.4em; list-style: decimal; }
  li { margin: 2px 0; }
  a { color: var(--accent-text); }
  form { display: grid; gap: 10px; }
  .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  .row span { font-size: var(--fs-body-sm); color: var(--success); }
  .row span.bad { color: var(--error); }
</style>
