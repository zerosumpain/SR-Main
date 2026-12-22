<script lang="ts">
  // What the notes led to, a line each: the same line on the front page (the
  // latest three) and on What came of it (all of them).
  import { stamp } from '$lib/daydream/format';
  import { OUTCOME_STATE, type Outcome } from '$lib/daydream/outcomes';

  let { list, notes = true }: { list: Outcome[]; notes?: boolean } = $props();

  const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' });
  /** "Accepted for build" under "Build brief" is worth two lines; the same words twice are not. */
  const said = (o: Outcome) => (o.what && o.what !== o.kind ? o.what : (o.note?.title ?? o.kind));
</script>

<ol>
  {#each list as o (o.key)}
    <li>
      <span class="when" title={stamp(o.at)}>{DAY.format(new Date(o.at))}</span>
      <span class="kind">{o.kind}</span>
      <div class="what">
        <p class="t">{#if o.href}<a href={o.href}>{said(o)}</a>{:else}{said(o)}{/if}</p>
        {#if o.result}<p class="r">{o.result}</p>{/if}
        {#if notes && o.note && said(o) !== o.note.title}<p class="n">From <a href="/jkai/daydreams?note={encodeURIComponent(o.note.id)}">{o.note.title}</a></p>{/if}
      </div>
      <span class="state s-{o.state}">{OUTCOME_STATE[o.state]}</span>
    </li>
  {/each}
</ol>

<style>
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: grid;
    grid-template-columns: 64px 150px minmax(0, 1fr) auto;
    align-items: baseline;
    gap: 2px 20px;
    padding: 11px 0;
    border-top: 1px solid var(--line);
    font-size: var(--fs-body-sm);
  }
  li:last-child {
    border-bottom: 1px solid var(--line);
  }
  p {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .when,
  .kind,
  .n {
    color: var(--text-secondary);
  }
  .t {
    font-size: var(--fs-body);
    font-weight: 600;
  }
  a {
    color: inherit;
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 4px;
  }
  a:hover {
    color: var(--accent-text);
  }
  a:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .state {
    color: var(--text-secondary);
  }
  .s-done {
    color: var(--good);
  }
  .s-running {
    color: var(--accent-ink);
  }
  @media (max-width: 760px) {
    li {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .when {
      grid-column: 2;
      grid-row: 1;
    }
    .kind {
      grid-column: 1;
      grid-row: 1;
    }
    .what {
      grid-column: 1 / -1;
    }
    .state {
      grid-column: 1 / -1;
    }
  }
</style>
