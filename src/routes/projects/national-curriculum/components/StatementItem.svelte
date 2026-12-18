<script lang="ts">
  // One content statement in a list: the connector that joins it to its
  // group's stem ("Pupils should be taught … to"), the statement, where it is
  // taught, and its sub-statements. The full record is its own page.
  import { ROUTE } from '$lib/curriculum/query';
  import type { StatementRow } from '$lib/curriculum/types';

  let { st, showYears = true }: { st: StatementRow; showYears?: boolean } = $props();

  const short = (id: string) => (id.startsWith('ks') ? `KS${id.slice(2)}` : `Y${id.slice(1)}`);
  const TYPE_LABEL = { phoneme: 'Phoneme', word_list: 'Word list' } as const;
</script>

<li class="st">
  <p class="st-text">
    {#if st.connector}<span class="st-conn">{st.connector}</span>{/if}
    <a class="st-link" href="{ROUTE}/statement/{st.id}">{st.text}</a>
  </p>
  <div class="st-meta">
    {#each st.ks as k (k)}<span class="pill">{short(k)}</span>{/each}
    {#if showYears}{#each st.years ?? [] as y (y)}<span class="pill t-quiet">{short(y)}</span>{/each}{/if}
    {#if !st.statutory}<span class="tag t-watch">Non-statutory</span>{/if}
    {#if st.tier === 'higher'}<span class="tag accent">Higher-attaining</span>{/if}
    {#if st.type}<span class="tag">{TYPE_LABEL[st.type]}</span>{/if}
    {#if st.examples}<span class="dim st-count">{st.examples} example{st.examples === 1 ? '' : 's'}</span>{/if}
    {#if st.guidance}<span class="dim st-count">{st.guidance} guidance</span>{/if}
  </div>
  {#if st.subs.length}
    <ul class="st-subs">
      {#each st.subs.slice(0, 8) as sub, i (i)}<li>{sub}</li>{/each}
      {#if st.subs.length > 8}<li class="dim"><a class="link" href="{ROUTE}/statement/{st.id}">and {st.subs.length - 8} more</a></li>{/if}
    </ul>
  {/if}
</li>

<style>
  .st {
    padding: 12px 0;
    border-top: 1px solid var(--line-hair);
  }
  .st-text {
    margin: 0;
    line-height: 1.45;
  }
  .st-conn {
    font-family: var(--font-mono);
    font-size: var(--fs-label);
    color: var(--text-muted);
    margin-right: 6px;
  }
  .st-link {
    color: var(--text-primary);
    text-decoration: none;
  }
  .st-link:hover,
  .st-link:focus-visible {
    text-decoration: underline;
    text-decoration-color: var(--accent);
    text-underline-offset: 3px;
  }
  .st-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 8px;
  }
  .st-count {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
  }
  .st-subs {
    margin: 8px 0 0;
    padding-left: 1.2em;
    color: var(--text-secondary);
    font-size: var(--fs-body-sm);
    display: grid;
    gap: 2px;
  }
</style>
