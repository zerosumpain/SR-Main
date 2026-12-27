<script lang="ts">
  // Daydreams' front page: tiles.
  //
  // The best of what is waiting stands at the top, twice the size, beside what
  // daydream is using and its last look. Then the rest of the notes, then what
  // came of them. A tile says enough to answer from, and opens in full over the
  // page (`?note=<id>`, so Back closes it and a link opens it).
  //
  // `?note=<id>` (every phone notification) and `?commission=<id>` (every
  // double-check notification) arrive with that note open.
  import { tick, untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { goto, invalidateAll, pushState } from '$app/navigation';
  import HowItWorks from '$lib/components/jkai/daydream/flow/HowItWorks.svelte';
  import NoteAnswer from '$lib/components/jkai/daydream/flow/NoteAnswer.svelte';
  import NoteTile from '$lib/components/jkai/daydream/flow/NoteTile.svelte';
  import OpportunityCard from '$lib/components/jkai/daydream/flow/OpportunityCard.svelte';
  import Pace from '$lib/components/jkai/daydream/flow/Pace.svelte';
  import OutcomeTile from '$lib/components/jkai/daydream/flow/OutcomeTile.svelte';
  import ProposalView from '$lib/components/jkai/daydream/flow/ProposalView.svelte';
  import Skyline from '$lib/components/jkai/daydream/engine/Skyline.svelte';
  import DrillPanel from '$lib/components/jkai/daydream/hub/DrillPanel.svelte';
  import LoadErrorCard from '$lib/components/jkai/daydream/hub/LoadErrorCard.svelte';
  import { thingsOfLook } from '$lib/daydream/engine';
  import { shapeOf, tileOf } from '$lib/daydream/board';
  import { postThought, pressSolution } from '$lib/daydream/feed-client';
  import { STOCK_PACE, pacesFor, paceWords } from '$lib/daydream/pace';
  import { ago, stamp } from '$lib/daydream/format';
  import { leadReason, rankWaiting } from '$lib/daydream/think/lead';
  import { stepHref } from '$lib/daydream/proposals/proposal';
  import { passAsk } from '$lib/nav/go';
  import type { FeedNote } from '$lib/daydream/think/notes';
  import type { Reason } from '$lib/daydream/reasons';
  import type { Bucket, Stage } from '$lib/daydream/think/explain';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  type Filter = Bucket | 'all';
  let filter = $state<Filter>('decide');
  /** Answered on this visit: kept in the view they were answered in. */
  const recent = new SvelteSet<string>();
  /** The last note answered at the top, said above the one that took its place. */
  let leadAnswered = $state<string | null>(null);
  const PAGE = 11;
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
  const lead = $derived(waiting.find((n) => n.bucket === 'decide' && !n.stale && !recent.has(n.id)) ?? null);
  /** With the engine now, or next: beside the first tile. */
  const thinking = $derived(data.notes.filter((n) => shapeOf(n) === 'thinking').slice(0, 2));
  /** The next best notes, so that four tiles stand beside the first one whatever else there is. */
  const beside = $derived(lead ? waiting.filter((n) => n.id !== lead.id && n.id !== leadAnswered && !n.stale && shapeOf(n) !== 'thinking').slice(0, Math.max(0, 4 - thinking.length - (data.tracker ? 1 : 0) - (looked ? 1 : 0))) : []);
  const said = $derived(leadAnswered && leadAnswered !== lead?.id ? (data.notes.find((n) => n.id === leadAnswered) ?? null) : null);
  const list = $derived(
    (filter === 'decide' ? waiting : data.notes.filter((n) => !n.living && (filter === 'all' || n.bucket === filter || recent.has(n.id)))).filter(
      (n) => n.id !== lead?.id && n.id !== said?.id && ![...thinking, ...beside].some((t) => t.id === n.id),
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
    leadAnswered = null;
    showing = PAGE;
    order = rank();
  }

  // ── What is open over the page ────────────────────────────────────────────
  //
  // Kept here and not read off the address: a shallow address is not seen by
  // `page.url`, and an answer given in the panel reloads the page's data.
  let open = $state<string | null>(untrack(() => linked?.id ?? null));
  let usage = $state(false);
  /** The open note is one this page put in the address, so Back closes it. */
  let pushed = false;
  const shown = $derived(open ? (data.notes.find((n) => n.id === open) ?? null) : null);
  function show(id: string) {
    if (pushed) return void (open = id);
    open = id;
    pushed = true;
    pushState(`/jkai/daydreams?note=${encodeURIComponent(id)}`, {});
  }
  function close() {
    if (pushed) return history.back();
    open = null;
    if (data.focus || data.commissionFocus) void goto('/jkai/daydreams', { noScroll: true, keepFocus: true, replaceState: true });
  }
  function moved() {
    pushed = false;
    open = new URL(location.href).searchParams.get('note');
  }

  // A link followed while already here, or a double-check just prepared.
  $effect(() => {
    const id = linked?.id;
    const cid = data.commissionFocus;
    const focus = data.focus;
    untrack(() => {
      if (!id || !(cid || focus)) return;
      open = id;
      pushed = false;
      // Instantly: a smooth scroll is cancelled by the navigation's own scroll handling and lands short.
      if (cid) void tick().then(() => requestAnimationFrame(() => document.getElementById(`commission-${cid}`)?.scrollIntoView({ block: 'start' })));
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
  async function think(n: FeedNote) {
    recent.add(n.id); // It stays where he pressed it.
    if (await act({ action: 'think_through', thoughtId: n.id }, `${n.id}:think`)) say('It will think this through and tell you when it has something.');
  }
  async function stop(n: FeedNote) {
    if (await act({ action: 'stop_thinking', thoughtId: n.id }, `${n.id}:stop`)) say('Stopped. The note is as it was.');
  }
  async function step(n: FeedNote, index: number) {
    const t = n.thinking;
    const s = t?.proposal?.steps[index];
    if (!s || !t?.threadId) return;
    if (!(await act({ action: 'take_step', thoughtId: n.id, step: index }, `${n.id}:step`))) return;
    // jkai sends it on arrival only with the pass this press writes.
    passAsk(s.text);
    window.location.assign(stepHref(t.threadId, s.text));
  }
  async function solve(n: FeedNote) {
    busy = `${n.id}:solve`;
    recent.add(n.id);
    actionError = await pressSolution(n, 'solve');
    if (!actionError) await invalidateAll();
    busy = null;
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

{#snippet tile(n: FeedNote, big: boolean)}
  <NoteTile
    {n}
    {big}
    {busy}
    reason={big ? leadReason(n, data.notes) : null}
    fresh={recent.has(n.id)}
    onopen={() => show(n.id)}
    onrate={(v) => rate(n, v)}
    onreason={(r) => giveReason(n, r)}
    onthink={() => think(n)}
    onstop={() => stop(n)}
    onstep={(i) => step(n, i)}
    onsolve={() => solve(n)}
    onfile={() => fileStale(n)}
  />
{/snippet}

<svelte:window onpopstate={moved} />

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
    {/if}
    <div class="board sr-grid" data-kind="tiles">
      {#if lead}{@render tile(lead, true)}
      {:else if !data.loadError}
        <div class="clear" data-ground="cream">
          <h2>{said ? 'That was the last one.' : 'Nothing to answer.'}</h2>
          {#if data.strip}<p>The next look is at this: {data.strip.next.question}</p>{/if}
        </div>
      {/if}

      {#if data.tracker}
        <section class="own" aria-label="What daydream uses">
          <Pace tracker={data.tracker} on={data.enabled} compact />
          <p class="links"><button type="button" class="link" onclick={() => (usage = true)}>The figures, and how much it thinks through</button></p>
        </section>
      {/if}

      {#if looked}
        {@const kept = looked.things.filter((t) => t.came === 'note').length}
        <a class="own look" href="/jkai/daydreams/working">
          <span class="when">The last look, {ago(looked.at)}</span>
          <strong>{looked.things.length} weighed, {kept || 'none'} kept</strong>
          <Skyline things={looked.things} />
        </a>
      {/if}

      {#each [...thinking, ...beside] as n (n.id)}{@render tile(n, false)}{/each}
    </div>
  </div>
</section>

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

      {#if list.length || (living && living.id !== lead?.id)}
        <div class="board notes sr-grid" data-kind="tiles">
          {#if living && living.id !== lead?.id && (filter === 'decide' || filter === 'all')}{@render tile(living, false)}{/if}
          {#each list.slice(0, showing) as n (n.id)}{@render tile(n, false)}{/each}
        </div>
      {/if}
      {#if !list.length}
        <p class="none">
          {filter === 'decide' ? 'No others are waiting.' : filter === 'motion' ? 'Nothing else is under way. A note being thought through, a double-check you approve, or a build idea you accept shows here until it reports back.' : 'Nothing here yet.'}
        </p>
      {:else if list.length > showing}
        <button type="button" class="btn more" onclick={() => (showing += 24)}>Show {Math.min(24, list.length - showing)} more of {list.length - showing}</button>
      {/if}

      {#if data.letGo.length}
        <details class="gone">
          <summary>{data.letGo.length === 1 ? 'One was' : `${data.letGo.length} were`} thought through this week and dropped</summary>
          <ul>{#each data.letGo as g (g.id)}<li><strong>{g.title}</strong> {g.why} <button type="button" class="link" onclick={() => goto(`/jkai/daydreams?note=${encodeURIComponent(g.id)}`, { noScroll: true })}>See it anyway</button></li>{/each}</ul>
        </details>
      {/if}
    </div>
  </section>
{/if}

{#if data.mulling.length}
  <section class="band" aria-labelledby="mulling">
    <div class="inner">
      <div class="head"><h2 id="mulling">Still turning over</h2></div>
      <ul class="mulling">
        {#each data.mulling as m (m.id)}
          <li>
            <a href={m.href}>{m.question}</a>
            <span>{m.looks === 0 ? `From a chat ${ago(m.since)}. Not looked at again yet.` : `Looked at again ${m.looks === 1 ? 'once' : `${m.looks} times`}${m.found ? `, and ${m.found === 1 ? 'one better idea is' : `${m.found} better ideas are`} in the chat` : ''}.`}</span>
          </li>
        {/each}
      </ul>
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
      <div class="board notes sr-grid" data-kind="tiles">{#each data.outcomes as o (o.key)}<OutcomeTile {o} onnote={(id) => (data.notes.some((n) => n.id === id) ? show(id) : void goto(`/jkai/daydreams?note=${encodeURIComponent(id)}`, { noScroll: true }))} />{/each}</div>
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

{#if shown}
  {@const n = shown}
  <DrillPanel label={n.title} kicker={tileOf(n).label} tone="action" onclose={close}>
    {#if actionError}<p class="err" role="alert">{actionError}</p>{/if}
    {#if n.thinking?.state === 'ready'}
      <ProposalView title={n.title} t={n.thinking} busy={!!busy} onstep={(i) => step(n, i)} />
      <div class="answer"><NoteAnswer {n} {busy} fresh onrate={(v) => rate(n, v)} onreason={(r) => giveReason(n, r)} /></div>
      <details class="more-on" open={!!data.commissionFocus}><summary>Check it, correct it, or add a note</summary>{@render card(n)}</details>
    {:else}
      {#if n.thinking?.state === 'thinking' || n.thinking?.state === 'asked'}
        <div class="think" data-ground="pale">
          <p><strong>{tileOf(n).label}</strong></p>
          {#if n.thinking.steps.length}<ol>{#each n.thinking.steps as s, i (i)}<li data-s={s.status}>{s.title}</li>{/each}</ol>{/if}
          <button type="button" class="btn sm" disabled={!!busy} onclick={() => stop(n)}>Stop</button>
        </div>
      {:else}
        <div class="think" data-ground="pale">
          {#if n.thinking}<p><strong>{n.thinking.state === 'leave' ? 'Thought through, and best left.' : 'It tried to think this through and could not finish.'}</strong> {n.thinking.why}</p>
          {:else}<p><strong>This has been spotted, not thought through.</strong> jkai can look into it properly and come back with what to do.</p>{/if}
          <button type="button" class={n.thinking?.state === 'leave' ? 'btn sm' : 'cta sm'} disabled={!!busy} onclick={() => think(n)}>{n.thinking ? 'Think it through again' : 'Think it through'}</button>
        </div>
      {/if}
      {@render card(n)}
    {/if}
  </DrillPanel>
{/if}
{#if usage && data.tracker}
  <DrillPanel label="What daydream uses" onclose={() => (usage = false)}>
    <Pace tracker={data.tracker} on={data.enabled} />
    <p class="links"><a href="/jkai/daydreams/schedule">See the day, and what else sets a look off</a></p>
  </DrillPanel>
{/if}

{#if toast}<div class="toast" role="status">{toast}</div>{/if}

<style>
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
  .board {
    --layout-tile-min: 280px;
    grid-auto-flow: dense;
  }
  .notes {
    margin-top: 14px;
  }
  .clear,
  .own {
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 16px 18px;
  }
  .clear {
    grid-column: span 2;
  }
  .own:not(.look) {
    background: var(--surface-card);
  }
  .own .link {
    text-align: left;
  }
  .own .links {
    margin-top: auto;
    padding-top: 10px;
  }
  .links {
    margin: 12px 0 0;
  }
  .look {
    --sky-u: 0.9px;
    background: var(--c-paper);
    color: var(--c-ink);
    justify-content: space-between;
    gap: 8px;
    text-decoration: none;
    overflow: hidden;
  }
  .look:is(:hover, :focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .look .when {
    font-size: var(--fs-label);
    font-weight: 700;
  }
  .look strong {
    font: var(--font-display-weight) var(--fs-display-xs) / 1.14 var(--font-display);
    letter-spacing: var(--tracking-display);
  }
  .gone {
    margin-top: 16px;
  }
  .gone summary,
  .more-on summary {
    font-weight: 600;
    cursor: pointer;
  }
  .mulling {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .mulling li {
    display: grid;
    gap: 4px;
    padding: 12px 0;
    border-top: 1px solid var(--line);
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .mulling a {
    color: inherit;
    font-weight: 600;
  }
  .mulling span {
    color: var(--muted);
  }
  .gone ul {
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
  }
  .gone li {
    padding: 8px 0;
    border-top: 1px solid var(--line);
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .answer {
    margin: 24px 0;
    padding-top: 16px;
    border-top: 1px solid var(--line-strong);
  }
  .more-on[open] summary {
    margin-bottom: 14px;
  }
  .think {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 20px;
    margin-bottom: 14px;
    padding: 12px 16px;
  }
  .think p {
    flex: 1 1 260px;
    margin: 0;
    line-height: 1.5;
  }
  .think ol {
    flex: 1 1 100%;
    margin: 0;
    padding-left: 1.3em;
    line-height: 1.6;
  }
  .think li[data-s='done'] {
    text-decoration: line-through;
  }
  .think li[data-s='doing'] {
    font-weight: 700;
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
  @media (max-width: 700px) {
    .clear {
      grid-column: auto;
    }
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
