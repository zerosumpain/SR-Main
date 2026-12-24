<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  import BuildDetailV2 from '$lib/builds/BuildDetailV2.svelte';
  import BuildSession from '$lib/builds/BuildSession.svelte';

  let { data } = $props();
</script>

<Layout>
{#if data.asked}
  <section class="asked" aria-label="What was asked for">
    <p>The site built this change for itself. New ones go through <a href="/releases/work">On the way</a>.{#if data.asked.prUrl}{' '}This one became <a href={data.asked.prUrl} target="_blank" rel="noopener">a pull request</a>.{/if}</p>
    <details>
      <summary>What was asked for, and what it met</summary>
      <p class="ask">{data.asked.outcome}</p>
      {#if data.asked.criteria.length}
        <ul>{#each data.asked.criteria as c, i (i)}<li><b>{c.met ? 'Met' : 'Not met'}</b> {c.text}</li>{/each}</ul>
      {/if}
    </details>
  </section>
{/if}

{#if data.v3}
  <BuildSession {data} />
{:else}
  <BuildDetailV2 {data} />
{/if}
</Layout>

<style>
  .asked { padding: 11px clamp(14px, 2vw, 22px); border-bottom: 1px solid var(--line); background: var(--surface-sunken); font-size: var(--fs-nav); color: var(--text-secondary); }
  p { margin: 0; }
  a { color: var(--accent-ink); }
  summary { width: fit-content; margin-top: 6px; cursor: pointer; }
  .ask { margin-top: 10px; white-space: pre-wrap; overflow-wrap: anywhere; }
  ul { margin: 10px 0 0; padding-left: 1.2em; }
  b { color: var(--text-primary); }
</style>
