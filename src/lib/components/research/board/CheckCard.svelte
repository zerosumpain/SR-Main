<script lang="ts">
  // One checked claim: the verdict in words and the passages it rests on.
  import type { CheckEvidence } from '$lib/research/types';
  import { fullDate, VERDICT_WORDS, whenWords } from '$lib/research/words/board';

  interface Check {
    id: string;
    claim: string;
    status: string;
    verdict: string | null;
    summary: string | null;
    evidence: unknown;
    error: string | null;
    sessionId: string | null;
    createdAt: string | Date;
  }
  let { check, open = false }: { check: Check; open?: boolean } = $props();

  const evidence = $derived((check.evidence ?? []) as CheckEvidence[]);
  const made = $derived(new Date(check.createdAt).toISOString());
  const pending = $derived(check.status !== 'done' && check.status !== 'failed');
</script>

<article class="check">
  <p class="verdict">
    {#if pending}Still checking{:else if check.status === 'failed'}Could not be checked{:else}{VERDICT_WORDS[check.verdict ?? ''] ?? 'Not settled'}{/if}
  </p>
  <p class="claim">{check.claim}</p>
  {#if check.error}<p class="err">{check.error}</p>{/if}
  {#if check.summary}<p>{check.summary}</p>{/if}
  <p class="meta">
    <span title={fullDate(made)}>{whenWords(made)}</span>
    {#if check.sessionId}<a href="/research/{check.sessionId}">Open the research</a>{/if}
  </p>
  {#if evidence.length}
    <details {open}>
      <summary>{evidence.length === 1 ? '1 passage' : `${evidence.length} passages`}</summary>
      <ul>
        {#each evidence as e, i (i)}
          <li>
            <p class="stance">{e.stance === 'supports' ? 'For' : 'Against'}</p>
            <blockquote>{e.quote}</blockquote>
            <a href={e.url} target="_blank" rel="noopener noreferrer">{e.title || e.url}</a>
            {#if e.publisher}<span class="pub">{e.publisher}</span>{/if}
          </li>
        {/each}
      </ul>
    </details>
  {/if}
</article>

<style>
  .check {
    min-width: 0;
    padding: 16px 18px;
    border-radius: var(--radius-card);
    background: var(--surface-card);
    font-size: var(--fs-body-sm);
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  p,
  blockquote {
    margin: 0 0 8px;
  }
  .verdict {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.1;
  }
  .claim {
    font-weight: 700;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 16px;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  .meta a,
  li a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--text-primary);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  summary {
    display: flex;
    align-items: center;
    min-height: 44px;
    width: fit-content;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    padding: 12px 0;
    border-top: 1px solid var(--line-hair);
  }
  .stance {
    margin: 0 0 4px;
    font-weight: 700;
  }
  blockquote {
    padding-left: 12px;
    border-left: 3px solid var(--line-strong);
  }
  .pub {
    margin-left: 8px;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
</style>
