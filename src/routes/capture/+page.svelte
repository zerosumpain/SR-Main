<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  import { onMount } from 'svelte';
  import { queueNote, syncPendingNotes, getPendingNotes } from '$lib/capture/offline-queue';
  import SiteFooter from '$lib/components/SiteFooter.svelte';
  // The design system's scope, not PageFrame: /capture is a separate PWA carved
  // out of the shared site bar (CHROME_EXCLUSIONS in $lib/nav/site-nav), so it
  // takes the vocabulary and the theme without the chrome. A WORKBENCH
  // (decision 1): one tool, one committing action.
  import SrScope from '$lib/components/sr/SrScope.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';

  let title = $state('');
  let content = $state('');
  let format = $state('text');
  let file: File | null = $state(null);
  let submitting = $state(false);
  let error = $state('');
  let success = $state('');
  let mode = $state<'text' | 'camera' | 'audio'>('text');

  let recording = $state(false);
  let mediaRecorder: MediaRecorder | null = $state(null);
  let audioChunks: Blob[] = [];
  let recordingDuration = $state(0);
  let recordingInterval: ReturnType<typeof setInterval>;

  let online = $state(true);
  let pendingCount = $state(0);
  let syncing = $state(false);

  onMount(() => {
    online = navigator.onLine;
    window.addEventListener('online', async () => {
      online = true;
      syncing = true;
      const synced = await syncPendingNotes();
      if (synced > 0) {
        success = `Synced ${synced} offline note${synced > 1 ? 's' : ''}!`;
        setTimeout(() => { success = ''; }, 3000);
      }
      pendingCount = (await getPendingNotes()).length;
      syncing = false;
    });
    window.addEventListener('offline', () => { online = false; });
    getPendingNotes().then((notes) => { pendingCount = notes.length; });
  });

  const formats = [
    { value: 'text', label: 'Notes' },
    { value: 'meeting_transcript', label: 'Meeting' },
    { value: 'email', label: 'Email' },
    { value: 'summary', label: 'Summary' },
  ];

  async function submit() {
    if (!content && !file) {
      error = 'Add some text or a file.';
      return;
    }

    submitting = true;
    error = '';
    success = '';

    try {
      if (!online) {
        let fileData: { name: string; type: string; data: ArrayBuffer } | undefined;
        if (file) {
          fileData = { name: file.name, type: file.type, data: await file.arrayBuffer() };
        }
        await queueNote({ title, content, format, file: fileData });
        title = '';
        content = '';
        file = null;
        format = 'text';
        mode = 'text';
        pendingCount++;
        success = 'Saved offline. Will sync when connected.';
        setTimeout(() => { success = ''; }, 3000);
        return;
      }

      const form = new FormData();
      if (title) form.append('title', title);
      if (content) form.append('content', content);
      form.append('source', 'pwa');
      form.append('format', format);
      if (file) form.append('file', file);

      const res = await fetch('/api/jkai/intel/ingest', {
        method: 'POST',
        body: form,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message ?? `Failed (${res.status})`);
      }

      title = '';
      content = '';
      file = null;
      format = 'text';
      mode = 'text';
      success = 'Note captured! Processing in background.';
      setTimeout(() => { success = ''; }, 3000);
    } catch (e: any) {
      error = e.message;
    } finally {
      submitting = false;
    }
  }

  function capturePhoto() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.capture = 'environment';
    input.onchange = () => {
      const f = input.files?.[0];
      if (f) {
        file = f;
        format = 'handwriting_scan';
        mode = 'text';
      }
    };
    input.click();
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunks = [];
      const recorder = new MediaRecorder(stream);

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunks.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(audioChunks, { type: 'audio/webm' });
        file = new File([blob], `voice-memo-${Date.now()}.webm`, { type: 'audio/webm' });
        format = 'audio_transcript';
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(recordingInterval);
        recordingDuration = 0;
        mode = 'text';
      };

      recorder.start();
      mediaRecorder = recorder;
      recording = true;
      recordingDuration = 0;
      recordingInterval = setInterval(() => { recordingDuration++; }, 1000);
    } catch (e: any) {
      error = `Microphone error: ${e.message}`;
    }
  }

  function stopRecording() {
    if (mediaRecorder && recording) {
      mediaRecorder.stop();
      recording = false;
      mediaRecorder = null;
    }
  }

  function clearFile() {
    file = null;
    if (format === 'handwriting_scan' || format === 'audio_transcript') {
      format = 'text';
    }
  }

  function formatDuration(secs: number): string {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }
</script>

<svelte:head>
  <title>Capture — Strange Ramblings</title>
</svelte:head>

<SrScope type="workbench" class="capture-page">
  <Layout fallback="stream">
  {#snippet head()}
  <TitleBand kicker="strange ramblings · quick capture" title={['Drop a note.']}>
    {#snippet aside()}
      <a href="/jkai/intel" class="btn sm">Dashboard →</a>
      <a href="/" class="btn sm">Home</a>
    {/snippet}
  </TitleBand>
  {/snippet}

  <section class="band capture-band">
    <div class="inner narrow capture-main">
      <div class="seg mode-row" role="group" aria-label="Capture mode">
        <button type="button" aria-pressed={mode === 'text'} onclick={() => { mode = 'text'; }}>Text</button>
        <button type="button" aria-pressed={false} onclick={capturePhoto}>Camera</button>
        <button type="button" aria-pressed={mode === 'audio'} onclick={() => { mode = 'audio'; }}>Audio</button>
      </div>

      {#if !online}
        <div class="banner banner-warn">Offline — notes will be queued and synced when connected</div>
      {/if}
      {#if pendingCount > 0}
        <div class="banner banner-info">
          {pendingCount} note{pendingCount > 1 ? 's' : ''} pending sync
          {#if syncing}<span class="muted">· syncing…</span>{/if}
        </div>
      {/if}

      {#if mode === 'audio'}
        <div class="audio-pad">
          {#if recording}
            <div class="audio-dur">{formatDuration(recordingDuration)}</div>
            <div class="audio-dot" aria-hidden="true"></div>
            <button type="button" class="btn danger" onclick={stopRecording}>Stop recording</button>
          {:else}
            <p class="audio-hint">Tap to start recording a voice memo</p>
            <button type="button" class="audio-record" onclick={startRecording} aria-label="Start recording">
              <span class="audio-record-dot"></span>
            </button>
          {/if}
        </div>
      {/if}

      {#if file}
        <div class="file-row">
          <div class="file-meta">
            <span class="tag t-action">{file.type.startsWith('image/') ? 'IMG' : file.type.startsWith('audio/') ? 'AUD' : 'FILE'}</span>
            <span class="file-name">{file.name}</span>
            <span class="file-size">{(file.size / 1024).toFixed(0)} KB</span>
          </div>
          <button type="button" class="btn sm danger" onclick={clearFile}>Remove</button>
        </div>
      {/if}

      <div class="fld">
        <label for="capture-title" class="field-label">Title (optional)</label>
        <input
          id="capture-title"
          type="text"
          class="text-input"
          bind:value={title}
          placeholder="Give it a name…"
        />
      </div>

      <div class="fld fld-grow">
        <label for="capture-content" class="field-label">Content</label>
        <textarea
          id="capture-content"
          class="text-input area capture-textarea"
          bind:value={content}
          placeholder={file ? 'Add context for the attachment (optional)…' : 'Type or paste your note…'}
          rows="8"
        ></textarea>
      </div>

      <div class="fld">
        <span class="field-label">Format</span>
        <div class="format-chips">
          {#each formats as f}
            <button
              type="button"
              class="chip"
              aria-pressed={format === f.value}
              onclick={() => { format = f.value; }}
            >{f.label}</button>
          {/each}
        </div>
      </div>

      {#if error}
        <div class="banner banner-error">{error}</div>
      {/if}
      {#if success}
        <div class="banner banner-success">{success}</div>
      {/if}

      <!-- The view's one committing action (decision 5). -->
      <button
        type="button"
        class="cta capture-submit"
        onclick={submit}
        disabled={submitting || (!content && !file)}
      >
        {submitting ? 'Submitting…' : 'Capture →'}
      </button>
    </div>
  </section>
  </Layout>

  <SiteFooter variant="compact" />
</SrScope>

<style>
  /* Controls, type and bands are the design-system vocabulary under SrScope's
     `.sr-page`; what is here is the capture form's own layout. */
  :global(.capture-page) {
    display: flex;
    flex-direction: column;
  }
  .capture-band { flex: 1; border-top: 0; padding-top: 24px; }

  .capture-band .capture-main {
    max-width: var(--page-max);
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .mode-row { display: flex; }
  .mode-row button { flex: 1; padding-block: 10px; }

  .banner {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    padding: 10px 12px;
    border: 1px solid var(--line-strong);
    background: var(--surface-sunken);
    color: var(--text-primary);
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .banner-success { border-color: var(--success-border); background: var(--success-bg); color: var(--success); }
  .banner-error { border-color: var(--error-border); background: var(--error-bg); color: var(--error); }
  .banner-warn { border-color: var(--warn-border); background: var(--warn-bg); color: var(--warn); }
  .banner-info { border-color: var(--info-border); background: var(--info-bg); color: var(--info); }
  .banner .muted { color: var(--text-ghost); margin-left: 4px; }

  .audio-pad {
    border: 1px solid var(--line-strong);
    background: var(--surface-sunken);
    padding: 24px 16px;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
  }
  .audio-dur {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-figure);
    font-variant-numeric: tabular-nums;
    color: var(--error);
  }
  .audio-dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--error);
    animation: capture-pulse 1.2s ease-in-out infinite;
  }
  .audio-hint { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); margin: 0; }
  .audio-record {
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background: var(--error);
    border: 2px solid var(--text-primary);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .audio-record:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  .audio-record-dot { width: 22px; height: 22px; border-radius: 50%; background: var(--bg); }

  @keyframes capture-pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.55; transform: scale(0.8); }
  }
  @media (prefers-reduced-motion: reduce) {
    .audio-dot { animation: none; }
  }

  .file-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    border: 1px solid var(--line-strong);
    background: var(--surface-sunken);
    padding: 9px 12px;
  }
  .file-meta { display: flex; align-items: baseline; gap: 9px; font-family: var(--font-mono); font-size: var(--fs-label-xs); min-width: 0; }
  .file-name { color: var(--text-primary); text-overflow: ellipsis; overflow: hidden; white-space: nowrap; min-width: 0; flex: 1; }
  .file-size { color: var(--text-ghost); }

  .fld { display: flex; flex-direction: column; }
  .fld .field-label { margin-bottom: 6px; }
  .fld-grow { flex: 1; }
  .fld .text-input { width: 100%; flex: none; }
  .capture-textarea { min-height: 180px; }
  .format-chips { display: flex; flex-wrap: wrap; gap: 6px; }

  .capture-submit { justify-content: center; padding: 14px; margin-top: 8px; }
</style>
