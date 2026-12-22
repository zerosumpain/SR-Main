<script lang="ts">
  import { enhance } from '$app/forms';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const WORDS: Record<string, string> = {
    oauth: 'signing in',
    openid: 'signing in',
    api_key: 'a key',
    import: 'an archive you upload',
    device: 'a device',
    provider_event: 'each event',
    provider_snapshot: 'a snapshot',
    inferred_delta: 'changes worked out between snapshots',
    archive_import: 'what the archive holds',
    device_observation: 'what the device saw',
  };
  const plain = (value: string) => WORDS[value] ?? value.replaceAll('_', ' ');
</script>

<svelte:head><title>Data sources — Admin</title></svelte:head>

<PageWrap width="wide">
  {#snippet head()}
    <PageHeader title="Data sources" sub="Where your activity can come from, and what each source still needs before it can be switched on." />
  {/snippet}

  <section class="master">
    <div class="switches"><span>Let jkai use these sources</span><strong class:ready={data.enabled}>{data.enabled ? 'On' : 'Off'}</strong><p>Nothing connects or syncs while this is off. Each source also has a switch of its own.</p><span>Place to keep sign-ins</span><strong class:ready={data.vaultConfigured}>{data.vaultConfigured ? 'Ready' : 'Missing'}</strong><p>Accounts and archives need <code>INTEGRATION_CREDENTIALS_KEY</code> set on the server.</p></div>
    <form method="POST" action="?/setFabric" use:enhance>
      <input type="hidden" name="enabled" value={data.enabled ? 'false' : 'true'} />
      <button>{data.enabled ? 'Turn off' : 'Turn on'}</button>
    </form>
  </section>

  <section class="catalogue">
    <div class="section-head"><span>Every source</span><a href="/jkai/sources">See it in jkai →</a></div>
    <div class="providers sr-grid" data-kind="cols">
      {#each data.providers as provider (provider.id)}
        <article>
          <div class="provider-head"><strong>{provider.name}</strong><span>{plain(provider.availability)}</span></div>
          <p>{provider.availabilityNote}</p>
          <dl>
            <div><dt>Comes by</dt><dd>{provider.modes.map(plain).join(', ')}</dd></div>
            <div><dt>Gives</dt><dd>{provider.evidenceModes.map(plain).join(', ')}</dd></div>
            <div><dt>Older days</dt><dd>{provider.supportsBackfill ? 'yes' : 'no'}</dd></div>
            <div><dt>On</dt><dd>{provider.enabled ? 'yes' : 'no'}</dd></div>
          </dl>
          {#if data.credentialState[provider.id]?.length}
            <ul class="secrets">
              {#each data.credentialState[provider.id] as secret (secret.name)}
                <li class:ready={secret.configured}><span>{secret.configured ? 'Set' : 'Missing'}</span>{secret.name}</li>
              {/each}
            </ul>
          {:else}
            <p class="no-secret">No key needed.</p>
          {/if}
          {#if provider.policyGate}<p class="policy">{provider.policyGate}</p>{/if}
          <form method="POST" action="?/setProvider" use:enhance>
            <input type="hidden" name="provider" value={provider.id} />
            <input type="hidden" name="enabled" value={provider.enabled ? 'false' : 'true'} />
            <button disabled={provider.availability !== 'available' && provider.availability !== 'beta'}>{provider.enabled ? 'Turn off' : 'Turn on'}</button>
          </form>
        </article>
      {/each}
    </div>
  </section>
</PageWrap>

<style>
  .master { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 16px; border: 1px solid var(--line-strong); }
  .master div { display: grid; grid-template-columns: auto 1fr; align-items: baseline; gap: 5px 12px; }
  .master span { font-size: var(--fs-body-sm); font-weight: 600; color: var(--text-primary); }
  .master strong { color: var(--text-muted); }
  .master strong.ready { color: var(--success); }
  .master p { grid-column: 1 / -1; margin: 0 0 8px; color: var(--text-muted); font-size: var(--fs-label); }
  button { padding: calc(6px * var(--density-control)) 12px; border: var(--control-w) solid var(--line-strong); border-radius: var(--radius-control); background: transparent; color: var(--text-primary); font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: var(--case-control); cursor: pointer; white-space: nowrap; }
  button:hover:not(:disabled) { border-color: var(--text-primary); }
  button:disabled { border-color: var(--line-strong); color: var(--text-ghost); cursor: default; }
  .catalogue { margin-top: 28px; }
  .section-head { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 9px; font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; color: var(--text-muted); }
  .section-head a { color: var(--accent-text); text-decoration: none; }
  .providers { display: grid; --cols: 2; border-top: 1px solid var(--line-strong); border-left: 1px solid var(--line-strong); gap: 0; }
  article { display: flex; flex-direction: column; padding: 16px; border-right: 1px solid var(--line-strong); border-bottom: 1px solid var(--line-strong); }
  .provider-head { display: flex; justify-content: space-between; gap: 12px; }
  .provider-head strong { font-family: var(--font-display); font-size: var(--fs-display-xs); font-weight: var(--font-display-weight); letter-spacing: var(--tracking-display); }
  .provider-head span { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; color: var(--text-ghost); }
  article > p { margin: 7px 0 13px; color: var(--text-muted); font-size: var(--fs-label); line-height: 1.45; }
  dl { margin: 0; }
  dl div { display: grid; grid-template-columns: 80px 1fr; gap: 10px; padding: 4px 0; border-top: 1px solid var(--line-subtle, var(--line-strong)); }
  dt, dd { margin: 0; font-size: var(--fs-label); }
  dt { color: var(--text-muted); }
  dd { overflow-wrap: anywhere; }
  .secrets { list-style: none; margin: 13px 0 0; padding: 0; }
  .secrets li { display: flex; gap: 8px; color: var(--text-ghost); font-family: var(--font-mono); font-size: var(--fs-label-xs); }
  .secrets span { width: 56px; color: var(--error); }
  .secrets li.ready span { color: var(--success); }
  .no-secret { color: var(--text-ghost); }
  article > .policy { color: var(--accent-text); }
  article form { margin-top: auto; padding-top: 14px; }
  @media (max-width: 720px) {
    .providers { grid-template-columns: 1fr; --cols: 1; }
    .master { align-items: flex-start; flex-direction: column; }
  }
</style>
