<script lang="ts">
  // Daydreams' front page.
  //
  // One note leads, whole, with its answers under it: about two hundred things
  // had been spotted in six weeks and nearly all sat unanswered below a screen
  // of figures about them. The rest wait as lines that can be answered without
  // opening. What the answers led to comes after, and how it works comes last.
  //
  // `?note=<id>` (every phone notification) and `?commission=<id>` (every
  // double-check notification) lead with that note instead, opened in full.
  import { tick, untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { invalidateAll, goto } from '$app/navigation';
  import HowItWorks from '$lib/components/jkai/daydream/flow/HowItWorks.svelte';
  import LeadNote from '$lib/components/jkai/daydream/flow/LeadNote.svelte';
  import NoteAnswer from '$lib/components/jkai/daydream/flow/NoteAnswer.svelte';
  import NoteRow from '$lib/components/jkai/daydream/flow/NoteRow.svelte';
  import OpportunityCard from '$lib/components/jkai/daydream/flow/OpportunityCard.svelte';
  import Pace from '$lib/components/jkai/daydream/flow/Pace.svelte';
  import OutcomeList from '$lib/components/jkai/daydream/flow/OutcomeList.svelte';
  import Paper from '$lib/components/jkai/daydream/engine/Paper.svelte';
  import Skyline from '$lib/components/jkai/daydream/engine/Skyline.svelte';
  import LoadErrorCard from '$lib/components/jkai/daydream/hub/LoadErrorCard.svelte';
  import { thingsOfLook } from '$lib/daydream/engine';
  import { postThought } from '$lib/daydream/feed-client';
  import { STOCK_PACE, pacesFor, paceWords } from '$lib/daydream/pace';
  import { ago, stamp } from '$lib/daydream/format';
  import { leadReason, rankWaiting } from '$lib/daydream/think/lead';
  import type { FeedNote } from '$lib/daydream/think/notes';
  import type { Reason } from '$lib/daydream/reasons';
  import type { Bucket, Stage } from '$lib/daydream/think/explain';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  type Filter = Bucket | 'all';
  let filter = $state<Filter>('decide');
  /** Answered on this visit: kept in the view they were answered in. */
  const recent = new SvelteSet<string>();
  const opened = new SvelteSet<string>();
  /** The last note answered at the top, said above the one that took its place. */
  let leadAnswered = $state<string | null>(null);
  /** He asked for the full card of the leading note. */
  let leadOpen = $state<string | null>(null);
  const PAGE = 12;
  let showing = $state(PAGE);

  /** The last time it weighed anything, for the picture above the guide. */
  const looked = $derived(data.lastLook ? { at: data.lastLook.look.at, waiting: data.lastLook.look.look.waiting, things: thingsOfLook(data.lastLook.look.look, data.lastLook.subjects, data.lastLook.notes) } : null);
  const byBucket = $derived({
    decide: data.notes.filter((n) => n.bucket === 'decide').length,
    motion: data.notes.filter((n) => n.bucket === 'motion').length,
    done: data.notes.filter((n) => n.bucket === 'done').length,
  });
  const guideCounts = $derived<Record<Stage, number>>({
    spotted: data.notes.length,
    decide: byBucket.decide,
    motion: byBucket.motion,
    result: byBucket.done,
  });
  const staleCount = $derived(data.notes.filter((n) => n.stale).length);
  const living = $derived(data.notes.find((n) => n.living) ?? null);
  const focusedCheck = $derived(data.commissions.find((c) => c.id === data.commissionFocus) ?? null);
  /** The note a link asked for. */
  const linked = $derived(data.notes.find((n) => n.id === (focusedCheck?.thoughtId ?? data.focus)) ?? null);

  // The order is taken on arrival and when he changes the filter, never while
  // he works down the list: each answer moves the ranking, and a list that
  // reorders under his finger gets the wrong note answered.
  const rank = () => rankWaiting(data.notes, new Date()).map((n) => n.id);
  let order = $state.raw(untrack(rank));
  const place = $derived(new Map(order.map((id, i) => [id, i])));
  const waiting = $derived(
    data.notes
      .filter((n) => !n.living && (n.bucket === 'decide' || recent.has(n.id)))
      .sort((a, b) => (place.get(a.id) ?? -1) - (place.get(b.id) ?? -1)),
  );
  const lead = $derived(linked ?? waiting.find((n) => n.bucket === 'decide' && !n.stale && !recent.has(n.id) && !opened.has(n.id)) ?? null);
  const said = $derived(leadAnswered && leadAnswered !== lead?.id ? (data.notes.find((n) => n.id === leadAnswered) ?? null) : null);
  const list = $derived(
    (filter === 'decide' ? waiting : data.notes.filter((n) => !n.living && (filter === 'all' || n.bucket === filter || recent.has(n.id)))).filter(
      (n) => n.id !== lead?.id && n.id !== said?.id,
    ),
  );

  // A card shows its note's newest check, unless a `?commission=` link named an
  // older one on the same note (a report since superseded), in which case the
  // link's check is the one drawn, so no report is ever unreachable.
  function commissionFor(n: FeedNote) {
    if (focusedCheck && focusedCheck.thoughtId === n.id) return focusedCheck;
    return n.commission ? (data.commissions.find((c) => c.id === n.commission!.id) ?? null) : null;
  }

  const FILTERS: Array<{ id: Filter; label: string }> = [
    { id: 'decide', label: 'Waiting' },
    { id: 'motion', label: 'Under way' },
    { id: 'done', label: 'Done' },
    { id: 'all', label: 'All' },
  ];
  function pick(f: Filter) {
    filter = f;
    recent.clear();
    opened.clear();
    leadAnswered = null;
    showing = PAGE;
    order = rank();
  }
  const toggle = (id: string) => void (opened.has(id) ? opened.delete(id) : opened.add(id));

  // A linked note is already at the top; only its check needs scrolling to.
  // The tracked read is the server's id; the scroll runs untracked so this
  // cannot re-run on what it caused.
  $effect(() => {
    const cid = data.commissionFocus;
    untrack(() => {
      if (!cid) return;
      // Instantly: a smooth scroll is cancelled by the navigation's own
      // scroll handling and lands short.
      void tick().then(() => requestAnimationFrame(() => document.getElementById(`commission-${cid}`)?.scrollIntoView({ block: 'start' })));
    });
  });

  // ── Answers ───────────────────────────────────────────────────────────────
  let busy = $state<string | null>(null);
  let actionError = $state<string | null>(null);
  let toast = $state<string | null>(null);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  function say(msg: string) {
    toast = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast = null), 3500);
  }

  async function act(body: Record<string, unknown>, key: string): Promise<boolean> {
    busy = key;
    actionError = null;
    const r = await postThought(body);
    if (!r.ok) actionError = r.error;
    else await invalidateAll();
    busy = null;
    return r.ok;
  }
  async function rate(n: FeedNote, verdict: 'useful' | 'not_useful' | 'never_kind') {
    // Before `recent`, which moves the lead on to the next note.
    if (n.id === lead?.id) leadAnswered = n.id;
    recent.add(n.id);
    if (await act({ action: 'feedback', id: n.id, verdict }, `${n.id}:${verdict}`)) {
      say(verdict === 'useful' ? 'Kept. It will look for more like this.' : verdict === 'not_useful' ? 'Gone. Just this one: others like it can still come.' : `Turned off. No more “${n.outcomeLabel.toLowerCase()}” notes.`);
    }
  }
  async function rule(n: FeedNote, verdict: 'wrong' | 'right', why: string): Promise<boolean> {
    recent.add(n.id);
    const ok = await act({ action: 'owner_verdict', thoughtId: n.id, verdict, why }, `${n.id}:ruling`);
    if (ok) say(verdict === 'wrong' ? 'Noted. It keeps that as a lesson and checks it next time.' : 'Noted. That lesson is withdrawn.');
    return ok;
  }
  // Past its date (`think/shelf.ts`). Filing is not a verdict: the kind's
  // weight does not move. The card leaves the list, so it is not kept in view.
  async function fileStale(n: FeedNote | null) {
    const ok = await act(n ? { action: 'file_stale', thoughtId: n.id } : { action: 'file_stale', all: true }, n ? `${n.id}:file` : 'file-all');
    if (ok) say(n ? 'Filed. It is off the list.' : 'Filed. The notes past their date are off the list.');
  }
  const REASON_TOAST: Record<Reason, string> = {
    already_knew: 'Noted. It will not tell you that again.',
    not_my_thing: 'Noted. The next one like it has to earn its place.',
    not_now: 'Filed. It does not count against notes like this.',
    did_it: 'Noted. You acted on it.',
  };
  async function giveReason(n: FeedNote, reason: Reason) {
    recent.add(n.id);
    if (await act({ action: 'reason', thoughtId: n.id, reason }, `${n.id}:reason`)) say(REASON_TOAST[reason]);
  }
  async function keep(n: FeedNote) {
    if (await act({ action: 'keep_current', thoughtId: n.id }, `${n.id}:keep`)) say('Kept for another fortnight.');
  }
  async function prepare(n: FeedNote) {
    busy = `${n.id}:prepare`;
    actionError = null;
    try {
      const response = await fetch('/api/daydream/commissions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'prepare', thoughtId: n.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'The double-check could not be prepared.');
      recent.add(n.id);
      await goto(result.commission.url, { invalidateAll: true, noScroll: true, keepFocus: true });
      say('Double-check ready. Read it, then approve it.');
    } catch (e) {
      actionError = e instanceof Error ? e.message : 'The double-check could not be prepared.';
    } finally {
      busy = null;
    }
  }
</script>

{#snippet card(n: FeedNote)}
  <OpportunityCard
    {n}
    commission={commissionFor(n)}
    checksOn={data.commissionEnabled}
    focused={data.focus === n.id}
    focusCommission={!!focusedCheck && focusedCheck.thoughtId === n.id}
    {busy}
    onrate={(v) => rate(n, v)}
    onprepare={() => prepare(n)}
    onsavenote={(text) => act({ action: 'add_note', thoughtId: n.id, text }, `${n.id}:note`)}
    onruling={(verdict, why) => rule(n, verdict, why)}
    onunmute={() => act({ action: 'unmute_kind', kind: n.kind }, `${n.id}:unmute`)}
    onfile={() => fileStale(n)}
    onkeep={() => keep(n)}
    onreason={(r) => giveReason(n, r)}
  />
{/snippet}

{#snippet row(n: FeedNote, label: string | null)}
  <NoteRow {n} {busy} {label} open={opened.has(n.id)} fresh={recent.has(n.id)} ontoggle={() => toggle(n.id)} onrate={(v) => rate(n, v)} onreason={(r) => giveReason(n, r)}>
    {#snippet full()}{@render card(n)}{/snippet}
  </NoteRow>
{/snippet}

<section class="band">
  <div class="inner">
    {#if data.loadError}
      <LoadErrorCard kicker="The notes did not load" message={data.loadError} />
    {:else}
      {#if data.commissionError}<p class="err" role="alert">{data.commissionError}</p>{/if}
      {#if actionError}<p class="err" role="alert">{actionError}</p>{/if}
      {#if said}
        <div class="just">
          <p><strong>{said.title}</strong></p>
          <NoteAnswer n={said} {busy} fresh onrate={(v) => rate(said, v)} onreason={(r) => giveReason(said, r)} />
        </div>
      {/if}
      {#if lead && (linked || leadOpen === lead.id)}
        {@render card(lead)}
        {#if linked}<p class="back"><a href="/jkai/daydreams">Back to all the notes</a></p>{/if}
      {:else if lead}
        <LeadNote
          n={lead}
          reason={leadReason(lead, data.notes)}
          checksOn={data.commissionEnabled}
          {busy}
          onrate={(v) => rate(lead, v)}
          onreason={(r) => giveReason(lead, r)}
          onprepare={() => prepare(lead)}
          onopen={() => (leadOpen = lead.id)}
        />
      {:else}
        <div class="clear">
          <h2>{said ? 'That was the last one.' : 'Nothing to answer.'}</h2>
          {#if data.strip}<p>The next look is at this: {data.strip.next.question}</p>{/if}
        </div>
      {/if}
    {/if}
  </div>
</section>

{#if data.tracker}
  <section class="band" aria-labelledby="pace">
    <div class="inner"><Pace tracker={data.tracker} on={data.enabled} />
      <p class="to-schedule"><a href="/jkai/daydreams/schedule">See the day, and what else sets a look off</a></p></div>
  </section>
{/if}

{#if data.notes.length}
  <section class="band" aria-labelledby="rest">
    <div class="inner">
      <div class="head">
        <h2 id="rest">{lead ? 'The rest' : 'Notes'}</h2>
        <div class="seg" role="group" aria-label="Which notes to show">
          {#each FILTERS as f (f.id)}
            <button type="button" aria-pressed={filter === f.id} onclick={() => pick(f.id)}>{f.label} <span>{f.id === 'all' ? data.notes.length : byBucket[f.id]}</span></button>
          {/each}
        </div>
      </div>

      {#if staleCount > 0 && (filter === 'decide' || filter === 'all')}
        <p class="past">
          {staleCount === 1 ? 'One note looks past its date.' : `${staleCount} notes look past their date.`}
          <button type="button" class="link" disabled={busy === 'file-all'} onclick={() => fileStale(null)}>{busy === 'file-all' ? 'Filing…' : staleCount === 1 ? 'File it' : 'File them all'}</button>
        </p>
      {/if}

      <ol class="notes">
        {#if living && living.id !== lead?.id && (filter === 'decide' || filter === 'all')}{@render row(living, 'This week')}{/if}
        {#each list.slice(0, showing) as n (n.id)}{@render row(n, null)}{/each}
      </ol>
      {#if !list.length}
        <p class="none">
          {filter === 'decide' ? 'No others are waiting.' : filter === 'motion' ? 'Nothing is under way. A double-check you approve, or a build idea you accept, shows here until it reports back.' : 'Nothing here yet.'}
        </p>
      {:else if list.length > showing}
        <button type="button" class="btn more" onclick={() => (showing += 24)}>Show {Math.min(24, list.length - showing)} more of {list.length - showing}</button>
      {/if}
    </div>
  </section>
{/if}

{#if data.outcomes.length}
  <section class="band" aria-labelledby="came">
    <div class="inner">
      <div class="head">
        <h2 id="came">What came of it</h2>
        <a class="link" href="/jkai/daydreams/impact">See everything</a>
      </div>
      <OutcomeList list={data.outcomes} />
    </div>
  </section>
{/if}

{#if looked}
  {@const kept = looked.things.filter((t) => t.came === 'note').length}
  <section class="band" aria-labelledby="look">
    <div class="inner">
      <Paper>
        <div class="look sr-grid" data-kind="split" data-ratio="side">
          <div>
            <p class="look-when">The last look, {ago(looked.at)}</p>
            <h2 id="look">{looked.things.length} weighed,<br />{kept || 'none'} kept</h2>
            <p>Chosen from {looked.waiting.toLocaleString('en-GB')}. The taller it is, the more it weighed.</p>
            <a class="cta" href="/jkai/daydreams/working">See the engine</a>
          </div>
          <Skyline things={looked.things} />
        </div>
      </Paper>
    </div>
  </section>
{/if}

<section class="band" aria-label="How daydream works">
  <div class="inner">
    <p class="engine">
      {#if data.strip}
        {#if data.strip.last}
          <span title={data.strip.last.summary}><strong>Last question</strong> <span title={stamp(data.strip.last.at)}>{ago(data.strip.last.at)}</span>{data.strip.last.ok ? '' : ', and it did not finish'}</span>
        {/if}
        <span><strong>Questions today</strong> {data.strip.cyclesToday}</span>
        <span><strong>Messages today</strong> {data.strip.raisedToday}, at most {data.cap}</span>
        <span><strong>Next question</strong> {data.strip.next.question}</span>
      {:else}
        What it is doing could not be read just now.
      {/if}
    </p>
    <HowItWorks
      counts={guideCounts}
      hours={data.tracker?.hours.question ?? ['07:00', '23:00']}
      every={paceWords(pacesFor(data.tracker?.seconds ?? STOCK_PACE).question)}
      captions={{ spotted: 'in the last 30 days', decide: 'waiting for you', motion: 'under way', result: 'answered or finished' }}
    />
  </div>
</section>

{#if toast}<div class="toast" role="status">{toast}</div>{/if}

<style>
  .to-schedule {
    margin: 12px 0 0;
  }
  /* One list read top to bottom, so the sections sit close. */
  .band {
    --band-y-section: 28px;
  }
  .just {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 20px;
    margin-bottom: 14px;
    padding: 10px 14px;
    background: var(--surface-sunken);
  }
  .just p {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .back {
    margin: 12px 0 0;
  }
  .clear h2,
  .head h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
  }
  .clear p {
    margin: 6px 0 0;
    color: var(--text-secondary);
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 20px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--line-strong);
  }
  .seg span {
    margin-left: 4px;
    font-variant-numeric: tabular-nums;
  }
  .link {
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
  .link:hover:not(:disabled) {
    color: var(--accent-text);
  }
  .link:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .past,
  .none {
    margin: 12px 0 0;
    color: var(--text-secondary);
  }
  .past .link {
    margin-left: 8px;
  }
  .notes {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .more {
    margin-top: 16px;
  }
  .engine {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 28px;
    margin: 0 0 14px;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .engine strong {
    margin-right: 4px;
    font-weight: 600;
    color: var(--text-primary);
  }
  .look {
    align-items: end;
    gap: 24px 48px;
  }
  .look h2 {
    margin: 4px 0 10px;
    font: var(--font-display-weight) clamp(2rem, 4vw, 3.5rem) / 1 var(--font-display);
    letter-spacing: var(--tracking-title);
  }
  .look p {
    margin: 0 0 14px;
  }
  .look .look-when {
    margin: 0;
    font-size: var(--fs-label);
    font-weight: 700;
  }
  .toast {
    position: fixed;
    left: 50%;
    bottom: calc(24px + env(safe-area-inset-bottom, 0px));
    transform: translateX(-50%);
    z-index: 50;
    width: max-content;
    max-width: min(92vw, 520px);
    padding: 12px 18px;
    background: var(--chrome-bg);
    color: var(--chrome-ink);
    border: 1px solid var(--on-ink-30);
    font-size: var(--fs-body-sm);
  }
  @media (max-width: 760px) {
    .seg {
      width: 100%;
    }
    .seg button {
      flex: 1 1 auto;
      min-height: 44px;
      padding: 6px 6px;
    }
    .link,
    .more {
      min-height: 44px;
    }
  }
</style>
