<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';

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
    />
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
      <p class="how">Paired — nothing to scan.</p>
    {:else}
      <p class="how muted">Waiting for a pairing code…</p>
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
  .how { font-size: var(--fs-body-sm); line-height: 1.6; margin: 1rem 0 0; color: var(--text-secondary); }
</style>
