<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // Inbox — the stages every note moves through, the double-check state machine, the steps a
  // note can carry out, and what a double-check can conclude. Stage names and the plain line
  // for each are the feature's own (STAGE_LABEL and STAGE_EXPLAIN); the lists of states, kinds
  // and verdicts come from facts, so a new one appears here and fails the type check on its
  // copy map until it has a sentence.
  import LeafHead from '../../components/LeafHead.svelte';
  import PageFoot from '../../components/PageFoot.svelte';
  import Band from '../../components/kit/Band.svelte';
  import Masthead from '../../components/kit/Masthead.svelte';
  import Split from '../../components/kit/Split.svelte';
  import Wall from '../../components/kit/Wall.svelte';
  import NoteJourney from '../../components/art/daydream/NoteJourney.svelte';
  import VerdictScales from '../../components/art/daydream/VerdictScales.svelte';
  import { DAYDREAM_COPY as C, STAGE_ENG, STAGE_TURN, COMMISSION_COPY, ACT_COPY, ACT_BADGE, VERDICT_COPY, FOLLOW_COPY, SOLVE_COPY, REASON_COPY, SHELF_COPY } from '../../lib/daydream';
  import Stat from '../../components/viz/Stat.svelte';
  import Stats from '../../components/viz/Stats.svelte';
  import { app } from '../../lib/appState.svelte';
  import { words } from '../../lib/format';
  import type { Stage } from '$lib/daydream/think/explain';
  import type { CommissionState } from '$lib/daydream/commissioning';
  import type { ActKind } from '$lib/daydream/act/plan';
  import type { FollowKind } from '$lib/daydream/act/follow';
  import type { RedTeamVerdict } from '$lib/daydream/red-team';
  import type { SolveKind } from '$lib/daydream/act/solution';
  import type { Reason } from '$lib/daydream/reasons';
  import type { ShelfBasis } from '$lib/daydream/think/shelf';

  let { data } = $props();
  const f = $derived(data.facts.daydream);
  const eli = $derived(app.narrative === 'eli5');
  const t = (x: { plain: string; eng: string }) => (eli ? x.plain : x.eng);

  const stages = $derived(f.stages.map((s) => {
    const turn = STAGE_TURN[s.id as Stage];
    return { id: s.id, label: s.label, text: eli ? s.explain : STAGE_ENG[s.id as Stage], who: turn.who, turn: t(turn) };
  }));

  // Grouped by the feature's own nextActor(), so a state that changes hands moves lane here too.
  const ACTOR: Record<string, { head: string; sub: string; key: string }> = {
    You: { head: 'Waiting on me', sub: 'nothing moves until I answer', key: 'me' },
    jkai: { head: 'Running', sub: 'it’s working on it', key: 'it' },
    Nobody: { head: 'Finished', sub: 'nobody needs to act', key: 'done' },
  };
  const ORDER = ['You', 'jkai', 'Nobody'];
  const actors = $derived([...new Set(f.commissions.map((c) => c.actor))].sort((a, b) => (ORDER.indexOf(a) + 9) % 9 - (ORDER.indexOf(b) + 9) % 9));
  let commission = $state<string | null>(null);
  const picked = $derived(f.commissions.find((c) => c.id === commission) ?? null);

  let done = $state<Record<string, boolean>>({});
  let verdict = $state<string | null>('holds');
  const live = $derived(data.live.daydream);

  let reason = $state<string | null>(null);
  const pickedReason = $derived(f.reasons.find((r) => r.id === reason) ?? null);
  const VERDICT_WORD: Record<string, string> = { useful: 'counts as a yes', not_useful: 'counts as a no' };
  const SHELF_ORDER: ShelfBasis[] = ['stated', 'date', 'age'];
  const SHELF_HEAD: Record<ShelfBasis, string> = { stated: 'Its own estimate', date: 'A date it names', age: 'Its age' };
</script>
<svelte:head><title>Inbox — Daydream — The Engine Room</title></svelte:head>
<Wall><Layout>
{#snippet head()}
<LeafHead part="daydream" title="Inbox" line={C.inbox.line.eng} lineEli5={C.inbox.line.plain}>
  {#snippet art()}<NoteJourney {stages} />{/snippet}
</LeafHead>
{/snippet}
<Band ground="ink" label="The double-check">
  <Masthead kicker="The double-check" lines={['Asking it to', 'argue with itself']} strap={t(C.inbox.check)} />
  <div class="lanes">
    {#each actors as a (a)}
      {@const A = ACTOR[a] ?? { head: a, sub: '', key: 'done' }}
      <section class="lane" data-ground={A.key === 'me' ? 'orange' : A.key === 'it' ? 'petrol' : 'olive'}>
        <h3 class="title">{A.head}</h3>
        <p class="sub">{A.sub}</p>
        <div class="er-chips">
          {#each f.commissions.filter((c) => c.actor === a) as c (c.id)}
            <button class="er-btn quiet" aria-pressed={commission === c.id}
              onclick={() => (commission = commission === c.id ? null : c.id)}>{c.label}</button>
          {/each}
        </div>
      </section>
    {/each}
  </div>
  <p class="say told" aria-live="polite">{#if picked}<b>{picked.label}.</b> {t(COMMISSION_COPY[picked.id as CommissionState])}{:else}Every state a double-check can be in, sorted by who has to act next. Pick one.{/if}</p>
</Band>

<Band ground="cream" label="Do it for me">
  <Masthead kicker="Do it for me" lines={['One tap from', 'a note to done']} strap={t(C.inbox.act)} />
  <div class="acts sr-grid" data-kind="tiles">
    {#each f.actKinds as k (k)}
      {@const tried = done[k]}
      <article class="act">
        <svg class="a-ico" viewBox="0 0 120 110" aria-hidden="true">
          {#if k.startsWith('calendar') || k === 'event_hold'}
            <path d="M6 14H26V2H40V14H80V2H94V14H114V108H6Z" fill="var(--p-text)" /><path d="M18 40H102V96H18Z" fill="var(--p-ground)" />
            {#if k === 'calendar_move'}<path d="M26 58H62V44L96 68L62 92V78H26Z" fill="var(--p-mark)" />
            {:else if k === 'event_hold'}<path d="M36 64H44V56A16 16 0 0 1 76 56V64H84V92H36ZM54 64H66V57A6 6 0 0 0 54 57Z" fill="var(--p-mark)" fill-rule="evenodd" />
            {:else if k === 'calendar_batch'}<path d="M24 46H46V64H24ZM50 46H72V64H50ZM50 70H72V90H50ZM76 70H98V90H76Z" fill="var(--p-mark)" />
            {:else}<path d="M42 50H78V88H42Z" fill="var(--p-mark)" />{/if}
          {:else if k === 'reminder'}
            <path d="M14 84L26 68V44A34 34 0 0 1 94 44V68L106 84Z" fill="var(--p-text)" /><path d="M42 90H78A18 18 0 0 1 42 90Z" fill="var(--p-mark)" />
          {:else}
            <path d="M2 14H118V96H2Z" fill="var(--p-text)" /><path d="M2 14L60 62L118 14Z" fill="var(--p-mark)" />
          {/if}
        </svg>
        <h3 class="er-name">{words(k)}</h3>
        <p class="label">{ACT_BADGE[k as ActKind]}</p>
        <p class="sub">{t(ACT_COPY[k as ActKind])}</p>
        <button class="er-btn" class:quiet={!tried} aria-pressed={!!tried} onclick={() => (done = { ...done, [k]: !tried })}>
          {#if !tried}Try it{:else if k === 'email_draft'}Draft ready, sending is mine{:else}Done. Undo{/if}
        </button>
      </article>
    {/each}
  </div>
</Band>
{#if f.follow?.length}
  <Band ground="pale" label="Taking it further">
    <Masthead lines={['Taking it further']} strap={eli
        ? 'Past one step, a note can be researched, built, sketched, watched for, or turned into a message I send myself. Each says what it will use first, because the cost is subscription quota.'
        : 'Follow-ups beyond the single plan, each priced in subscription quota at the point of the tap. Nothing in this list sends, pays, books or cancels.'} />
    <ul class="er-list twos sr-grid" data-kind="tiles">
      {#each f.follow as o (o.id)}<li><b>{words(o.id)}</b><p>{t(FOLLOW_COPY[o.id as FollowKind])}</p><p class="cost">{o.cost}</p></li>{/each}
    </ul>
  </Band>
{/if}

<Band ground="ink" label="Solutions" fade>
  <Split top>
    {#snippet intro()}
      <div class="stacked">
        <Masthead stack kicker="Solutions" lines={['One press,', 'and the site', 'does it']} strap={t(C.inbox.solve)} />
        <Stats min={190}>
          <Stat value={live?.solutions?.carriedOut ?? null} label="things notes have carried out, on the register" lead />
          <Stat value={live?.solutions?.trackersRunning ?? null} label="trackers running right now" lead />
          <Stat value={`${f.solve.trackMinDays}–${f.solve.trackMaxDays}`} unit="days" label="a tracker may run, on one of {f.solve.trackSeries} measured series" />
          <Stat value={f.solve.homeMaxEntities} label="lights or switches one press may turn off" />
        </Stats>
      </div>
    {/snippet}
    <ol class="er-list">
      {#each f.solve.kinds as k (k)}<li><b>{words(k)}</b><p>{t(SOLVE_COPY[k as SolveKind])}</p></li>{/each}
    </ol>
  </Split>
</Band>

<Band ground="orange" label="Why?">
  <Split>
    {#snippet intro()}<Masthead stack kicker="Why?" lines={['Three kinds', 'of no']} strap={t(C.inbox.reasons)} />{/snippet}
    <div class="er-chips" role="group" aria-label="The reasons after a verdict">
      {#each f.reasons as r (r.id)}
        <button class="er-btn quiet" aria-pressed={reason === r.id} onclick={() => (reason = reason === r.id ? null : r.id)}>{r.label}</button>
      {/each}
    </div>
    <p class="say told" aria-live="polite">{#if pickedReason}<b>{pickedReason.label}: {pickedReason.verdict ? VERDICT_WORD[pickedReason.verdict] : 'no verdict at all'}.</b> {t(REASON_COPY[pickedReason.id as Reason])}{:else}One tap after a verdict. Pick one to see what it teaches.{/if}</p>
  </Split>
</Band>

<Band ground="cream" label="What the double-check can conclude">
  <Split>
    {#snippet intro()}
      <Masthead stack kicker="Arguing back" lines={['Three honest', 'answers']} strap={eli
        ? 'It restates the note, asks how it could be wrong, and tests each doubt. Then it has to say one of these.'
        : 'The checker restates the claim, generates refutation hypotheses and tests each against the evidence, then returns one of the verdicts below.'} />
    {/snippet}
    <VerdictScales verdicts={f.checkVerdicts} picked={verdict} onpick={(v) => (verdict = v)} label={words} />
    <p class="say told" aria-live="polite">{#if verdict}{t(VERDICT_COPY[verdict as RedTeamVerdict])}{/if}</p>
  </Split>
  <div class="ruling"><p class="label">And my own ruling</p><p class="say">{t(C.inbox.ruling)}</p></div>
</Band>

<Band ground="petrol" label="Found again">
  <Split top>
    {#snippet intro()}<Masthead stack kicker="Found again" lines={['Said once,', 'then only', 'what changed']} strap={t(C.inbox.subjects)} />{/snippet}
    <div class="stacked">
      <p class="say">{t(C.inbox.plan)}</p>
      <Stats min={190}>
        <Stat value={f.subjects.windowDays} unit="days" label="it remembers what each note was about" lead />
        <Stat value={f.subjects.planMinHours} unit="hours" label="at least, between revisions of the week plan" lead />
        <Stat value={f.subjects.planFreshDays} unit="days" label="the week plan stays pinned without a revision" lead />
      </Stats>
    </div>
  </Split>
</Band>

<Band ground="ink" label="Past its date">
  <Split top>
    {#snippet intro()}
      <div class="stacked">
        <Masthead stack kicker="Past its date" lines={['Old news', 'files itself']} strap={t(C.inbox.shelf)} />
        <Stats min={190}>
          <Stat value={f.shelf.keepDays} unit="days" label="more that Still relevant gives a note" lead />
          <Stat value={f.shelf.graceDays} unit="days" label="a flagged note waits before it files itself" lead />
        </Stats>
      </div>
    {/snippet}
    <ol class="er-list" aria-label="Where the date comes from, in order">
      {#each SHELF_ORDER as b (b)}<li><b>{SHELF_HEAD[b]}{b === 'age' ? `, ${f.shelf.ageDays} days` : ''}</b><p>{t(SHELF_COPY[b])}</p></li>{/each}
    </ol>
  </Split>
</Band>

<Band ground="olive" label="In chat"><Masthead kicker="In chat" lines={['Talking it', 'over with JKai']} strap={t(C.inbox.chat)} /></Band>

<PageFoot />
</Layout></Wall>

<style>
  .stacked { display: grid; gap: 36px; }
  .told { min-height: 3.2em; }
  .lanes + .told { padding-top: 24px; }
  .lanes { display: flex; flex-wrap: wrap; gap: 14px; }
  .lane { --title: clamp(1.75rem, 3.2cqi, 3.25rem); flex: 1 1 280px; min-width: 0; display: grid; align-content: start; gap: 12px; padding: 24px; }
  .lane .er-chips { margin-top: 10px; }

  .acts { gap: 40px clamp(20px, 3cqi, 48px); }
  .act { min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 10px; }
  .a-ico { width: 120px; height: 110px; margin-bottom: 8px; }
  .act h3 { margin: 0; font-size: clamp(1.5rem, 2.4cqi, 2.25rem); }
  .act .sub { flex: 1; }

  .twos { --layout-tile-min: calc(var(--layout-card-min) * 1.5); gap: 0 48px; border-bottom: 0; }
  .twos li { align-content: start; }
  .er-list .cost { font-size: var(--fs-body-sm); color: var(--p-soft); }
  .ruling { margin-top: clamp(32px, 4vw, 56px); padding-top: 22px; border-top: 4px solid var(--p-text); display: flex; flex-wrap: wrap; gap: 12px 48px; }
  .ruling .label { flex: 1 1 200px; }
  .ruling .say { flex: 4 1 380px; }
</style>
