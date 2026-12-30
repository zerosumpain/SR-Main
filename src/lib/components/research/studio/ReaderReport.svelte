<script lang="ts">
  // A report of this research written for a reader you describe. It is streamed
  // and not stored, so it can be copied or downloaded from here.
  import { onDestroy } from 'svelte';
  import Cited from '../run/Cited.svelte';

  let { runId, topic }: { runId: string; topic: string } = $props();

  let brief = $state('');
  let text = $state('');
  let sources = $state.raw<Array<{ n: number; title: string | null; url: string | null }>>([]);
  let busy = $state(false);
  let problem = $state('');
  let said = $state('');
  let stopper: AbortController | null = null;
  onDestroy(() => stopper?.abort());

  async function write(e: SubmitEvent) {
    e.preventDefault();
    if (busy || !brief.trim()) return;
    busy = true;
    text = problem = said = '';
    sources = [];
    stopper = new AbortController();
    try {
      const res = await fetch(`/api/deepdive/${runId}/report/custom`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ brief }),
        signal: stopper.signal,
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        problem = String(body.error ?? body.message ?? `That did not work (${res.status}).`);
        return;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = '';
      let finished = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const frames = (rest + value).split('\n\n');
        rest = frames.pop() ?? '';
        for (const frame of frames) {
          if (!frame.startsWith('data:')) continue;
          const m = JSON.parse(frame.slice(5));
          if (m.type === 'sources') sources = m.sources;
          else if (m.type === 'token') text += m.token;
          else if (m.type === 'error') problem = m.message;
          else if (m.type === 'done') finished = true;
        }
      }
      if (!finished && !problem) problem = 'It stopped before the end. Try again.';
    } catch {
      problem = 'The site did not answer. Check the network and try again.';
    } finally {
      busy = false;
    }
  }

  const whole = () =>
    [text, sources.length ? `\n## Sources\n\n${sources.map((s) => `${s.n}. ${s.title ?? s.url}${s.url ? ` <${s.url}>` : ''}`).join('\n')}` : ''].join('\n');

  async function copy() {
    try {
      await navigator.clipboard.writeText(whole());
      said = 'Copied.';
    } catch {
      said = 'It could not be copied. Select the text and copy it.';
    }
  }
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([whole()], { type: 'text/markdown' }));
    a.download = `${topic.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  function open(n: number) {
    const url = sources.find((s) => s.n === n)?.url;
    if (url && /^https?:/i.test(url)) window.open(url, '_blank', 'noopener,noreferrer');
  }
</script>

<form onsubmit={write}>
  <label for="reader">A report for a particular reader</label>
  <textarea id="reader" class="text-input" rows="2" bind:value={brief} maxlength="2000" placeholder="Who will read it and what they need from it"></textarea>
  <button type="submit" class="btn" disabled={busy || !brief.trim()}>{busy ? 'Writing' : 'Write the report'}</button>
</form>
{#if problem}<p class="err" role="alert">{problem}</p>{/if}
<p role="status">{busy ? 'Writing it now.' : said}</p>
{#if text}
  <div class="out">
    <Cited {text} sources={sources.map((s) => ({ number: s.n, title: s.title ?? s.url ?? 'Source' }))} onSource={open} />
    {#if !busy}
      <div class="row">
        <button type="button" class="btn" onclick={copy}>Copy</button>
        <button type="button" class="btn" onclick={download}>Download</button>
      </div>
    {/if}
  </div>
{/if}

<style>
  form { display: grid; justify-items: start; gap: 8px; }
  label { font-weight: 700; font-size: var(--fs-body-sm); }
  textarea { box-sizing: border-box; width: 100%; font-size: max(16px, var(--fs-body-sm)); }
  p { margin: 8px 0 0; font-size: var(--fs-body-sm); line-height: 1.5; }
  p:empty { display: none; }
  .out { margin-top: 12px; padding: 16px; border: 1px solid var(--line-strong); border-radius: var(--radius-card); }
  .row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  .btn { min-height: 44px; }
  .err { color: var(--error); }
</style>
