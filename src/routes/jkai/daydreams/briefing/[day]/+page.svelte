<script lang="ts">
  // One day of the briefing, opened from the WhatsApp message or the strip.
  //
  // The message that arrives at 07:00 is eight lines. This is everything the
  // message had to leave out for that day: the fact sheet it was composed
  // from, section by section, every fact linked back to the room it came from;
  // what did not report; and the message itself, verbatim, so the summary and
  // its evidence can be read against each other.
  import type { PageData } from './$types';
  import ChatMarkdown from '$lib/markdown/ChatMarkdown.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import RollupGrid from '$lib/components/jkai/daydream/hub/RollupGrid.svelte';
  import FactList from '$lib/components/jkai/daydream/hub/FactList.svelte';
  import BriefingFactors from '$lib/components/jkai/daydream/BriefingFactors.svelte';
  import {
    briefingFactRows,
    briefingFactSections,
    briefingRollupCells,
  } from '$lib/components/jkai/daydream/briefing-sections';
  import type { BriefingSourceRow } from '$lib/briefing/types';

  let { data }: { data: PageData } = $props();

  const briefing = $derived(data.briefing);
  const detail = $derived(briefing.detail ?? null);
  const sections = $derived(briefingFactSections(detail));
  const cells = $derived(briefingRollupCells(briefing));
  const gaps = $derived(detail?.gaps ?? []);
  const sources = $derived(detail?.sources ?? []);
  const factCount = $derived(detail?.facts?.length ?? 0);
  // The 19 factor cards and their connections (records from 2026-10-27 on).
  const factors = $derived(Array.isArray(detail?.factors) ? detail.factors : []);
  const connections = $derived(Array.isArray(detail?.connections) ? detail.connections : []);
  const hasFactors = $derived(factors.length > 0 || connections.length > 0);
  // B is the factor band when there is one; everything after shifts along.
  const shift = $derived(hasFactors ? 1 : 0);

  const dateLabel = $derived(detail?.dateLabel || briefing.title || briefing.id);
  const titleLines = $derived(
    detail?.headline ? [detail.headline] : [briefing.title || 'The briefing'],
  );

  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const letter = (i: number) => ALPHABET[i % ALPHABET.length];
  // A is the rollup, B the factors when present; the fact sections follow, and
  // the three closing bands carry on from wherever they stop.
  const sentLetter = $derived(letter(sections.length + shift + 1));
  const healthLetter = $derived(letter(sections.length + shift + 2));
  const stripLetter = $derived(letter(sections.length + shift + 3));

  const STATUS_LABEL: Record<BriefingSourceRow['status'], string> = {
    ok: 'reported',
    failed: 'failed',
    stale: 'stale',
    empty: 'no update',
  };

  function stamp(iso: string | undefined): string {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  }
</script>

<svelte:head><title>Briefing {briefing.id} — jkai</title></svelte:head>

<section class="band flush">
  <div class="inner">
    <SectionHead
      strapCh={44}
      kicker="A / {dateLabel}"
      title={titleLines}
      strap="Everything the morning message was composed from, kept for the day it describes. Each figure below jumps to the facts behind it; each fact links back to the room that produced it."
    />
    <RollupGrid {cells} min={190} />
    <p class="note">
      {briefing.status} · started {stamp(briefing.startedAt)} · {factCount} fact{factCount === 1
        ? ''
        : 's'} · {briefing.llmCalls} model call{briefing.llmCalls === 1 ? '' : 's'} · ${(
        briefing.costUsd ?? 0
      ).toFixed(3)}
    </p>
  </div>
</section>

{#if hasFactors}
  <section class="band anchored" id="sec-factors">
    <div class="inner">
      <SectionHead
        strapCh={44}
        kicker="B / 19 factors"
        title={['The morning,', 'factor by factor']}
        strap="What the composer saw across the {factors.length} factors it watches, and the connections it drew between them. Open a card for the facts behind its line."
      />
      <BriefingFactors {factors} {connections} />
    </div>
  </section>
{/if}

{#each sections as section, i (section.slug)}
  <section class="band anchored" class:sunken={(i + shift) % 2 === 1} id="sec-{section.slug}">
    <div class="inner">
      <SectionHead
        strapCh={44}
        kicker="{letter(i + shift + 1)} / Fact sheet"
        title={[section.section]}
        strap="{section.facts.length} fact{section.facts.length === 1 ? '' : 's'} from {section
          .facts[0]?.source ?? 'the composer'}."
      />
      <FactList rows={briefingFactRows(section.facts)} columns={section.facts.length > 6 ? 2 : 1} />
    </div>
  </section>
{/each}

<section class="band anchored" class:sunken={(sections.length + shift) % 2 === 1} id="sec-as-sent">
  <div class="inner">
    <SectionHead
      strapCh={44}
      kicker="{sentLetter} / As sent"
      title={['The message', 'that went out']}
      strap="The summary, verbatim. It is written freely and then checked: any number, time or unit not in the fact sheet above and the draft is replaced by the plain facts."
    />
    {#if detail?.verification && !detail.verification.verified}
      <div class="card t-watch replaced">
        <p class="card-kicker">Draft replaced</p>
        {#if detail.verification.rejectedDraft}
          <p class="card-body">The written draft stated something the facts do not support ({detail.verification.violations.join('; ')}), so the plain facts were sent instead. The rejected draft:</p>
          <pre class="sent-block">{detail.verification.rejectedDraft}</pre>
        {:else}
          <p class="card-body">No draft was written ({detail.verification.violations.join('; ')}), so the plain facts were sent instead.</p>
        {/if}
      </div>
    {/if}
    {#if briefing.markdown}
      <div class="sent"><ChatMarkdown content={briefing.markdown} /></div>
    {:else}
      <p class="note warn">This briefing completed without a written summary.</p>
    {/if}
    {#if detail?.daydreamsText}
      <p class="field-label sent-heading">💭 Daydreams{#if detail.daydreamsDay}
          · {detail.daydreamsDay}{/if}</p>
      <pre class="sent-block">{detail.daydreamsText}</pre>
    {/if}
  </div>
</section>

<section class="band anchored" class:sunken={(sections.length + shift) % 2 === 0} id="sec-run-health">
  <div class="inner">
    <SectionHead
      strapCh={44}
      kicker="{healthLetter} / Run health"
      title={['What did not', 'report']}
      strap="A source that failed is named with its real error rather than silently skipped, and every gap the composer declared is a section the model was forbidden to fill."
    />
    {#if gaps.length}
      <div class="stack tight">
        {#each gaps as gap (gap.section + gap.reason)}
          <div class="card" class:t-watch={!gap.chronic} class:t-quiet={gap.chronic}>
            <p class="card-kicker">{gap.section}{#if gap.required} · required{/if}{#if gap.chronic} · also missing the day before, left out of the message{/if}</p>
            <p class="card-body">{gap.reason}</p>
          </div>
        {/each}
      </div>
    {:else}
      <p class="note good">No gaps. Every configured source reported for this day.</p>
    {/if}

    {#if sources.length}
      <div class="tbl-wrap section-gap">
        <table class="tbl compact">
          <thead>
            <tr><th>Source</th><th>Status</th><th>Detail</th></tr>
          </thead>
          <tbody>
            {#each sources as source (source.key)}
              <tr class:dim={source.status === 'empty'}>
                <td class="cell-lead nowrap">{source.label}</td>
                <td class="nowrap" class:bad={source.status === 'failed'}
                  >{STATUS_LABEL[source.status]}</td
                >
                <td class="cell-wrap">{source.error || source.detail}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else}
      <p class="note">This record predates the source ledger.</p>
    {/if}
  </div>
</section>

<section class="band" class:sunken={(sections.length + shift) % 2 === 1}>
  <div class="inner">
    <SectionHead
      strapCh={44}
      kicker="{stripLetter} / The archive"
      title={['Every day', 'kept']}
      strap="The last thirty briefings. Each is its own page at the address the morning message links to."
    />
    <div class="strip">
      {#each data.days as day (day.id)}
        <a
          class="tag"
          class:t-action={day.id === briefing.id}
          class:t-urgent={day.status === 'failed'}
          href="/jkai/daydreams/briefing/{day.id}">{day.id}</a
        >
      {/each}
      {#if !data.days.length}<span class="dim">The day strip could not be read.</span>{/if}
    </div>
    <p class="note"><a class="link" href="/jkai/daydreams/briefing">Back to the briefing room</a></p>
  </div>
</section>

<style>
  /* The composed summary — a measure, so the markdown does not run the width
     of the shell's scroll container. */
  .sent {
    max-width: 78ch;
  }
  .sent-heading {
    margin-top: clamp(24px, 3vw, 40px);
  }
  /* The "draft replaced" notice sits above the message it explains. */
  .replaced {
    max-width: 78ch;
    margin-bottom: 16px;
  }
  .replaced .sent-block {
    margin-top: 10px;
  }
  /* The WhatsApp block, exactly as the phone received it: mono, and WRAPPING —
     a `pre` that does not wrap is the widest descendant of a horizontal scroll
     container, which stretches the whole room. */
  .sent-block {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    line-height: 1.7;
    color: var(--text-primary);
    background: var(--surface-card);
    border: 1px solid var(--card-border);
    border-left: 3px solid var(--accent);
    padding: 14px 16px;
    margin: 0;
    max-width: 78ch;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .strip {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
</style>
