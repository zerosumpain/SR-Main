<script lang="ts">
  // One thing made: what it is, a look at it, where it has got to, and what can
  // be done with it. A refusal is said on the tile that asked.
  import { ago, fullDate } from '$lib/research/words/run';
  import { send } from '../run/send';
  import { KIND_WORDS, pending, stateWords, type Thing } from '$lib/research/words/studio';

  let {
    thing,
    owner,
    topic,
    onopen,
    onchange,
  }: {
    thing: Thing;
    owner: boolean;
    /** Said where tiles from many pieces of research sit together. */
    topic?: string;
    onopen: (thing: Thing) => void;
    onchange: () => void | Promise<void>;
  } = $props();

  let busy = $state('');
  let problem = $state('');
  let said = $state('');
  let confirming = $state<'remove' | 'share' | null>(null);
  let link = $state('');

  const api = $derived(`/api/research/artefacts/${thing.id}`);
  const ready = $derived(thing.status === 'ready');
  const preview = $derived(ready ? thing.preview : null);
  /** A pack lives in Casebook, a drawing in Linework, and each has nothing to open here. */
  const elsewhere = $derived(thing.href?.startsWith('/projects/') ? thing.href : null);
  const again = $derived(owner && thing.kind !== 'casebook' && (thing.status === 'failed' || (ready && !!thing.stale)));

  async function act(key: string, work: () => ReturnType<typeof send>, after: (data: Record<string, any>) => string = () => '') {
    busy = key;
    problem = said = '';
    const sent = await work();
    if (sent.ok) {
      said = after(sent.data);
      confirming = null;
      await onchange();
    } else problem = sent.error;
    busy = '';
  }

  const share = () =>
    act('share', () => send(`${api}/share`, 'POST'), (d) => {
      link = `${location.origin}${d.path}`;
      return 'Link made. Copy it now, because it is not shown again.';
    });
  const unshare = () =>
    act('share', () => send(`${api}/share`, 'DELETE'), () => {
      link = '';
      return 'The link no longer works.';
    });
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      said = 'Link copied.';
    } catch {
      said = 'It could not be copied. Select the address and copy it.';
    }
  }
</script>

<article id="made-{thing.id}">
  <p class="top">
    <span>{KIND_WORDS[thing.kind] ?? 'Made'}</span>
    <span class="state" class:bad={thing.status === 'failed'}>{stateWords(thing)}</span>
  </p>
  <h3>{thing.title}</h3>

  {#if preview?.type === 'svg'}
    <button type="button" class="look drawing" onclick={() => onopen(thing)}><img src="{api}/content" alt={preview.alt} loading="lazy" /></button>
  {:else if preview?.type === 'chapters'}
    <div class="lines">
      <p>About {preview.minutes} {preview.minutes === 1 ? 'minute' : 'minutes'}, read by your browser.</p>
      <ul>{#each preview.chapters.slice(0, 4) as c, i (i)}<li>{c}</li>{/each}</ul>
      {#if preview.chapters.length > 4}<p>and {preview.chapters.length - 4} more.</p>{/if}
    </div>
  {:else if preview && preview.text}
    <div class="lines"><p class="clamp">{preview.text}</p></div>
  {/if}

  {#if thing.status === 'failed' && thing.error}<p class="err">{thing.error}</p>
  {:else if thing.error}<p class="note">{thing.error}</p>
  {:else if pending(thing)}<p class="note">It is made in the background. This updates by itself.</p>{/if}
  {#if thing.stale}<p class="note"><strong>Out of date.</strong> {thing.stale}</p>{/if}

  <p class="meta">
    <span title={fullDate(thing.updatedAt)}>{ago(thing.updatedAt)}</span>
    {#if thing.costUsd}<span>${thing.costUsd.toFixed(2)} spent</span>{/if}
    {#if topic}<a href="/research/{thing.sessionId}?view=made">{topic}</a>{/if}
  </p>

  <div class="acts">
    {#if thing.kind === 'draft' && ready}
      <a class="btn" href="/research/studio?draft={thing.id}" data-sveltekit-reload>Open in Studio</a>
    {:else if preview}
      <button type="button" class="btn" onclick={() => onopen(thing)}>{preview.type === 'chapters' ? 'Listen' : 'Open'}<span class="sr-only">: {thing.title}</span></button>
    {/if}
    {#if elsewhere}<a class="btn" href={elsewhere} data-sveltekit-reload>Open in {elsewhere.startsWith('/projects/linework') ? 'Linework' : 'Casebook'}<span class="sr-only">: {thing.title}</span></a>{/if}
    {#if preview && preview.type !== 'chapters'}<a class="btn" href="{api}/content?download" download>Download<span class="sr-only">: {thing.title}</span></a>{/if}
    {#if preview && owner}
      <button type="button" class="btn" disabled={!!busy} onclick={() => act('drive', () => send(api, 'POST', { action: 'drive' }), (d) => `Saved to Drive in ${d.folder} as ${d.name}.`)}>{busy === 'drive' ? 'Saving' : 'Save to Drive'}<span class="sr-only">: {thing.title}</span></button>
    {/if}
    {#if owner && ready && thing.kind === 'microsite'}
      {#if thing.shared}<button type="button" class="btn" disabled={!!busy} onclick={unshare}>Turn the link off</button>{/if}
      <button type="button" class="btn" aria-expanded={confirming === 'share'} onclick={() => (confirming = 'share')}>{thing.shared ? 'Make a new link' : 'Share by link'}</button>
    {/if}
    {#if again}<button type="button" class="btn" disabled={!!busy} onclick={() => act('again', () => send(api, 'POST'))}>Make it again<span class="sr-only">: {thing.title}</span></button>{/if}
    {#if owner}<button type="button" class="btn" aria-expanded={confirming === 'remove'} onclick={() => (confirming = 'remove')}>Remove<span class="sr-only">: {thing.title}</span></button>{/if}
  </div>

  {#if confirming === 'share'}
    <div class="ask">
      <p>{thing.shared ? 'A new link replaces the old one, which stops working.' : 'Anyone with the link can read this page.'}</p>
      <button type="button" class="btn" disabled={!!busy} onclick={share}>Make the link</button>
      <button type="button" class="btn" onclick={() => (confirming = null)}>Cancel</button>
    </div>
  {:else if confirming === 'remove'}
    <div class="ask">
      <p>Remove it for good?</p>
      <button type="button" class="btn" disabled={!!busy} onclick={() => act('remove', () => send(api, 'DELETE'))}>Yes, remove it</button>
      <button type="button" class="btn" onclick={() => (confirming = null)}>Keep it</button>
    </div>
  {/if}
  {#if link}
    <p class="address">{link}</p>
    <button type="button" class="btn" onclick={copy}>Copy the link</button>
  {:else if thing.shared}
    <p class="note">It is shared by link. The address was shown when the link was made.</p>
  {/if}
  <p role="status">{said}</p>
  {#if problem}<p class="err" role="alert">{problem}</p>{/if}
</article>

<style>
  article { display: flex; flex-direction: column; box-sizing: border-box; height: 100%; min-width: 0; padding: 16px; border: 1px solid var(--line-strong); border-radius: var(--radius-card); overflow-wrap: anywhere; }
  p { margin: 8px 0 0; font-size: var(--fs-body-sm); line-height: 1.5; }
  p:empty { display: none; }
  .top { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; margin: 0; font-size: var(--fs-label); color: var(--text-secondary); }
  .state { font-weight: 700; color: var(--text-primary); }
  .state.bad { color: var(--error); }
  h3 { margin: 8px 0 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); line-height: 1.18; letter-spacing: -0.03em; }
  .look { display: block; width: 100%; margin-top: 10px; padding: 0; border: 1px solid var(--line-strong); background: none; cursor: zoom-in; }
  .drawing { height: 170px; overflow: hidden; }
  .drawing img { display: block; width: 100%; height: 100%; object-fit: contain; }
  .lines { margin-top: 10px; padding: 10px 12px; background: var(--surface-card); font-size: var(--fs-body-sm); line-height: 1.5; }
  .lines > :first-child { margin-top: 0; }
  .lines ul { margin: 6px 0 0; padding-left: 18px; }
  .clamp { display: -webkit-box; -webkit-line-clamp: 5; line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden; }
  .note { color: var(--text-secondary); }
  .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 0 14px; color: var(--text-secondary); font-size: var(--fs-label); }
  .meta a { display: inline-flex; align-items: center; min-height: 44px; color: var(--text-primary); text-underline-offset: 3px; }
  .acts, .ask { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: auto; padding-top: 10px; }
  .ask { margin-top: 0; }
  .ask p { flex: 1 1 100%; margin: 0; }
  .btn { min-height: 44px; display: inline-flex; align-items: center; }
  .address { padding: 8px 10px; border: 1px solid var(--line-strong); font-family: var(--font-mono); font-size: var(--fs-label); user-select: all; }
  .look:focus-visible, a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .err { color: var(--error); }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
