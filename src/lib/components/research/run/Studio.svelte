<script lang="ts">
  // The studio for one run: its findings, the tray and the drafts written from it.
  import { onMount } from 'svelte';
  import Bench from '../studio/Bench.svelte';
  import type { Thing } from '$lib/research/words/studio';
  import { send } from './send';
  import type { ViewProps } from './view';

  let { run, owner, refresh }: ViewProps = $props();

  let drafts = $state.raw<Thing[]>([]);
  let problem = $state('');
  async function load() {
    const sent = await send(`/api/research/${run.id}/artefacts`);
    if (sent.ok) {
      drafts = (sent.data.artefacts as Thing[]).filter((t) => t.kind === 'draft');
      problem = '';
    } else problem = sent.error;
  }
  onMount(() => void load());
</script>

<h2 tabindex="-1">Studio</h2>
{#if problem}<p class="err" role="alert">{problem}</p>{/if}
{#key run.id}
  <Bench {owner} runId={run.id} {drafts} onchange={async () => { await load(); await refresh(); }} />
{/key}

<style>
  h2 { margin: 0 0 16px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-title-section); letter-spacing: var(--tracking-heading); line-height: var(--lh-title); }
  h2:focus { outline: none; }
  .err { color: var(--error); font-size: var(--fs-body-sm); }
</style>
