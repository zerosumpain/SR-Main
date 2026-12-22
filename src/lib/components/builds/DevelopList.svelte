<script lang="ts">
  // The features, in the order they want John: what waits for him, what is
  // being built, what stopped, what is done. Each row says its next step.
  import { DEVELOP_GROUPS, type DevelopGroup, type DevelopRow } from '$lib/builds/develop-rows';
  import { ago, stamp } from '$lib/daydream/format';

  let { rows, member = false }: { rows: DevelopRow[]; member?: boolean } = $props();

  /** The finished groups are history: the newest few, and the rest on asking. */
  const SHORT: Record<DevelopGroup, number> = { waiting: Infinity, underway: Infinity, stopped: 3, done: 5 };

  let area = $state('');
  let open = $state<Partial<Record<DevelopGroup, boolean>>>({});

  const areas = $derived([...new Set(rows.map((r) => r.area))].sort());
  const chosen = $derived(areas.includes(area) ? area : '');
  const visible = $derived(chosen ? rows.filter((r) => r.area === chosen) : rows);
  const groups = $derived(
    DEVELOP_GROUPS.map((g) => ({ ...g, rows: visible.filter((r) => r.group === g.id) })).filter((g) => g.rows.length),
  );
</script>

<div class="head">
  <h2>Builds</h2>
  {#if areas.length > 1}
    <label class="area-pick">
      <span>Show</span>
      <select class="text-input" aria-label="Show builds in" bind:value={area}>
        <option value="">Every area ({rows.length})</option>
        {#each areas as a (a)}<option value={a}>{a} ({rows.filter((r) => r.area === a).length})</option>{/each}
      </select>
    </label>
  {/if}
</div>

{#if !rows.length}
  <p class="none">{member ? 'Nothing has been asked for yet.' : 'Nothing here yet. Say what you want above, or pick something from the backlog.'}</p>
{/if}

{#each groups as g (g.id)}
  {@const shown = open[g.id] ? g.rows : g.rows.slice(0, SHORT[g.id])}
  <section aria-labelledby="group-{g.id}">
    <h3 id="group-{g.id}" class:lit={g.id === 'waiting' && !member}>{member ? g.member : g.label} <span>{g.rows.length}</span></h3>
    <ul>
      {#each shown as r (r.buildId)}
        <li class:linked={!member}>
          <span class="area">{r.area}</span>
          <div class="what">
            <h4>{#if member}{r.title}{:else}<a href="/jkai/develop/{r.buildId}">{r.title}</a>{/if}</h4>
            {#if r.detail}<p class="line">{r.detail}</p>{/if}
            <p class="meta">
              <span title={stamp(r.updatedAt)}>{ago(r.updatedAt)}</span>
              {#if r.checks.total && r.group !== 'done'}<span>{r.checks.met} of {r.checks.total} checks met</span>{/if}
              {#if r.round}<span>Round {r.round.at} of {r.round.of}</span>{/if}
            </p>
          </div>
          {#if r.group !== 'waiting'}
            <span class="step t-{r.tone}">{r.step}</span>
          {:else if !member}
            <!-- The title is the link and covers the row; this says what it opens for. -->
            <span class="step btn sm">{r.step}</span>
          {/if}
        </li>
      {/each}
    </ul>
    {#if g.rows.length > SHORT[g.id]}
      <button type="button" class="more" aria-expanded={!!open[g.id]} onclick={() => (open[g.id] = !open[g.id])}>
        {open[g.id] ? 'Show fewer' : `Show all ${g.rows.length}`}
      </button>
    {/if}
  </section>
{/each}

<style>
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 20px;
  }
  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
  }
  .area-pick {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .area-pick .text-input {
    min-height: 40px;
    padding-block: 6px;
  }
  .none {
    margin: 14px 0 0;
    color: var(--text-secondary);
  }
  section {
    margin-top: 22px;
  }
  h3 {
    margin: 0;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--line-strong);
    font-family: inherit;
    font-size: var(--fs-body);
    font-weight: 600;
    letter-spacing: 0;
    text-transform: none;
  }
  h3 span {
    margin-left: 6px;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }
  h3.lit span {
    color: var(--accent-text);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    position: relative;
    display: grid;
    grid-template-columns: 116px minmax(0, 1fr) auto;
    align-items: start;
    gap: 4px 20px;
    padding: 14px 0;
    border-bottom: 1px solid var(--line);
  }
  .area {
    padding-top: 2px;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .what {
    min-width: 0;
  }
  h4 {
    margin: 0;
    font-family: inherit;
    font-size: var(--fs-body);
    font-weight: 600;
    line-height: 1.35;
    letter-spacing: 0;
    text-transform: none;
    overflow-wrap: anywhere;
  }
  h4 a {
    color: inherit;
    text-decoration: none;
  }
  /* The whole row opens the build, with one link and one tab stop. */
  h4 a::after {
    content: '';
    position: absolute;
    inset: 0;
  }
  h4 a:focus-visible {
    outline: none;
  }
  h4 a:focus-visible::after {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .linked:hover h4 a {
    color: var(--accent-text);
  }
  .linked:hover .btn {
    border-color: var(--accent);
    color: var(--accent-text);
  }
  .line {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    margin: 3px 0 0;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    margin: 4px 0 0;
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .step {
    justify-self: end;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .step.btn {
    font-size: var(--fs-label-xs);
    color: var(--text-primary);
  }
  .step.t-good {
    color: var(--good);
  }
  .step.t-urgent {
    color: var(--error);
  }
  .step.t-steady {
    color: var(--accent-ink);
  }
  .more {
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 4px;
    cursor: pointer;
  }
  .more:hover {
    color: var(--accent-text);
  }
  :is(.more, .text-input):focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (max-width: 760px) {
    li {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .area {
      font-size: var(--fs-label);
    }
    .what {
      grid-column: 1 / -1;
      grid-row: 2;
    }
    .area-pick {
      flex: 1 1 100%;
    }
    .area-pick .text-input {
      min-height: 44px;
      flex: 1;
    }
  }
</style>
