<script lang="ts">
  /**
   * A change to a whole day, or to every day: what goes in, when, day by day,
   * and one press to take it. A swap of one place for another is an index card
   * (ProposalCard); this is a list, because a list is what it is.
   */
  import type { Proposal } from '$lib/trips/decisions';
  import type { DecisionDesk } from '$lib/trips/decisions-desk.svelte';
  import { changeDays, listText } from '$lib/trips/decisions-view';
  import { clock } from '$lib/trips/decisions-view';

  let { p, desk, previewing, onPreview }: { p: Proposal; desk: DecisionDesk; previewing: boolean; onPreview: (p: Proposal | null) => void } = $props();

  const days = $derived(
    changeDays({ changes: p.diff.changes.filter((c) => c.kind === 'added') }).map((d) => ({
      label: d.label,
      rows: p.diff.changes.filter((c) => c.kind === 'added' && c.date === d.date).sort((a, b) => (a.toMin ?? 0) - (b.toMin ?? 0)),
    })),
  );
  const moved = $derived(p.diff.changes.filter((c) => c.kind === 'moved' || c.kind === 'retimed').map((c) => c.title));
  const gone = $derived(p.diff.changes.filter((c) => c.kind === 'removed' || c.kind === 'dropped').map((c) => c.title));
  const walk = $derived(p.tradeoffs.walkMin);
  const also = $derived(
    [
      gone.length ? `Takes out ${listText(gone)}.` : null,
      moved.length ? `${moved.length === 1 ? `${moved[0]} moves` : `${moved.length} places move`} to make room.` : null,
      walk && Math.abs(walk) >= 5 ? `${Math.abs(walk)} minutes ${walk > 0 ? 'more' : 'less'} walking in all.` : null,
    ].filter(Boolean).join(' '),
  );
  let head = $state<HTMLElement | null>(null);
  let seen = 0;
  $effect(() => {
    // Asked for just now: bring it into view. Writes no state.
    const f = desk.fresh;
    if (!f || f.groupId !== p.groupId || f.n === seen) return;
    seen = f.n;
    head?.focus();
  });
</script>

<article class="card plain offer" aria-labelledby="do-{p.id}">
  <h3 id="do-{p.id}" tabindex="-1" bind:this={head}>{p.title}</h3>
  {#if days.length}
    <div class="days sr-grid" data-kind="tiles">
      {#each days as d (d.label)}
        <div>
          {#if days.length > 1}<p class="day">{d.label}</p>{/if}
          <ul>{#each d.rows as r (r.title)}<li><span class="time">{clock(r.toMin)}</span>{r.title}</li>{/each}</ul>
        </div>
      {/each}
    </div>
  {:else}<p class="also">{p.why}</p>{/if}
  {#if also}<p class="also">{also}</p>{/if}
  {#if desk.stale[p.id]}<p class="also" role="status">The plan has changed since, so this has been checked again.</p>{/if}
  <div class="acts">
    <button class="btn" type="button" disabled={!!desk.busy} onclick={() => void desk.accept(p).then((ok) => ok && previewing && onPreview(null))}>{desk.busy === `p:${p.id}` ? 'Working…' : 'Use this'}</button>
    <button class="btn" type="button" aria-pressed={previewing} onclick={() => onPreview(previewing ? null : p)}>{previewing ? 'Stop preview' : 'Show on the map'}</button>
    <button class="dx-link" type="button" disabled={!!desk.busy} onclick={() => desk.reject(p, 'other')}>No thanks</button>
  </div>
  {#if desk.problem?.where === `p:${p.id}`}<p class="dx-err" role="alert">{desk.problem.text}</p>{/if}
</article>

<style>
  .card.offer {
    margin-bottom: var(--tile-gap);
    padding: 16px 18px;
    border: 2px solid var(--accent);
  }
  h3 {
    margin: 0 0 8px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
  }
  h3:focus {
    outline: none;
  }
  .days {
    --layout-tile-min: 220px;
    gap: 12px 24px;
  }
  .day {
    margin: 0 0 2px;
    font-weight: 600;
    font-size: var(--fs-body-sm);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    gap: 12px;
    padding: 3px 0;
    font-size: var(--fs-body-sm);
    line-height: 1.4;
  }
  .time {
    flex: none;
    width: 42px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    line-height: 1.75;
    color: var(--text-secondary);
  }
  .also {
    margin: 10px 0 0;
    font-size: var(--fs-label);
    line-height: 1.5;
    color: var(--text-secondary);
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    margin-top: 14px;
  }
</style>
