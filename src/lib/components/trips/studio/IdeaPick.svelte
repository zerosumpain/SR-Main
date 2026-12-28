<script lang="ts">
  /** One idea for an open part of a day: the picture, why it suits, one press to add it. */
  import { PACK_KIND_LABEL } from '$lib/trips/decisions-view';
  import { waysText } from '$lib/trips/pack-routes';
  import type { DecisionDesk } from '$lib/trips/decisions-desk.svelte';
  import type { Suggestion } from '$lib/trips/suggest';

  let { idea, date, stage, desk }: { idea: Suggestion; date: string; stage: string; desk: DecisionDesk } = $props();
  let failed = $state(false);
  const facts = $derived([idea.ways ? `${idea.awayKm ? `${idea.awayKm} km away: ` : ''}${waysText(idea.ways)}` : idea.walkMin !== null ? `${idea.walkMin} min walk` : null, idea.minutes ? `${idea.minutes} min there` : null, idea.needsBooking ? 'needs booking' : null].filter(Boolean).join(' · '));
  const adding = $derived(desk.adding === idea.placeId);
</script>

<li class="pick">
  {#if idea.image && !failed}
    <img src={idea.image.url} alt="" loading="lazy" decoding="async" title={idea.image.credit ? `Photo: ${idea.image.credit}` : undefined} onerror={() => (failed = true)} />
  {:else}
    <span class="blank" aria-hidden="true">{idea.name.replace(/^the /i, '').charAt(0)}</span>
  {/if}
  <span class="body">
    <strong>{idea.name}</strong>
    <span class="why">{[...idea.reasons, idea.reasons.length < 2 ? idea.why : null].filter(Boolean).join('. ') || PACK_KIND_LABEL[idea.kind]}</span>
    {#if facts}<span class="facts">{facts}</span>{/if}
  </span>
  <button class="btn sm" type="button" disabled={!!desk.busy || !!desk.adding} onclick={() => desk.addPlace(date, stage, idea.placeId, idea.name)} aria-label="Add {idea.name}">{adding ? 'Adding…' : 'Add'}</button>
</li>

<style>
  .pick {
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
    background: var(--bg-section);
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
  }
  strong {
    font-size: var(--fs-body-sm);
    line-height: 1.3;
    font-weight: 600;
  }
  .why {
    font-size: var(--fs-label);
    line-height: 1.4;
    color: var(--text-secondary);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }
  .facts {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
  }
  button {
    flex: none;
  }
</style>
