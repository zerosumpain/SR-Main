<script lang="ts">
  // One made thing opened in full.
  import { onMount } from 'svelte';
  import DrillPanel from '$lib/components/jkai/daydream/hub/DrillPanel.svelte';
  import type { ArtefactContent } from '$lib/research/types';
  import Cited from '../run/Cited.svelte';
  import { send } from '../run/send';
  import AudioPlayer from './AudioPlayer.svelte';
  import { KIND_WORDS, readDraft, type Thing } from '$lib/research/words/studio';

  let { thing, onclose }: { thing: Thing; onclose: () => void } = $props();

  let content = $state.raw<ArtefactContent | null>(null);
  let problem = $state('');
  const address = $derived(`/api/research/artefacts/${thing.id}/content`);
  const sources = $derived(content?.type === 'markdown' ? readDraft(content.markdown).sources : []);
  const alt = $derived(thing.preview?.type === 'svg' ? thing.preview.alt : thing.title);

  async function load() {
    problem = '';
    const sent = await send(`/api/research/artefacts/${thing.id}`);
    if (!sent.ok) problem = sent.error;
    else {
      content = sent.data.artefact.content;
      // A page is asked for where it is served, so what is shown is what is sent.
      if (content?.type === 'html') {
        const res = await fetch(address).catch(() => null);
        if (res?.ok) content = { type: 'html', html: await res.text() };
        else problem = String((await res?.json().catch(() => null))?.error ?? 'The page could not be fetched.');
      }
    }
  }
  onMount(() => void load());

  function open(n: number) {
    const url = sources.find((s) => s.n === n)?.url;
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  }
</script>

<DrillPanel label={thing.title} kicker={KIND_WORDS[thing.kind] ?? 'Made'} {onclose} wide={content?.type === 'html' || content?.type === 'svg'}>
  <h2>{thing.title}</h2>
  {#if problem}
    <p class="err" role="alert">{problem}</p>
    <button type="button" class="btn" onclick={load}>Try again</button>
  {:else if !content}
    <p role="status">Opening it.</p>
  {:else if content.type === 'html'}
    <!-- No allowances: no scripts, no forms and no origin of its own. -->
    <iframe sandbox="" srcdoc={content.html} title={thing.title}></iframe>
  {:else if content.type === 'svg'}
    <div class="drawing"><img src={address} {alt} /></div>
    <p>{alt}</p>
  {:else if content.type === 'chapters'}
    <AudioPlayer chapters={content.chapters} />
  {:else}
    <Cited text={content.markdown} sources={sources.map((s) => ({ number: s.n, title: s.title }))} onSource={open} />
  {/if}
</DrillPanel>

<style>
  h2 { margin: 0 0 12px; font-weight: 700; font-size: var(--fs-body-lg); line-height: 1.3; overflow-wrap: anywhere; }
  p { font-size: var(--fs-body-sm); line-height: 1.5; white-space: pre-line; overflow-wrap: anywhere; }
  iframe { display: block; width: 100%; height: 70vh; border: 1px solid var(--line-strong); background: #fff; }
  .drawing { overflow: auto; }
  img { display: block; max-width: 100%; height: auto; margin: 0 auto; }
  .btn { min-height: 44px; }
  .err { color: var(--error); }
</style>
