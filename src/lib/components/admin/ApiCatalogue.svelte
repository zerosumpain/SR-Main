<script lang="ts">
  /** The APIs jkai and workflows may call: saved operations, and the catalogue with the key each service uses. */
  import { untrack } from 'svelte';
  // The SAME predicate the server binds with: a hand-written copy here once
  // offered `*.example.com` keys for the apex host, which the server refused.
  import { hostAllowed } from '$lib/secrets/host-match';
  import type { ApiRow, Integration, Secret } from './keys/types';

  let { register }: { register: { integrations: Integration[]; apis: ApiRow[]; secrets: Secret[] } } = $props();

  let integrations = $state<Integration[]>(untrack(() => register.integrations));
  let apis = $state<ApiRow[]>(untrack(() => register.apis));
  const secrets = $derived(register.secrets);

  let expanded = $state<string | null>(null);
  let busy = $state<string | null>(null);
  let msg = $state('');
  let msgBad = $state(false);
  let testResult = $state<Record<string, string>>({});

  function say(text: string, bad = false) {
    msg = text;
    msgBad = bad;
    setTimeout(() => (msg = ''), 5000);
  }

  async function refresh() {
    // The catalogue too: a test can change the state of the service it called.
    const [i, a] = await Promise.all([
      fetch('/api/admin/apis/integrations').then((r) => r.json()).catch(() => null),
      fetch('/api/admin/apis/catalog').then((r) => r.json()).catch(() => null),
    ]);
    if (i?.integrations) integrations = i.integrations;
    if (a?.apis) apis = a.apis;
  }

  // ── Integrations ────────────────────────────────────────────────────────
  async function testIntegration(row: Integration) {
    busy = `test:${row.key}`;
    testResult = { ...testResult, [row.key]: 'Running…' };
    try {
      const params: Record<string, string> = {};
      for (const p of row.params) if (p.example || p.default) params[p.name] = p.example || p.default || '';
      const res = await fetch('/api/admin/apis/integrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test', key: row.key, params, confirmWrite: false }),
      });
      const body = await res.json();
      if (body.result?.success) {
        const vals = Object.entries(body.result.values ?? {})
          .filter(([k]) => !k.endsWith('_error'))
          .map(([k, v]) => `${k} = ${typeof v === 'number' ? v : JSON.stringify(v)}`)
          .join(' · ');
        testResult = { ...testResult, [row.key]: `HTTP ${body.result.status} — ${vals || 'no named outputs'}` };
      } else {
        testResult = { ...testResult, [row.key]: `Failed: ${body.result?.error ?? body.error ?? 'unknown error'}` };
      }
      await refresh();
    } catch (e) {
      testResult = { ...testResult, [row.key]: `Network error: ${e instanceof Error ? e.message : ''}` };
    } finally {
      busy = null;
    }
  }

  async function removeIntegration(row: Integration) {
    if (!confirm(`Delete the "${row.name}" integration? The API and its credentials stay.`)) return;
    busy = `del:${row.key}`;
    try {
      const res = await fetch(`/api/admin/apis/integrations?key=${encodeURIComponent(row.key)}`, { method: 'DELETE' });
      if (res.ok) {
        integrations = integrations.filter((i) => i.key !== row.key);
        say(`Deleted "${row.name}"`);
      } else say((await res.json()).error ?? 'Delete failed', true);
    } finally {
      busy = null;
    }
  }

  // ── Catalogue ↔ credential binding ──────────────────────────────────────
  // The one place a service is joined to a credential. Until this existed the
  // join was writable only by jkai's `api_register` tool, so every canvas node
  // calling that API inherited a binding the owner could read but not change.
  // Nodes deliberately have no say: they pick the service, the register decides
  // the credential, and changing it here changes it for every node at once.
  function hostOf(baseUrl: string): string {
    try {
      return new URL(baseUrl).hostname;
    } catch {
      return '';
    }
  }

  /** Credentials that can actually authenticate this entry's host. */
  function boundSecrets(a: ApiRow): Secret[] {
    const host = hostOf(a.baseUrl);
    if (!host) return [];
    return secrets.filter((s) => s.injection.kind !== 'none' && hostAllowed(host, s.allowedHosts));
  }

  /**
   * The handle stored on the entry when no credential of that name is in the
   * registry any more — deleting a credential does not unbind the services
   * using it. Without this the `<select>` matches no option, the browser falls
   * back to the first one, and a broken binding reads as "no credential".
   */
  function danglingHandle(a: ApiRow): string | null {
    if (!a.secretHandle) return null;
    return secrets.some((s) => s.handle === a.secretHandle) ? null : a.secretHandle;
  }

  async function bindCredential(a: ApiRow, handle: string, el: HTMLSelectElement) {
    // Legacy `bearer-env` entries hold an env-var NAME that nothing in this UI
    // can type back in, so unbinding one destroys it for good. Refuse rather
    // than lose it; binding a real credential over it is still allowed, because
    // that is the migration we want.
    if (!handle && !a.secretHandle && a.auth !== 'none') {
      el.value = '';
      say(
        `${a.name} uses a legacy ${a.auth} reference, not a registry credential. ` +
          `Bind a credential to replace it — clearing it here would discard the env-var name with no way to restore it.`,
        true,
      );
      return;
    }
    busy = `bind:${a.key}`;
    try {
      const res = await fetch('/api/admin/apis/catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: a.key, handle }),
      });
      const body = await res.json();
      if (res.ok) {
        apis = apis.map((x) =>
          x.key === a.key
            ? { ...x, secretHandle: handle || undefined, auth: handle ? 'secret' : 'none' }
            : x,
        );
        say(handle ? `${a.name} now uses "${handle}"` : `${a.name} now calls unauthenticated`);
      } else {
        // The server refused (usually: that credential is not bound to this
        // host). Put the dropdown back to what is actually stored — otherwise it
        // shows a binding that does not exist.
        el.value = a.secretHandle ?? '';
        say(body.error ?? 'Could not change the credential', true);
      }
    } finally {
      busy = null;
    }
  }

  function fmtDate(d?: string): string {
    if (!d) return '—';
    return new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  const verifiedCount = $derived(integrations.filter((i) => i.status === 'verified').length);
</script>

{#if msg}
  <p class="flash" class:bad={msgBad} role="status">{msg}</p>
{/if}

<!-- ── Integrations ──────────────────────────────────────────────────── -->
<section class="nm-sec">
  <div class="nm-sec-hd">
    <span class="sr-label-tight">Integrations</span>
    <span class="nm-sec-meta">{integrations.length} recorded · {verifiedCount} verified</span>
  </div>

  {#if integrations.length === 0}
    <div class="nm-empty">
      Nothing recorded yet. Ask jkai for external data in <a href="/jkai">/jkai</a> — it researches the
      API, tests the call and records it here.
    </div>
  {:else}
    <div class="rows">
      {#each integrations as row (row.key)}
        <div class="row" class:open={expanded === row.key}>
          <button class="row-main" onclick={() => (expanded = expanded === row.key ? null : row.key)}>
            <span class="r-name">
              {row.name}
              {#if row.writes}<span class="nm-pill" data-state="warn">writes</span>{/if}
            </span>
            <span class="r-call"><b>{row.method}</b> {row.host}{row.path}</span>
            <span class="r-outs">
              {#if row.outputs.length}{row.outputs.map((o) => o.name).join(', ')}{:else}—{/if}
            </span>
            <span class="nm-pill" data-state={row.status === 'verified' ? 'ok' : row.status === 'broken' ? 'error' : 'info'}>
              {row.status}
            </span>
            <span class="r-by">{row.createdBy}</span>
          </button>

          {#if expanded === row.key}
            <div class="r-detail">
              {#if row.description}<p class="r-desc">{row.description}</p>{/if}
              <dl class="r-dl">
                <dt>Request</dt>
                <dd><code>{row.method} {row.baseUrl}{row.path}</code></dd>
                <dt>API</dt>
                <dd><code>{row.api}</code></dd>
                <dt>Credential</dt>
                <dd>
                  {#if row.secretHandle}
                    <code>🔒 {row.secretHandle}</code> — injected server-side, never shown
                  {:else}
                    none ({row.authKind})
                  {/if}
                </dd>
                {#if row.params.length}
                  <dt>Parameters</dt>
                  <dd>
                    {#each row.params as p (p.name)}
                      <div><code>{p.name}</code> <span class="dim">{p.in}{p.required ? ' · required' : ''}</span>{#if p.description} — {p.description}{/if}</div>
                    {/each}
                  </dd>
                {/if}
                {#if row.outputs.length}
                  <dt>Outputs</dt>
                  <dd>
                    {#each row.outputs as o (o.name)}
                      <div><code>{o.name}</code> <span class="dim">= {o.expr}</span>{#if o.unit} <span class="dim">({o.unit})</span>{/if}</div>
                    {/each}
                  </dd>
                {/if}
                <dt>Last test</dt>
                <dd>{row.lastTestSummary ?? '—'} <span class="dim">{fmtDate(row.lastTestedAt)}</span></dd>
                {#if row.docsUrl}
                  <dt>Docs</dt>
                  <dd><a href={row.docsUrl} target="_blank" rel="noreferrer">{row.docsUrl}</a></dd>
                {/if}
              </dl>

              <div class="r-actions">
                <button class="nm-save-btn" onclick={() => testIntegration(row)} disabled={busy === `test:${row.key}` || row.writes}>
                  {busy === `test:${row.key}` ? 'Testing…' : row.writes ? 'Test disabled (writes)' : 'Test now'}
                </button>
                <button class="danger-btn" onclick={() => removeIntegration(row)} disabled={busy === `del:${row.key}`}>
                  Delete
                </button>
                {#if testResult[row.key]}<span class="test-out">{testResult[row.key]}</span>{/if}
              </div>
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</section>

<!-- ── Catalogue ─────────────────────────────────────────────────────── -->
<section class="nm-sec">
  <div class="nm-sec-hd">
    <span class="sr-label-tight">API catalogue</span>
    <span class="nm-sec-meta">{apis.length}</span>
  </div>
  <p class="sec-lede">
    The hosts jkai is allowed to call at all. Every request is kept within the entry's base URL and
    SSRF-guarded. Grown by the nightly improvement engine and by jkai itself (<code>api_register</code>).
    Keys are added on <a href="/admin/connections/credentials#api-keys">Keys</a>. <strong>Which key a service uses is set here and only here</strong> — canvas nodes pick the service and inherit
    whatever this row says, so changing it changes every workflow using that API at once.
  </p>
  {#if apis.length === 0}
    <div class="nm-empty">Catalogue empty — it seeds on boot.</div>
  {:else}
    <div class="rows">
      {#each apis as a (a.key)}
        {@const bound = boundSecrets(a)}
        {@const boundHandles = new Set(bound.map((s) => s.handle))}
        {@const dangling = danglingHandle(a)}
        <div class="arow">
          <span class="a-name">{a.name}</span>
          <span class="a-base"><code>{a.baseUrl}</code></span>
          <span class="a-cred">
            <select
              class="a-cred-sel"
              aria-label={`Credential for ${a.name}`}
              value={a.secretHandle ?? ''}
              disabled={busy === `bind:${a.key}`}
              onchange={(e) => bindCredential(a, e.currentTarget.value, e.currentTarget)}
            >
              <option value="">— no credential —</option>
              {#if dangling}
                <!-- Keeps the stored binding selectable and visibly broken;
                     without it the browser silently falls back to the first
                     option and the row claims it has no credential. -->
                <option value={dangling}>⚠ {dangling} · missing from the registry</option>
              {/if}
              {#if bound.length}
                <optgroup label={`bound to ${hostOf(a.baseUrl) || 'this host'}`}>
                  {#each bound as s (s.handle)}
                    <option value={s.handle}>🔒 {s.handle}</option>
                  {/each}
                </optgroup>
              {/if}
              <optgroup label="not bound to this host">
                {#each secrets.filter((s) => !boundHandles.has(s.handle)) as s (s.handle)}
                  <option value={s.handle} disabled={s.injection.kind === 'none'}>
                    {s.handle}
                    {s.injection.kind === 'none' ? '· store-only' : `· ${s.allowedHosts.join(', ') || 'no hosts'}`}
                  </option>
                {/each}
              </optgroup>
            </select>
            {#if !a.secretHandle && a.auth !== 'none'}
              <span class="a-legacy" title="Legacy env-var reference — replace it with a registry credential">{a.auth}</span>
            {/if}
          </span>
          <span class="nm-pill" data-state={a.status === 'verified' ? 'ok' : a.status === 'broken' ? 'error' : 'info'}>{a.status}</span>
        </div>
      {/each}
    </div>
  {/if}
</section>

<style>
  .flash { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); margin: 0 0 0.6rem; }
  .flash.bad { color: var(--error); }
  .sec-lede { font-size: 0.82rem; color: var(--text-muted); line-height: 1.55; margin: 0 0 0.7rem; }
  .sec-lede a { color: var(--accent-text); }
  .sec-lede strong { color: var(--text-primary); }
  .dim { color: var(--text-ghost); }

  .rows { display: flex; flex-direction: column; border-top: 1px solid var(--divider); }

  .row { border-bottom: 1px solid var(--divider); }
  .row-main {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.4fr) minmax(0, 0.9fr) auto auto;
    align-items: center;
    gap: 0.85rem;
    width: 100%;
    padding: 0.7rem 0.5rem;
    background: none;
    border: 0;
    text-align: left;
    color: inherit;
    cursor: pointer;
  }
  .row-main:hover { background: var(--accent-tint-08); }
  .r-name { font-size: 0.92rem; color: var(--text-primary); display: flex; align-items: center; gap: 0.4rem; }
  .r-call, .r-outs { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .r-by { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-ghost); }

  .r-detail { padding: 0.2rem 0.5rem 0.9rem; }
  .r-desc { font-size: 0.85rem; color: var(--text-muted); margin: 0 0 0.5rem; }
  .r-dl { display: grid; grid-template-columns: 8rem 1fr; gap: 0.3rem 0.8rem; margin: 0; font-size: 0.8rem; }
  .r-dl dt { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-ghost); }
  .r-dl dd { margin: 0; color: var(--text-muted); overflow-wrap: anywhere; }
  .r-actions { display: flex; align-items: center; gap: 0.7rem; margin-top: 0.8rem; flex-wrap: wrap; }
  .test-out { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); }

  .arow {
    display: grid;
    align-items: center;
    gap: 0.7rem;
    padding: 0.6rem 0.5rem;
    border-bottom: 1px solid var(--divider);
    font-size: 0.8rem;
    color: var(--text-muted);
  }
  .arow { grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) minmax(0, 13rem) auto; }
  .a-base { font-family: var(--font-mono); font-size: var(--fs-label-xs); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .a-name { color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .a-cred { display: flex; align-items: center; gap: 0.4rem; min-width: 0; }
  .a-cred-sel {
    flex: 1; min-width: 0;
    padding: 0.25rem 0.3rem;
    background: var(--bg);
    color: var(--text-primary);
    border: 1px solid var(--divider);
    font-family: var(--font-mono); font-size: var(--fs-label-xs);
  }
  .a-cred-sel:disabled { opacity: 0.5; }
  .a-legacy { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-ghost); white-space: nowrap; }

  /* Why a credential is unavailable — read at a glance, not on hover. */

  .danger-btn { color: var(--error); }
  .danger-btn {
    background: none;
    border: 1px solid var(--error);
    padding: 0.35rem 0.7rem;
    font-family: var(--font-mono); font-size: var(--fs-label-xs);
    cursor: pointer;
  }
  .danger-btn:disabled { opacity: 0.5; cursor: default; }

  @media (max-width: 900px) {
    .row-main { grid-template-columns: 1fr auto; }
    .r-call, .r-outs, .r-by { display: none; }
    .arow { grid-template-columns: 1fr minmax(0, 9rem) auto; }
    .a-base { display: none; }
    .r-dl { grid-template-columns: 1fr; }
  }
</style>
