<script lang="ts">
  /**
   * To decide: everything waiting on you, in one place, answered in place. The
   * quick questions (at most three), the suggestions, then what changed last
   * with the way back, and where the research stands.
   */
  import { tick } from 'svelte';
  import { api, errorText } from '$lib/trips/decisions-client';
  import type { PackSummary, Proposal, Question } from '$lib/trips/decisions';
  import type { ProposalGroupView } from '$lib/trips/decisions-view';
  import type { DecisionDesk } from '$lib/trips/decisions-desk.svelte';
  import ChangeLedger from '../decisions/ChangeLedger.svelte';
  import ProposalGroup from '../decisions/ProposalGroup.svelte';
  import QuestionCard from '../decisions/QuestionCard.svelte';
  import VersionHistory from '../decisions/VersionHistory.svelte';
  import DayOffer from './DayOffer.svelte';
  import { firstChanges } from '../notes/notes';

  let {
    questions,
    answered = [],
    groups,
    pack,
    desk,
    today,
    previewId = null,
    onPreview,
    placesHref,
    versions,
    questionPushes = true,
  }: {
    questions: Question[];
    answered?: Question[];
    groups: ProposalGroupView[];
    pack: PackSummary;
    desk: DecisionDesk;
    today: string;
    previewId?: string | null;
    onPreview?: (p: Proposal | null) => void;
    placesHref: string;
    versions: Array<{ version: number; source: string; createdAt: string; changes: string[] }>;
    /** v8.1: whether the owner gets this trip's question notifications on the phone. */
    questionPushes?: boolean;
  } = $props();

  // v8.1: question notifications for this trip, on or off (the owner's own).
  // The page's value until this rail changes it; a reload brings the server's.
  let pushesSet = $state<boolean | null>(null);
  const pushesOn = $derived(pushesSet ?? questionPushes ?? true);
  let pushesBusy = $state(false);
  async function togglePushes() {
    pushesBusy = true;
    const r = await api<{ on: boolean }>('PUT', `${desk.base}/question-pushes`, { on: !pushesOn });
    pushesBusy = false;
    if (r.ok) pushesSet = r.body.on;
  }

  const open = $derived(questions.length + groups.reduce((n, g) => n + g.proposals.length, 0));
  /** Keep the keyboard in the rail when a card leaves without a What changed. */
  function refocus() {
    void tick().then(() => (document.getElementById('dr-q') ?? document.getElementById('dr-h'))?.focus());
  }

  const latest = $derived(versions[0] ?? null);
  const lately = $derived(latest ? firstChanges(latest.changes.filter((c) => !/^Travel times:/.test(c)), 5) : { shown: [], more: 0 });

  let packNote = $state<string | null>(null);
  let packBusy = $state(false);
  async function buildPack() {
    packBusy = true;
    packNote = null;
    const r = await api('POST', `${desk.base}/pack`, { action: 'build', async: true });
    packBusy = false;
    packNote = r.ok ? 'Started. It carries on if you leave; this page updates when it is done.' : errorText(r);
  }
</script>

{#if desk.problem && desk.problem.where === null}<p class="dx-err" role="alert">{desk.problem.text}</p>{/if}
{#if desk.note && desk.note.where === null}<p class="dx-note" role="status">{desk.note.text}</p>{/if}

{#if !open}<p class="none">Nothing to decide just now. Suggestions you ask for on a day wait here until you choose.</p>{/if}

{#if questions.length}
  <section aria-labelledby="dr-q">
    <h3 id="dr-q" tabindex="-1">Quick questions</h3>
    <p class="dx-aside">Each one changes the plan. Skipping is fine: each says what happens if you do.</p>
    <div class="qs sr-grid" data-kind="tiles">
      {#each questions as q (q.id)}<QuestionCard {q} {desk} {today} onSettled={refocus} />{/each}
    </div>
  </section>
{/if}

{#each groups as g (g.groupId)}
  {#if g.kind === 'day'}{#each g.proposals as p (p.id)}<DayOffer {p} {desk} previewing={previewId === p.id} onPreview={(x) => onPreview?.(x)} />{/each}
  {:else}<div class="group"><ProposalGroup heading={g.heading} groupId={g.groupId} proposals={g.proposals} {desk} {previewId} {onPreview} grid /></div>{/if}
{/each}

<div class="foot sr-grid" data-kind="cols">
  <section class="card plain box" aria-labelledby="dr-c">
    <h3 id="dr-c">What changed last</h3>
    {#if desk.change}
      <ChangeLedger card={desk.change} {desk} focusOnArrive={false} />
    {:else if latest}
      <ul class="dr-hl">{#each lately.shown as c, ci (ci)}<li>{c}</li>{/each}{#if lately.more}<li>and {lately.more} more</li>{/if}</ul>
      {#if latest.version > 1}<p><button class="btn sm" type="button" disabled={!!desk.busy} onclick={() => desk.undo(latest.version - 1)}>{desk.busy === 'undo' ? 'Undoing…' : 'Undo this change'}</button></p>{/if}
    {/if}
    {#if latest}<VersionHistory {versions} current={latest.version} {desk} />{/if}
  {#if answered.length}
      <details class="dr-answered">
        <summary>Answered lately ({answered.length})</summary>
        <ul>
          {#each answered as q (q.id)}
            <li>{q.prompt} — <strong>{q.answers.find((a) => a.id === q.answerId)?.label ?? 'decided'}</strong>{q.answeredByName ? ` (${q.answeredByName})` : ''}</li>
          {/each}
        </ul>
      </details>
    {/if}
  </section>

  <section class="card plain box" aria-labelledby="dr-p">
    <h3 id="dr-p">Research</h3>
    {#if pack.status === 'building'}
      <p class="dx-note" role="status"><span class="dx-pulse" aria-hidden="true"></span> Still reading up{pack.stage ? `: ${pack.stage}` : ''}. It carries on if you leave.</p>
    {:else if pack.status === 'ready'}
      <p class="dr-line"><a class="lead" href={placesHref}>Browse the {pack.counts.places} places found →</a></p>
    {:else if pack.status === 'failed'}
      <p class="dx-note">The research did not finish.</p>
      <button class="dx-link" type="button" disabled={packBusy} onclick={buildPack}>{packBusy ? 'Starting…' : 'Try again'}</button>
    {:else}
      <p class="dx-note">Not researched yet.</p>
      <button class="dx-link" type="button" disabled={packBusy} onclick={buildPack}>{packBusy ? 'Starting…' : 'Read up on the place'}</button>
    {/if}
    {#if pack.highlights.length && pack.status !== 'none'}
      <ul class="dr-hl">{#each pack.highlights.slice(0, 4) as h, hi (hi)}<li>{h}</li>{/each}</ul>
    {/if}
    <p class="push"><button type="button" class="btn sm" aria-pressed={pushesOn} disabled={pushesBusy} onclick={togglePushes}>{pushesOn ? 'Questions on my phone: on' : 'Questions on my phone: off'}</button></p>
    {#if packNote}<p class="dx-note" role="status">{packNote}</p>{/if}
  </section>

</div>

<style>
  h3 {
    margin: 0 0 6px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
  }
  .none {
    margin: 0 0 20px;
    font-size: var(--fs-body);
    color: var(--text-secondary);
  }
  .qs {
    gap: var(--tile-gap);
    margin: 12px 0 28px;
    align-items: start;
  }
  .group {
    margin-bottom: 28px;
  }
  .foot {
    --cols: 2;
    gap: var(--tile-gap);
    align-items: start;
  }
  .box {
    padding: 16px 18px;
    min-width: 0;
  }
  .lead {
    color: var(--accent-ink);
    font-weight: 600;
  }
  .dr-line {
    margin: 4px 0;
  }
  .dr-hl {
    margin: 6px 0 10px;
    padding-left: 18px;
    font-size: var(--fs-label);
    line-height: 1.5;
    color: var(--text-secondary);
  }
  .push {
    margin: 12px 0 0;
  }
  .dr-answered {
    margin-top: 12px;
    font-size: var(--fs-label);
  }
  .dr-answered summary {
    cursor: pointer;
  }
  .dr-answered ul {
    margin: 6px 0 0;
    padding-left: 18px;
    line-height: 1.5;
  }
  @media (max-width: 1240px) {
    .foot {
      --cols: 1;
    }
  }
</style>
