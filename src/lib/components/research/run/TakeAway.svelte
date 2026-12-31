<script lang="ts">
  // The whole run taken elsewhere: as a file, by link, or into the owner's
  // knowledge graph. Sits with Things made. A link's token is stored hashed, so
  // it can be copied only when it is made.
  import { onMount, untrack } from 'svelte';
  import { send } from './send';
  import type { ViewProps } from './view';

  let { run, owner, refresh, page }: ViewProps = $props();

  let token = $state('');
  let linked = $state(untrack(() => !!page?.shared));
  let confirming = $state<'share' | 'intel' | null>(null);
  let busy = $state('');
  let said = $state('');
  let problem = $state<{ key: string; text: string } | null>(null);
  let graph = $state<{ committed: boolean; pending?: boolean; entities: number; relationships: number; lastError?: string | null } | null>(null);

  const finished = $derived(run.status === 'complete' || run.status === 'partial' || run.status === 'resting');

  onMount(async () => {
    if (!owner) return;
    const sent = await send(`/api/research/${run.id}/to-intel`);
    if (sent.ok) graph = sent.data as typeof graph;
  });

  async function act(key: string, work: () => ReturnType<typeof send>, after: (data: Record<string, any>) => string) {
    busy = key;
    said = '';
    problem = null;
    const sent = await work();
    if (sent.ok) {
      said = after(sent.data);
      confirming = null;
      await refresh();
    } else problem = { key, text: sent.error };
    busy = '';
  }

  const share = () =>
    act(
      'share',
      () => send(`/api/deepdive/${run.id}/share`, 'POST', { rotate: linked }),
      (d) => {
        token = d.token;
        linked = true;
        return 'Link made. Copy it now, because it is not shown again.';
      },
    );
  const unshare = () =>
    act(
      'share',
      () => send(`/api/deepdive/${run.id}/share`, 'DELETE'),
      () => {
        token = '';
        linked = false;
        return 'The link no longer works.';
      },
    );
  const commit = () =>
    act(
      'intel',
      () => send(`/api/research/${run.id}/to-intel`, 'POST'),
      (d) => {
        graph = { committed: graph?.committed ?? false, pending: true, entities: d.entities ?? 0, relationships: d.relationships ?? 0 };
        return `${d.entities ?? 0} names and ${d.relationships ?? 0} ties are waiting to be added. It happens in the background.`;
      },
    );

  const address = $derived(token ? `${location.origin}/deepdive/share/${token}` : '');
  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      said = 'Link copied.';
    } catch {
      said = 'It could not be copied. Select the address and copy it.';
    }
  }
</script>

{#if run.report}
  <section aria-labelledby="away-h">
    <h3 id="away-h">The whole run</h3>
    <div class="row">
      <a class="btn" href="/api/deepdive/{run.id}/export/md" download>Download as Markdown</a>
      <a class="btn" href="/api/deepdive/{run.id}/export/docx" download>Download as Word</a>
      {#if page?.canWrite}
        {#if token}<button type="button" class="btn" onclick={copy}>Copy the link</button>{/if}
        {#if linked}<button type="button" class="btn" disabled={!!busy} onclick={unshare}>Turn the link off</button>{/if}
        <button type="button" class="btn" aria-expanded={confirming === 'share'} onclick={() => (confirming = 'share')}>{linked ? 'Make a new link' : 'Share by link'}</button>
      {/if}
      {#if owner && finished && !graph?.pending}
        <button type="button" class="btn" aria-expanded={confirming === 'intel'} onclick={() => (confirming = 'intel')}>{graph?.committed ? 'Add to intel again' : 'Add to intel'}</button>
      {/if}
    </div>
    {#if token}<p class="address">{address}</p>{:else if linked}<p class="quiet">It is shared by link. The address was shown when the link was made.</p>{/if}
    {#if confirming === 'share'}
      <div class="row ask">
        <p>{linked ? 'A new link replaces the old one, which stops working.' : 'Anyone with the link can read this run.'}</p>
        <button type="button" class="btn" disabled={!!busy} onclick={share}>{busy === 'share' ? 'Making it' : 'Make the link'}</button>
        <button type="button" class="btn" onclick={() => (confirming = null)}>Cancel</button>
      </div>
    {:else if confirming === 'intel'}
      <div class="row ask">
        <p>This adds the run’s names and ties to the knowledge graph the rest of the site reads.</p>
        <button type="button" class="btn" disabled={!!busy} onclick={commit}>{busy === 'intel' ? 'Adding' : 'Add them'}</button>
        <button type="button" class="btn" onclick={() => (confirming = null)}>Cancel</button>
      </div>
    {/if}
    {#if graph?.pending}<p class="quiet">Waiting to be added to intel.</p>{:else if graph?.committed}<p class="quiet">It is in intel.</p>{/if}
    {#if graph?.lastError}<p class="err">The last attempt to add it did not work: {graph.lastError}</p>{/if}
    <p role="status">{said}</p>
    {#if problem}<p class="err" role="alert">{problem.text}</p>{/if}
  </section>
{/if}

<style>
  section { margin-top: 36px; padding-top: 20px; border-top: 1px solid var(--line-strong); }
  h3 { margin: 0 0 12px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); letter-spacing: -0.04em; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .ask { margin-top: 12px; }
  .ask p { flex: 1 1 100%; }
  p { margin: 8px 0 0; font-size: var(--fs-body-sm); line-height: 1.5; }
  p:empty { display: none; }
  .btn { min-height: 44px; display: inline-flex; align-items: center; }
  .address { padding: 8px 10px; border: 1px solid var(--line-strong); font-family: var(--font-mono); font-size: var(--fs-label); overflow-wrap: anywhere; user-select: all; }
  .quiet { color: var(--text-secondary); }
  .err { color: var(--error); }
</style>
