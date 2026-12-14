<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import { enhance } from '$app/forms';
  import type { PageData, ActionData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const bp = $derived(data.basePrompt);
  const isCustom = $derived(!!bp.custom);

  type Status = {
    source?: string;
    status?: string;
    qr?: string | null;
    connectedNumber?: string | null;
    note?: string;
    error?: string;
  };

  // NB: not named `state` — that shadows the $state rune and the compiler reads
  // the initialiser as referring to itself.
  let wa = $state<Status>({ status: 'loading' });
  let qrSvg = $state('');
  let timer: ReturnType<typeof setInterval> | undefined;

  async function poll(): Promise<void> {
    try {
      const res = await fetch('/api/admin/whatsapp/qr');
      const next = (await res.json()) as Status;
      wa = next;
      qrSvg = next.qr ? await renderQr(next.qr) : '';
    } catch (err) {
      wa = { status: 'error', error: err instanceof Error ? err.message : 'poll failed' };
    }
  }

  async function renderQr(text: string): Promise<string> {
    const QRCode = (await import('qrcode')).default;
    return QRCode.toString(text, { type: 'svg', margin: 1, width: 300 });
  }

  let unpairing = $state(false);
  let unpairMsg = $state('');

  async function unpair(): Promise<void> {
    const who = wa.connectedNumber ? `+${wa.connectedNumber}` : 'the current WhatsApp account';
    if (!confirm(`Unlink the site from ${who}? WhatsApp sends stop until a phone scans the new QR.`)) return;
    unpairing = true;
    unpairMsg = '';
    try {
      const res = await fetch('/api/admin/whatsapp/unpair', { method: 'POST' });
      const body = (await res.json().catch(() => ({}))) as { loggedOut?: boolean; error?: string };
      if (!res.ok) unpairMsg = `Unpair failed: ${body.error ?? res.status}`;
      else
        unpairMsg = body.loggedOut
          ? 'Unlinked — the device is gone from that phone. Scan the new QR with the right one.'
          : 'Session dropped. It was not connected, so also remove "strange-rambling" from the old phone\'s Linked devices.';
      await poll();
    } finally {
      unpairing = false;
    }
  }

  onMount(() => {
    poll();
    // A WhatsApp pairing code rotates roughly every 20 seconds.
    timer = setInterval(poll, 2000);
  });
  onDestroy(() => { if (timer) clearInterval(timer); });
</script>

<svelte:head><title>WhatsApp · Connections</title></svelte:head>

<!-- No in-page crumb: the top bar's back cell is the way up now, and unlike a
     hand-written link it carries the ?token= an admin session is holding. -->
<PageWrap>
  {#snippet head()}
    <PageHeader
      kicker="Connections"
      title="WhatsApp"
      sub="Pair the site's WhatsApp bridge with a phone. The pairing code rotates every few seconds; this page keeps up."
    >
      {#snippet actions()}
        <a class="cta" href="/admin/connections/whatsapp/contacts">Contacts and groups</a>
      {/snippet}
    </PageHeader>
  {/snippet}

  <section class="nm-sec wa">
    <p class="status">
      <span class="dot" class:ok={wa.status === 'connected'} class:warn={wa.status === 'connecting' || wa.status === 'qr_pending'}></span>
      <strong>{wa.status ?? 'unknown'}</strong>
      {#if wa.connectedNumber}<span class="muted">· {wa.connectedNumber}</span>{/if}
      {#if wa.source}<span class="muted">· via {wa.source}</span>{/if}
    </p>

    {#if wa.error}<p class="err">{wa.error}</p>{/if}
    {#if wa.note}<p class="note">{wa.note}</p>{/if}

    {#if qrSvg}
      <div class="qr">{@html qrSvg}</div>
      <p class="how">
        On your phone: <strong>WhatsApp → Settings → Linked devices → Link a device</strong>, then scan this.
        The code rotates every few seconds; this page keeps up.
      </p>
    {:else if wa.status === 'connected'}
      <p class="how">Paired{wa.connectedNumber ? ` to +${wa.connectedNumber}` : ''} — nothing to scan.</p>
    {:else}
      <p class="how muted">Waiting for a pairing code…</p>
    {/if}

    {#if wa.status !== 'unreachable' && wa.status !== 'loading'}
      <div class="actions">
        <button class="nm-link-btn danger" onclick={unpair} disabled={unpairing}>
          {unpairing ? 'Unpairing…' : wa.status === 'connected' ? 'Unpair & re-pair' : 'Reset pairing'}
        </button>
        <span class="muted">Unlinks the site from its WhatsApp account and shows a fresh QR — use it if the wrong number is paired.</span>
      </div>
    {/if}
    {#if unpairMsg}<p class="note">{unpairMsg}</p>{/if}
  </section>

  <section class="nm-sec">
    <div class="nm-sec-hd"><span class="sr-label-tight">WhatsApp persona</span></div>
    <p class="how">
      jkai's own base prompt for WhatsApp contacts and groups. It is separate from jkai's main persona: editing it
      never changes jkai anywhere else, and your own WhatsApp chat with it keeps the main jkai.
      Each chat's personality, instructions, memories, never-share note and tools are added after this, on the
      <a href="/admin/connections/whatsapp/contacts">contacts and groups</a> page.
    </p>
    <form method="POST" action="?/saveBasePrompt" use:enhance={() => async ({ update }) => { await update({ reset: false }); }} class="bp">
      <p class="status">
        <strong>{isCustom ? 'Your edited persona' : 'Default persona'}</strong>
        {#if !bp.default && !isCustom}<span class="muted">· could not load the default from jkai just now</span>{/if}
      </p>
      {#key bp.custom}
        <textarea class="nm-text-input" name="basePrompt" rows="10" maxlength={bp.max}>{bp.custom || bp.default || ''}</textarea>
      {/key}
      <div class="actions">
        <button class="nm-save-btn" type="submit">Save</button>
        {#if isCustom}<button class="nm-link-btn danger" type="submit" formaction="?/resetBasePrompt">Reset to default</button>{/if}
        {#if form?.promptSaved}<span class="muted">Saved. New messages use it within a few seconds.</span>{/if}
      </div>
    </form>
    {#if bp.groundRules}
      <div class="fixed">
        <span class="sr-label-tight">Always added after it (not editable)</span>
        <pre>{bp.groundRules}</pre>
        <p class="how muted">These stay whatever you write above. What jkai can use and share is enforced in code, so no prompt can widen it.</p>
      </div>
    {/if}
  </section>
</PageWrap>

<style>
  .status { display: flex; align-items: center; gap: 0.5rem; margin: 0; font-family: var(--font-mono); font-size: var(--fs-label); }
  .dot { width: 0.6rem; height: 0.6rem; border-radius: 50%; background: var(--text-ghost); flex: none; }
  .dot.ok { background: var(--success); }
  .dot.warn { background: var(--warn); }
  .muted { color: var(--text-muted); font-weight: 400; }
  /* A QR code must stay dark-on-light to scan, so it sits on the chrome's
     cream in both themes. */
  .qr { background: var(--chrome-ink); padding: 1rem; width: max-content; max-width: 100%; border: 1px solid var(--line); margin-top: 1rem; }
  .qr :global(svg) { display: block; max-width: 100%; height: auto; }
  .actions { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin-top: 1.25rem; font-size: var(--fs-body-sm); }
  .how { font-size: var(--fs-body-sm); line-height: 1.6; margin: 1rem 0 0; color: var(--text-secondary); }
  .bp { display: flex; flex-direction: column; gap: 0.6rem; margin-top: 1rem; }
  .bp textarea { width: 100%; resize: vertical; font-family: var(--font-mono); font-size: var(--fs-body-sm); line-height: 1.5; }
  .fixed { margin-top: 1.25rem; border-top: 1px solid var(--line); padding-top: 0.75rem; }
  .fixed pre { white-space: pre-wrap; font-family: var(--font-mono); font-size: var(--fs-body-sm); color: var(--text-secondary); margin: 0.5rem 0 0; }
</style>
