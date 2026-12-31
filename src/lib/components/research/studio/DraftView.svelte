<script lang="ts">
  // One draft, followed until it is written: each paragraph with its sources
  // beside it, and whatever nothing backs marked where it stands.
  import { onDestroy, onMount, tick } from 'svelte';
  import { send } from '../run/send';
  import { markUnsupported, pending, readDraft, stateWords, type Thing } from '$lib/research/words/studio';

  type Draft = Thing & { content: { type: 'markdown'; markdown: string; unsupported?: string[] } | null };

  let { id, owner, onrevised, onchange }: { id: string; owner: boolean; onrevised: (id: string) => void; onchange?: () => void } = $props();

  let draft = $state.raw<Draft | null>(null);
  let problem = $state<{ key: string; text: string } | null>(null);
  let said = $state('');
  let busy = $state('');
  let note = $state('');
  let heading = $state<HTMLElement | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gone = false;
  let was = '';

  const api = $derived(`/api/research/artefacts/${id}`);
  const parts = $derived(draft?.content ? readDraft(draft.content.markdown) : null);
  const bare = $derived(draft?.content?.unsupported ?? []);
  const sourceOf = $derived(new Map(parts?.sources.map((s) => [s.n, s]) ?? []));

  async function load() {
    clearTimeout(timer);
    const sent = await send(api);
    if (gone) return;
    if (!sent.ok) {
      problem = { key: 'load', text: sent.error };
      return;
    }
    draft = sent.data.artefact as Draft;
    problem = null;
    if (pending(draft)) timer = setTimeout(() => void load(), 3000);
    if (was && was !== draft.status) onchange?.();
    was = draft.status;
  }
  onMount(() => {
    void load().then(async () => {
      await tick();
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: 'start' });
    });
  });
  onDestroy(() => {
    gone = true;
    clearTimeout(timer);
  });

  async function act(key: string, body: unknown, url: string, after: (d: Record<string, any>) => void | Promise<void>) {
    busy = key;
    problem = null;
    said = '';
    const sent = await send(url, 'POST', body);
    if (sent.ok) await after(sent.data);
    else problem = { key, text: sent.error };
    busy = '';
  }
  const post = () => `/api/research/studio/drafts/${id}`;
  const check = () =>
    act('check', { action: 'check' }, post(), async (d) => {
      await load();
      said = !d.checked ? 'There were no sentences to check.' : d.unsupported.length ? `Checked ${d.checked} sentences. ${d.unsupported.length} not backed by a finding, marked below.` : `Checked ${d.checked} sentences. The findings bear them all out.`;
    });
  const revise = (e: SubmitEvent) => {
    e.preventDefault();
    void act('revise', { action: 'revise', note }, post(), (d) => onrevised(d.artefact.id));
  };
  const save = () => act('drive', { action: 'drive' }, api, (d) => void (said = `Saved to Drive in ${d.folder} as ${d.name}.`));
  async function copy() {
    try {
      await navigator.clipboard.writeText(draft!.content!.markdown);
      said = 'Draft copied.';
    } catch {
      said = 'It could not be copied. Select the text and copy it.';
    }
  }
</script>

{#snippet refused(key: string)}
  {#if problem?.key === key}<p class="err" role="alert">{problem.text}</p>{/if}
{/snippet}

{#snippet sourceLine(n: number)}
  {@const s = sourceOf.get(n)}
  <li>
    <span class="no">{n}</span>
    {#if s?.url}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a>{:else}<span>{s?.title ?? 'A source not listed'}</span>{/if}
    {#if s?.date}<span class="quiet">{s.date}</span>{/if}
  </li>
{/snippet}

<section id="draft" aria-labelledby="draft-h">
  <h3 id="draft-h" tabindex="-1" bind:this={heading}>{draft?.title ?? 'Draft'}</h3>
  {@render refused('load')}
  <div aria-live="polite">
    {#if !draft}
      {#if !problem}<p>Opening it.</p>{/if}
    {:else if pending(draft)}
      <p>{stateWords(draft)}. It usually takes under a minute and appears here by itself.</p>
    {:else if draft.status === 'failed'}
      <p class="err">{draft.error}</p>
    {/if}
  </div>

  {#if draft && parts}
    {#if draft.stale}<p class="quiet"><strong>Out of date.</strong> {draft.stale}</p>{/if}
    <div class="row">
      <button type="button" class="btn" onclick={copy}>Copy</button>
      <a class="btn" href="{api}/content?download" download>Download</a>
      {#if owner}
        <button type="button" class="btn" disabled={!!busy} onclick={save}>{busy === 'drive' ? 'Saving' : 'Save to Drive'}</button>
        <button type="button" class="btn" disabled={!!busy} onclick={check}>{busy === 'check' ? 'Checking' : 'Check it'}</button>
      {/if}
    </div>
    <p role="status">{said}</p>
    {@render refused('drive')}
    {@render refused('check')}
    {#if bare.length}
      <p class="warn">{bare.length} {bare.length === 1 ? 'sentence is' : 'sentences are'} not backed by a finding. Each is underlined and marked "no source".</p>
    {/if}

    <div class="paper">
      {#each parts.paragraphs as p, i (i)}
        <div class="para">
          <div class="words">
            {#if p.heading}<h4>{p.heading}</h4>{/if}
            {#if p.text}
              <p>{#each markUnsupported(p.text, bare) as s, j (j)}{#if s.bare}<span class="bare">{s.text}<span class="flag"> no source</span></span>{:else}{s.text}{/if}{/each}</p>
            {/if}
          </div>
          {#if p.cites.length || p.against.length}
            <div class="beside">
              {#if p.cites.length}<ul aria-label="Sources for this paragraph">{#each p.cites as n (n)}{@render sourceLine(n)}{/each}</ul>{/if}
              {#if p.against.length}
                <p class="says">Against</p>
                <ul aria-label="Sources against this paragraph">{#each p.against as n (n)}{@render sourceLine(n)}{/each}</ul>
              {/if}
            </div>
          {/if}
        </div>
      {/each}
    </div>
    {#if parts.note}<p class="quiet">{parts.note}</p>{/if}

    {#if owner}
      <form onsubmit={revise}>
        <label for="change">Change something</label>
        <textarea id="change" class="text-input" rows="2" maxlength="1000" bind:value={note} placeholder="Shorter, and lead with the cost"></textarea>
        <button type="submit" class="btn" disabled={!note.trim() || !!busy}>{busy === 'revise' ? 'Asking' : 'Write it again'}</button>
        <p class="quiet">This writes a new draft. This one is kept.</p>
        {@render refused('revise')}
      </form>
    {/if}
  {/if}
</section>

<style>
  section { margin-top: 32px; padding-top: 20px; border-top: 2px solid var(--line-strong); }
  h3 { margin: 0 0 12px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-xs); letter-spacing: var(--tracking-display); line-height: 1.15; overflow-wrap: anywhere; scroll-margin-top: calc(var(--site-nav-height, 48px) + 16px); }
  h3:focus { outline: none; }
  h4 { margin: 0 0 6px; font-size: var(--fs-body-lg); font-weight: 700; line-height: 1.3; }
  p { margin: 0 0 10px; font-size: var(--fs-body-sm); line-height: 1.55; overflow-wrap: anywhere; }
  p:empty { display: none; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
  .btn { min-height: 44px; display: inline-flex; align-items: center; }
  .paper { container-type: inline-size; margin-bottom: 12px; }
  .para { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px 24px; padding: 12px 0; border-top: 1px solid var(--line-hair); }
  .words p { font-size: var(--fs-body); line-height: 1.62; margin: 0; }
  ul { margin: 0; padding: 0; list-style: none; font-size: var(--fs-label); line-height: 1.45; }
  li { display: flex; flex-wrap: wrap; align-items: center; gap: 0 8px; min-width: 0; overflow-wrap: anywhere; }
  li a { display: inline-flex; flex: 1; align-items: center; min-height: 44px; min-width: 0; color: var(--text-primary); text-decoration: underline; text-underline-offset: 3px; }
  .beside { min-width: 0; }
  .says { margin: 4px 0 0; font-size: var(--fs-label); font-weight: 700; color: var(--accent-text); }
  .no { font-family: var(--font-mono); color: var(--text-secondary); }
  @container (min-width: 640px) {
    .para { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); }
  }
  .bare { text-decoration: underline wavy var(--accent); text-underline-offset: 4px; }
  .flag { margin-left: 4px; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--accent-text); white-space: nowrap; }
  form { display: grid; justify-items: start; gap: 8px; margin-top: 20px; }
  label { font-weight: 700; font-size: var(--fs-body-sm); }
  textarea { box-sizing: border-box; width: 100%; font-size: max(16px, var(--fs-body-sm)); }
  .quiet { color: var(--text-secondary); }
  .warn { color: var(--accent-text); font-weight: 700; }
  .err { color: var(--error); }
</style>
