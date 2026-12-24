<script lang="ts">
  /** api_secrets: keys jkai and workflows may send to a named host, and never read. */
  import { onMount, tick, untrack } from 'svelte';
  import { page } from '$app/state';
  import { fileKeys } from './file-keys';
  import GroupHead from './GroupHead.svelte';
  import type { CredSpec, Secret } from './types';

  let {
    secrets = $bindable(),
    refSources,
    credentialSpecs,
    truelayerLink,
  }: {
    secrets: Secret[];
    refSources: Array<{ key: string; label: string }>;
    credentialSpecs: CredSpec[];
    truelayerLink: string | null;
  } = $props();

  const entries = $derived(fileKeys(secrets).entries);

  let busy = $state<string | null>(null);
  let msg = $state('');
  let msgBad = $state(false);
  /** The long form, shut until it is wanted. */
  let formOpen = $state(false);

  function say(text: string, bad = false) {
    msg = text;
    msgBad = bad;
    setTimeout(() => (msg = ''), 5000);
  }

  async function refresh() {
    const s = await fetch('/api/admin/apis/secrets').then((r) => r.json()).catch(() => null);
    if (s?.secrets) secrets = s.secrets;
  }

  // ── TrueLayer reconnect ─────────────────────────────────────────────────
  // Bank consent lapses after 90 days and the refresh token dies with it
  // (invalid_grant). Open the consent link, sign in to the bank, paste the
  // code (or the whole redirect URL) back; the server stores the new token.
  // Built server-side (it reads only the client_id); an anchor rather than a
  // window.open after a fetch, which popup blockers swallow.
  let tlCode = $state('');

  async function submitTrueLayerCode() {
    busy = 'tl:code';
    try {
      const res = await fetch('/api/admin/apis/oauth/truelayer', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: tlCode }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      tlCode = '';
      say('TrueLayer reconnected — new refresh token stored.');
      await refresh();
    } catch (e) {
      say(`TrueLayer reconnect failed: ${(e as Error).message}`, true);
    } finally {
      busy = null;
    }
  }

  // ── Credentials ─────────────────────────────────────────────────────────
  let sHandle = $state('');
  let sLabel = $state('');
  let sSource = $state<'ref' | 'vault'>('vault');
  let sValue = $state('');
  let sRefKey = $state(untrack(() => refSources[0]?.key ?? ''));
  let sInjKind = $state<'bearer' | 'header' | 'query' | 'basic' | 'none'>('bearer');
  let sInjName = $state('');
  /** Which field of a stored credential SET is sent (header/query), and which
   *  two make up a Basic pair. Blank = the whole stored value. */
  let sInjField = $state('');
  let sInjUserField = $state('');
  let sInjPassField = $state('');
  let sHosts = $state('');
  let sPaths = $state('');
  let sMethods = $state('GET, HEAD');
  let sNotes = $state('');
  let editing = $state(false);

  function loadSecret(s: Secret) {
    sHandle = s.handle;
    sLabel = s.label;
    sSource = s.source === 'ref' ? 'ref' : 'vault';
    sValue = '';
    sRefKey = s.refKey ?? refSources[0]?.key ?? '';
    sInjKind = (s.injection.kind as 'bearer' | 'header' | 'query' | 'basic' | 'none') ?? 'bearer';
    sInjName = s.injection.name ?? '';
    sInjField = s.injection.field ?? '';
    sInjUserField = s.injection.usernameField ?? '';
    sInjPassField = s.injection.passwordField ?? '';
    sHosts = s.allowedHosts.join(', ');
    sPaths = s.allowedPathPrefixes.join(', ');
    sMethods = (s.allowedMethods ?? ['GET', 'HEAD']).join(', ');
    sNotes = s.notes ?? '';
    editing = true;
    formOpen = true;
  }

  /** Open one row's form, from here or from the key it points at further up the page. */
  export async function edit(handle: string) {
    const row = secrets.find((s) => s.handle === handle);
    if (!row) return;
    loadSecret(row);
    await tick();
    document.getElementById('key-form')?.scrollIntoView({ block: 'start' });
  }

  function resetSecretForm() {
    sHandle = '';
    sLabel = '';
    sSource = 'vault';
    sValue = '';
    sRefKey = refSources[0]?.key ?? '';
    sInjKind = 'bearer';
    sInjName = '';
    sInjField = '';
    sInjUserField = '';
    sInjPassField = '';
    sHosts = '';
    sPaths = '';
    sMethods = 'GET, HEAD';
    sNotes = '';
    editing = false;
    formOpen = false;
  }

  // ── Quick-add from the credential catalogue ─────────────────────────────
  // The generic form below can express any credential, but a multi-row one (an
  // OAuth provider's stored credential set PLUS the ref row that mints access
  // tokens from it) has to be assembled by hand in the right order, and getting
  // it wrong leaves a handle that looks registered and fails at run time. This
  // posts `{provider, fields}` to the same endpoint the jkai modal uses, so the
  // server writes every row from the code catalogue in one go.
  // `?provider=<key>` opens that provider's form straight away, so a page
  // elsewhere that needs a credential can link a novice directly to the one
  // field they have to fill rather than to a nine-field generic form. Unknown
  // values are ignored, leaving the page in its normal state.
  let quickProvider = $state(
    untrack(() => {
      const asked = page.url.searchParams.get('provider');
      return credentialSpecs.some((s) => s.provider === asked) ? (asked as string) : '';
    }),
  );
  // This is the last group on the page, so a link to one provider has to go to it.
  onMount(() => {
    if (quickProvider) document.getElementById('key-providers')?.scrollIntoView();
  });
  let quickValues = $state<Record<string, string>>({});

  const quickSpec = $derived(credentialSpecs.find((s) => s.provider === quickProvider) ?? null);
  const quickMissing = $derived(
    (quickSpec?.fields ?? []).filter((f) => f.required && !String(quickValues[f.key] ?? '').trim()).length,
  );

  function openQuickAdd(spec: CredSpec) {
    quickProvider = spec.provider;
    quickValues = {};
  }

  function closeQuickAdd() {
    quickProvider = '';
    quickValues = {};
  }

  async function saveQuickAdd() {
    const spec = quickSpec;
    if (!spec || quickMissing) return;
    busy = 'quick';
    try {
      // The server assembles a multi-field credential set from exactly the keys
      // the catalogue declared, so a set can never gain a field here.
      const res = await fetch('/api/admin/apis/secrets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: spec.provider,
          fields: Object.fromEntries(
            spec.fields
              .map((f) => [f.key, String(quickValues[f.key] ?? '').trim()])
              .filter(([, v]) => v !== ''),
          ),
        }),
      });
      const body = await res.json();
      if (res.ok) {
        const rows = [spec.handle, ...spec.companions.map((c) => c.handle)].join(' + ');
        say(`Stored ${spec.title} — registered ${rows}`);
        closeQuickAdd();
        await refresh();
      } else say(body.error ?? 'Save failed', true);
    } finally {
      busy = null;
    }
  }

  async function saveSecret() {
    busy = 'secret';
    try {
      const res = await fetch('/api/admin/apis/secrets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle: sHandle,
          label: sLabel || sHandle,
          source: sSource,
          value: sSource === 'vault' && sValue ? sValue : undefined,
          refKey: sSource === 'ref' ? sRefKey : undefined,
          injection:
            sInjKind === 'bearer' || sInjKind === 'none'
              ? { kind: sInjKind }
              : sInjKind === 'basic'
                ? {
                    kind: 'basic',
                    usernameField: sInjUserField.trim() || 'username',
                    passwordField: sInjPassField.trim() || 'password',
                  }
                : { kind: sInjKind, name: sInjName, field: sInjField.trim() || undefined },
          allowedHosts: sHosts.split(',').map((h) => h.trim()).filter(Boolean),
          allowedPathPrefixes: sPaths.split(',').map((p) => p.trim()).filter(Boolean),
          allowedMethods: sMethods.split(',').map((m) => m.trim().toUpperCase()).filter(Boolean),
          notes: sNotes,
        }),
      });
      const body = await res.json();
      if (res.ok) {
        say(`Saved credential "${body.secret.handle}"`);
        sValue = '';
        resetSecretForm();
        await refresh();
      } else say(body.error ?? 'Save failed', true);
    } finally {
      busy = null;
    }
  }

  async function removeSecret(s: Secret) {
    if (!confirm(`Delete credential "${s.handle}"? Any API using it will stop authenticating.`)) return;
    busy = `dels:${s.handle}`;
    try {
      const res = await fetch(`/api/admin/apis/secrets?handle=${encodeURIComponent(s.handle)}`, { method: 'DELETE' });
      if (res.ok) {
        secrets = secrets.filter((x) => x.handle !== s.handle);
        if (editing && sHandle === s.handle) resetSecretForm();
        say(`Deleted "${s.handle}"`);
      } else say((await res.json()).error ?? 'Delete failed', true);
    } finally {
      busy = null;
    }
  }

  function fmtDate(d?: string): string {
    if (!d) return '—';
    return new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
</script>

{#snippet keyRow(s: Secret, behind: boolean)}
  <div class="srow" class:behind id="key-{s.handle}">
    <span class="s-handle"><code>{s.handle}</code> {s.label}</span>
    <span class="nm-pill" data-state={s.available ? 'ok' : 'error'}>{s.available ? 'available' : 'unavailable'}</span>
    <span class="s-acts">
      <button class="link-btn" onclick={() => edit(s.handle)}>edit</button>
      <button class="link-btn danger" onclick={() => removeSecret(s)} disabled={busy === `dels:${s.handle}`}>delete</button>
    </span>
    <!-- Where it may go is the security boundary, so it is never cut short or hidden. -->
    <span class="s-facts">
      {s.injection.kind === 'none' ? 'Only for' : 'Sent to'} {s.allowedHosts.join(', ')}{s.allowedPathPrefixes.length ? `, under ${s.allowedPathPrefixes.join(', ')}` : ''}
      · {s.injection.kind}{s.injection.name ? `:${s.injection.name}` : ''} {(s.allowedMethods ?? ['GET', 'HEAD']).join('/')}
      · {s.source === 'ref' ? `ref:${s.refKey}` : s.hint ? `…${s.hint}` : 'stored'}
      · {s.useCount} uses{s.lastUsedAt ? `, last ${fmtDate(s.lastUsedAt)}` : ''}
    </span>
  </div>
  {#if !s.available && s.unavailableReason}
    <!-- Inline, not a title tooltip. A half-registered credential reads as
         fine at a glance and only fails when a canvas runs it, so the
         reason has to be visible without hovering. -->
    <p class="s-why">{s.unavailableReason}</p>
  {/if}
{/snippet}

<GroupHead id="api-keys" title="Keys for other APIs">
  {#snippet note()}The services that use them are on <a href="/admin/ai/tools?tab=apis">Tools, under APIs</a>.{/snippet}
</GroupHead>
{#if msg}
  <p class="flash" class:bad={msgBad} role="status">{msg}</p>
{/if}

<section class="nm-sec">
  <div class="nm-sec-hd">
    <span class="sr-label-tight">Registered keys</span>
    <span class="nm-sec-meta">{entries.length}</span>
  </div>
  <p class="sec-lede">
    jkai sees only the <em>handle</em> and the hosts each credential is allowed to authenticate. Values
    are write-only: they are never returned by any endpoint, never shown here, and are scrubbed out of
    API responses before the model sees them. <strong>The host list is the security boundary</strong> —
    a credential is only ever sent to a host you list, so a compromised or prompt-injected agent cannot
    redirect it elsewhere.
  </p>

  {#if entries.length}
    <div class="rows">
      {#each entries as e (e.main.handle)}
        {@render keyRow(e.main, false)}
        {#if e.signIn}{@render keyRow(e.signIn, true)}{/if}
      {/each}
    </div>
  {:else}
    <div class="nm-empty">No credentials registered. Add one below to let jkai authenticate an API.</div>
  {/if}
</section>

{#if truelayerLink && !editing}
  <section class="nm-sec" id="key-truelayer">
    <div class="nm-sec-hd"><span class="sr-label-tight">Reconnect TrueLayer</span></div>
    <p class="sec-lede">
      When the bank consent lapses (every 90 days) the stored refresh token stops working and
      TrueLayer canvases fail with <code>invalid_grant</code>. Open the consent link, sign in to the
      bank, then paste the code — or the whole URL of the page TrueLayer lands you on — below. Codes
      are single-use and expire within minutes.
    </p>
    <div class="r-actions">
      <a class="link-btn" href={truelayerLink} target="_blank" rel="noopener noreferrer">1. Open bank consent link ↗</a>
    </div>
    <input class="nm-text-input" type="password" bind:value={tlCode} placeholder="2. paste the code or redirect URL" autocomplete="off" />
    <div class="r-actions">
      <button class="nm-save-btn" onclick={submitTrueLayerCode} disabled={busy === 'tl:code' || !tlCode.trim()}>
        {busy === 'tl:code' ? 'Reconnecting…' : '3. Store new token'}
      </button>
    </div>
  </section>
{/if}

{#if credentialSpecs.length && !editing}
  <section class="nm-sec" id="key-providers">
    <div class="nm-sec-hd"><span class="sr-label-tight">Known providers</span></div>
    <p class="sec-lede">
      These write every row the provider needs in one go — an OAuth provider stores its credential
      set <em>and</em> the handle that mints access tokens from it, correctly bound. Prefer this over
      adding the rows by hand, where the two can be created out of order.
    </p>
    <div class="quick-row">
      {#each credentialSpecs as spec (spec.provider)}
        <button
          class="link-btn"
          class:is-on={quickProvider === spec.provider}
          onclick={() => (quickProvider === spec.provider ? closeQuickAdd() : openQuickAdd(spec))}
        >{spec.title}</button>
      {/each}
    </div>

    {#if quickSpec}
      {#key quickSpec.provider}
        <div class="quick-form">
          <p class="quick-dest">
            Writes <code>{quickSpec.handle}</code> ({quickSpec.hosts.join(', ')}){#each quickSpec.companions as c (c.handle)}
              &nbsp;+ <code>{c.handle}</code> ({c.hosts.join(', ')}){/each}.
            {#if quickSpec.helpUrl}
              <a href={quickSpec.helpUrl} target="_blank" rel="noopener noreferrer">Where to find these</a>.
            {/if}
          </p>
          {#each quickSpec.fields as f (f.key)}
            <label class="nm-field">
              <span class="sr-label-tight">{f.label}{#if !f.required}<em> (optional)</em>{/if}</span>
              <input
                class="nm-text-input"
                type={f.type === 'password' ? 'password' : 'text'}
                placeholder={f.placeholder ?? ''}
                autocomplete="off"
                value={quickValues[f.key] ?? ''}
                oninput={(e) => (quickValues = { ...quickValues, [f.key]: e.currentTarget.value })}
              />
              {#if f.help}<span class="field-help">{f.help}</span>{/if}
            </label>
          {/each}
          <div class="r-actions">
            <button class="nm-save-btn" onclick={saveQuickAdd} disabled={busy === 'quick' || quickMissing > 0}>
              {busy === 'quick' ? 'Saving…' : `Store ${quickSpec.title}`}
            </button>
            <button class="link-btn" onclick={closeQuickAdd}>cancel</button>
          </div>
        </div>
      {/key}
    {/if}
  </section>
{/if}

{#if formOpen}
  <section class="nm-sec" id="key-form">
    <div class="nm-sec-hd"><span class="sr-label-tight">{editing ? `Edit “${sHandle}”` : 'Add a credential'}</span></div>
    <div class="nm-form-row sr-grid" data-kind="cols">
      <label class="nm-field">
        <span class="sr-label-tight">Handle</span>
        <input class="nm-text-input" type="text" bind:value={sHandle} placeholder="openrouter" readonly={editing} />
      </label>
      <label class="nm-field">
        <span class="sr-label-tight">Label</span>
        <input class="nm-text-input" type="text" bind:value={sLabel} placeholder="OpenRouter API key" />
      </label>
    </div>

    <div class="nm-form-row sr-grid" data-kind="cols">
      <label class="nm-field">
        <span class="sr-label-tight">Source</span>
        <select class="nm-text-input" bind:value={sSource}>
          <option value="vault">Store a value here (encrypted, this host only)</option>
          <option value="ref">Point at a key the site already has</option>
        </select>
      </label>
      {#if sSource === 'vault'}
        <label class="nm-field">
          <span class="sr-label-tight">Value {#if editing}<em>(blank = keep existing)</em>{/if}</span>
          <input class="nm-text-input" type="password" bind:value={sValue} placeholder="paste the key — never shown again" autocomplete="off" />
        </label>
      {:else}
        <label class="nm-field">
          <span class="sr-label-tight">Existing key</span>
          <select class="nm-text-input" bind:value={sRefKey}>
            {#each refSources as r (r.key)}<option value={r.key}>{r.label}</option>{/each}
          </select>
        </label>
      {/if}
    </div>

    <div class="nm-form-row sr-grid" data-kind="cols">
      <label class="nm-field">
        <span class="sr-label-tight">How it is sent</span>
        <select class="nm-text-input" bind:value={sInjKind}>
          <option value="bearer">Authorization: Bearer &lt;key&gt;</option>
          <option value="header">Custom header</option>
          <option value="query">Query parameter</option>
          <option value="basic">HTTP Basic — username + password from a set</option>
          <option value="none">Store only — never attached to a request</option>
        </select>
      </label>
      {#if sInjKind === 'header' || sInjKind === 'query'}
        <label class="nm-field">
          <span class="sr-label-tight">{sInjKind === 'header' ? 'Header name' : 'Parameter name'}</span>
          <input class="nm-text-input" type="text" bind:value={sInjName} placeholder={sInjKind === 'header' ? 'X-API-Key' : 'api_key'} />
        </label>
        <label class="nm-field">
          <span class="sr-label-tight">Field <em>(optional — for a credential set)</em></span>
          <input class="nm-text-input" type="text" bind:value={sInjField} placeholder="consumer_key" />
        </label>
      {/if}
      {#if sInjKind === 'basic'}
        <label class="nm-field">
          <span class="sr-label-tight">Username field</span>
          <input class="nm-text-input" type="text" bind:value={sInjUserField} placeholder="username" />
        </label>
        <label class="nm-field">
          <span class="sr-label-tight">Password field</span>
          <input class="nm-text-input" type="text" bind:value={sInjPassField} placeholder="password" />
        </label>
      {/if}
    </div>
    {#if sInjKind === 'basic' || ((sInjKind === 'header' || sInjKind === 'query') && sInjField)}
      <p class="inj-note">
        This reads a credential <em>set</em>: paste the value as a JSON object with those field names, e.g.
        <code>{'{"username":"…","password":"…"}'}</code>. Only the named field reaches the wire — the rest of
        the set stays encrypted at rest.
      </p>
    {/if}
    {#if sInjKind === 'none'}
      <p class="inj-note">
        A store-only credential is never attached to an outbound request — <code>resolveSecretForUrl</code>
        refuses it outright. Use it for a credential <em>set</em> that server code trades for something
        else, such as the <code>client_id</code> / <code>client_secret</code> / <code>refresh_token</code>
        JSON an OAuth provider's <code>*-oauth</code> row holds. Bind it to the <strong>token</strong>
        host, and paste the value as a JSON object.
      </p>
    {/if}

    <label class="nm-field">
      <span class="sr-label-tight">Allowed hosts <em>(comma separated — required)</em></span>
      <input class="nm-text-input" type="text" bind:value={sHosts} placeholder="openrouter.ai, *.openrouter.ai" />
    </label>
    <label class="nm-field">
      <span class="sr-label-tight">Allowed path prefixes <em>(optional — least privilege)</em></span>
      <input class="nm-text-input" type="text" bind:value={sPaths} placeholder="/api/v1/credits, /api/v1/key" />
    </label>
    <label class="nm-field">
      <span class="sr-label-tight">Allowed methods <em>(blank = read-only GET, HEAD)</em></span>
      <input class="nm-text-input" type="text" bind:value={sMethods} placeholder="GET, HEAD" />
    </label>
    <label class="nm-field">
      <span class="sr-label-tight">Notes <em>(optional)</em></span>
      <input class="nm-text-input" type="text" bind:value={sNotes} placeholder="what this key is for" />
    </label>

    <div class="r-actions">
      <button class="nm-save-btn" onclick={saveSecret} disabled={busy === 'secret' || !sHandle || !sHosts}>
        {busy === 'secret' ? 'Saving…' : editing ? 'Update credential' : 'Add credential'}
      </button>
      <button class="link-btn" onclick={resetSecretForm}>cancel</button>
        {#if editing}
          <button class="link-btn danger" onclick={() => { const row = secrets.find((s) => s.handle === sHandle); if (row) removeSecret(row); }}>delete</button>
        {/if}
    </div>
  </section>
{:else}
  <button type="button" class="nm-btn-ghost" onclick={() => (formOpen = true)}>Add any other key</button>
{/if}

<style>
  .flash { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); margin: 0 0 0.6rem; }
  .flash.bad { color: var(--error); }
  .sec-lede { font-size: 0.82rem; color: var(--text-muted); line-height: 1.55; margin: 0 0 0.7rem; }
  .sec-lede strong { color: var(--text-primary); }
  .dim { color: var(--text-ghost); }

  .rows { display: flex; flex-direction: column; border-top: 1px solid var(--divider); }

  .r-actions { display: flex; align-items: center; gap: 0.7rem; margin-top: 0.8rem; flex-wrap: wrap; }

  .srow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    padding: 0.6rem 0.5rem;
    border-bottom: 1px solid var(--divider);
    font-size: 0.8rem;
    color: var(--text-muted);
  }
  .s-handle { flex: 1 1 200px; min-width: 0; color: var(--text-primary); overflow-wrap: anywhere; }
  .s-facts { flex-basis: 100%; font-family: var(--font-mono); font-size: var(--fs-label-xs); line-height: 1.5; overflow-wrap: anywhere; }
  .s-acts { display: flex; gap: 0.5rem; }


  /* Why a credential is unavailable — read at a glance, not on hover. */
  .s-why {
    margin: 0; padding: 0.35rem 0 0.6rem 0.2rem;
    border-bottom: 1px solid var(--divider);
    font-size: 0.78rem; line-height: 1.5; color: var(--error);
  }

  .inj-note { margin: 0; font-size: 0.78rem; line-height: 1.55; color: var(--text-muted); }
  .inj-note code { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-primary); }
  .inj-note strong { color: var(--text-primary); }

  .quick-row { display: flex; flex-wrap: wrap; gap: 0.9rem; }
  .link-btn.is-on { color: var(--accent-text); }
  .quick-form { display: flex; flex-direction: column; gap: 0.5rem; margin-top: 0.4rem; }
  .quick-dest { margin: 0; font-size: 0.78rem; line-height: 1.55; color: var(--text-muted); }
  .quick-dest code { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-primary); }
  .quick-dest a { color: var(--accent-text); }
  .field-help { font-size: 0.75rem; line-height: 1.45; color: var(--text-muted); }

  .link-btn {
    background: none; border: 0; padding: 0;
    font-family: var(--font-mono); font-size: var(--fs-label-xs);
    color: var(--text-muted); cursor: pointer; text-decoration: underline;
  }
  .link-btn:hover { color: var(--text-primary); }
  .link-btn.danger { color: var(--error); }

  /* The stored sign-in a key mints its tokens from, set in under it. */
  .srow.behind { padding-left: 1.5rem; }
</style>
