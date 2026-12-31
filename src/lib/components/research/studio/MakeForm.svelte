<script lang="ts">
  // Ask for a thing to be made. A short form for each kind; a Casebook pack
  // spends money, so its button waits for a cap typed by hand.
  import { send } from '../run/send';
  import { KIND_WORDS } from '$lib/research/words/studio';

  let {
    runId,
    runs,
    onmade,
  }: {
    /** Fixed on a run's own page. */
    runId?: string;
    runs?: Array<{ id: string; topic: string }>;
    onmade: () => void | Promise<void>;
  } = $props();

  const KINDS = [
    { id: 'report-docx', what: 'The answer, findings and sources as a Word file.' },
    { id: 'report-md', what: 'The same report as plain text.' },
    { id: 'microsite', what: 'One web page you can share by link.' },
    { id: 'audio', what: 'Chapters your browser reads aloud.' },
    { id: 'chart', what: 'The figures in the findings, side by side.' },
    { id: 'timeline', what: 'The dated findings in order.' },
    { id: 'network', what: 'The names found and how they connect.' },
    { id: 'drawing', what: 'Linework draws an explanation of it.' },
    { id: 'casebook', what: 'A checked pack for a decision. Costs money.' },
  ] as const;

  let chosen = $state('');
  let kind = $state<(typeof KINDS)[number]['id']>('report-docx');
  let template = $state('long-read');
  let need = $state('');
  let cap = $state<number | null>(null);
  let busy = $state(false);
  let problem = $state('');
  let said = $state('');

  const run = $derived(runId ?? (chosen || runs?.[0]?.id || ''));
  const capped = $derived(kind !== 'casebook' || (typeof cap === 'number' && cap > 0));

  async function make(e: SubmitEvent) {
    e.preventDefault();
    if (busy || !run || !capped) return;
    busy = true;
    problem = said = '';
    const options: Record<string, string | number> = {};
    if (kind === 'microsite') options.template = template;
    if (kind === 'casebook') options.capUsd = cap!;
    const sent = await send(`/api/research/${run}/artefacts`, 'POST', {
      kind,
      options,
      need: kind === 'drawing' || kind === 'casebook' ? need : undefined,
    });
    if (sent.ok) {
      said = `Asked for. ${KIND_WORDS[kind]} appears in the list and updates by itself.`;
      need = '';
      cap = null;
      await onmade();
    } else problem = sent.error;
    busy = false;
  }
</script>

<form onsubmit={make}>
  {#if !runId}
    <label class="field" for="make-run">From which research</label>
    <select id="make-run" class="text-input" value={run} onchange={(e) => (chosen = e.currentTarget.value)}>
      {#each runs ?? [] as r (r.id)}<option value={r.id}>{r.topic}</option>{/each}
    </select>
  {/if}

  <fieldset>
    <legend>What to make</legend>
    <div class="kinds">
      {#each KINDS as k (k.id)}
        <label class="kind" class:picked={kind === k.id}>
          <input type="radio" name="kind" value={k.id} bind:group={kind} />
          <span><strong>{KIND_WORDS[k.id]}</strong><span class="what">{k.what}</span></span>
        </label>
      {/each}
    </div>
  </fieldset>

  {#if kind === 'microsite'}
    <label class="field" for="make-shape">Shape of the page</label>
    <select id="make-shape" class="text-input" bind:value={template}>
      <option value="long-read">A long read</option>
      <option value="dossier">A dossier, grouped by how sure</option>
      <option value="timeline">A timeline</option>
    </select>
  {:else if kind === 'drawing'}
    <label class="field" for="make-need">What should the drawing explain?</label>
    <input id="make-need" class="text-input" bind:value={need} />
  {:else if kind === 'casebook'}
    <label class="field" for="make-need">The decision it is for</label>
    <input id="make-need" class="text-input" bind:value={need} />
    <label class="field" for="make-cap">Most it may spend, in US dollars</label>
    <input id="make-cap" class="text-input" type="number" min="1" step="1" inputmode="decimal" bind:value={cap} aria-describedby="cap-note" />
    <p id="cap-note" class="quiet">The lowest setting costs $7. The button works once you have typed a cap.</p>
  {/if}

  <div class="row">
    <button type="submit" class="cta" disabled={busy || !run || !capped}>{busy ? 'Asking' : 'Make it'}</button>
    <a href={runId ? `/research/${runId}?view=studio` : '/research/studio'}>Write a draft in Studio</a>
  </div>
  <p role="status">{said}</p>
  {#if problem}<p class="err" role="alert">{problem}</p>{/if}
</form>

<style>
  form { display: grid; gap: 10px; min-width: 0; }
  fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
  legend, .field { display: block; margin-bottom: 8px; padding: 0; font-weight: 700; font-size: var(--fs-body-sm); }
  .field { margin: 4px 0 -4px; }
  .kinds { display: grid; gap: var(--tile-gap); grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr)); }
  .kind { display: flex; gap: 10px; align-items: flex-start; min-height: 44px; padding: 10px 12px; border: 1px solid var(--line-strong); border-radius: var(--radius-card); font-size: var(--fs-body-sm); line-height: 1.45; cursor: pointer; }
  .kind.picked { outline: 2px solid var(--text-primary); outline-offset: -2px; }
  .kind:focus-within { outline: 2px solid var(--accent); }
  .kind input { margin: 3px 0 0; accent-color: var(--accent); }
  .what { display: block; color: var(--text-secondary); }
  select, input.text-input { box-sizing: border-box; width: 100%; min-height: 44px; font-size: max(16px, var(--fs-body-sm)); }
  p { margin: 0; font-size: var(--fs-body-sm); line-height: 1.5; }
  p:empty { display: none; }
  .quiet { color: var(--text-secondary); }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; }
  .cta { min-height: 44px; }
  a { display: inline-flex; align-items: center; min-height: 44px; color: var(--text-primary); font-size: var(--fs-body-sm); text-underline-offset: 3px; }
  .err { color: var(--error); }
</style>
