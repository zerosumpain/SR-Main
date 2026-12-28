<script lang="ts">
  /**
   * Choices asked for in place: instead of this stop, or more for this gap.
   * One line each, already checked against the day, one press to take. What a
   * choice would push out is always said.
   */
  import { listText } from '$lib/trips/decisions-view';
  import type { Proposal } from '$lib/trips/decisions';
  import type { DecisionDesk } from '$lib/trips/decisions-desk.svelte';

  let { heading, proposals, desk, previewId, onPreview }: { heading: string; proposals: Proposal[]; desk: DecisionDesk; previewId: string | null; onPreview: (p: Proposal | null) => void } = $props();

  let failed = $state<Record<string, boolean>>({});
  const close = async () => {
    onPreview(null);
    for (const p of [...proposals]) if (!(await desk.reject(p, 'not-for-us'))) break;
  };
</script>

<div class="from" role="group" aria-label={heading}>
  <p class="head"><strong>{heading}</strong><button class="dx-link" type="button" disabled={!!desk.busy} onclick={close}>None of these</button></p>
  <ul>
    {#each proposals as p (p.id)}
      <li>
        {#if p.image && !failed[p.id]}
          <img src={p.image.url} alt="" loading="lazy" decoding="async" title={p.image.credit ? `Photo: ${p.image.credit}` : undefined} onerror={() => (failed[p.id] = true)} />
        {:else}<span class="blank" aria-hidden="true">{p.title.replace(/^the /i, '').charAt(0)}</span>{/if}
        <span class="body">
          <strong>{p.title}</strong>
          <span class="why">{p.why}</span>
          {#if p.tradeoffs.fitText}<span class="facts">{p.tradeoffs.fitText}</span>{/if}
          {#if p.tradeoffs.pushesOut.length}<span class="warn">Pushes out {listText(p.tradeoffs.pushesOut)}.</span>{/if}
          {#if desk.stale[p.id]}<span class="facts">Your trip changed since, so this has been checked again.</span>{/if}
          {#if desk.problem?.where === `p:${p.id}`}<span class="warn" role="alert">{desk.problem.text}</span>{/if}
          <button class="dx-link map" type="button" aria-pressed={previewId === p.id} onclick={() => onPreview(previewId === p.id ? null : p)}>{previewId === p.id ? 'Off the map' : 'See it on the map'}</button>
        </span>
        <button class="btn sm" type="button" disabled={!!desk.busy} aria-label="Use {p.title}" onclick={() => void desk.accept(p).then((ok) => ok && onPreview(null))}>{desk.busy === `p:${p.id}` ? 'Changing…' : 'Use this'}</button>
      </li>
    {/each}
  </ul>
</div>

<style>
  .from {
    margin: 4px 0 12px;
    padding: 12px;
    background: var(--bg-section);
    border-radius: var(--radius-control);
  }
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    margin: 0 0 6px;
    font-size: var(--fs-body-sm);
  }
  .head .dx-link {
    flex: none;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 0;
    border-top: 1px solid var(--line-hair);
  }
  img,
  .blank {
    flex: none;
    width: 56px;
    height: 56px;
    object-fit: cover;
    border-radius: var(--radius-control);
    background: var(--surface-card);
  }
  .blank {
    display: grid;
    place-items: center;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    color: var(--text-secondary);
  }
  .body {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 1px;
    justify-items: start;
  }
  .body strong {
    font-size: var(--fs-body-sm);
    line-height: 1.3;
  }
  .why {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    font-size: var(--fs-label);
    line-height: 1.4;
    color: var(--text-secondary);
  }
  .facts {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-secondary);
  }
  .warn {
    font-size: var(--fs-label);
    color: var(--warn);
  }
  li > .btn {
    flex: none;
  }
</style>
