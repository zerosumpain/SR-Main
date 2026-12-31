<script lang="ts">
  // One trip (28 Dec 2026). The Line runs down the left: a sentence, the whole
  // trip, each day in its own colour, then what to book, to decide and what the
  // planner knows. It is the only navigation. Beside it is ONE thing at a time:
  // the overview (the next step, the map, a few coloured tiles), a day (a
  // poster, its map and its four parts), or one of those three lists. It used
  // to be ten sections in a column with the days as a row of small labels half
  // way down, and suggestions in a rail away from the day they were for.
  //
  // Every edit changes a constraint; the server re-plans; the page reloads its
  // data. Suggestions appear in the part of the day they belong to. The planner
  // is a drawer on every view.
  import { postAsJob } from '$lib/trips/job-client';
  import { api } from '$lib/trips/decisions-client';
  import { DecisionDesk } from '$lib/trips/decisions-desk.svelte';
  import { affectedDates, affectedStops, changeLines, ghostDays, groupProposals, mapDayOf, mergeProposals } from '$lib/trips/decisions-view';
  import type { PlanDiff, Proposal, Question } from '$lib/trips/decisions';
  import type { PlanOption } from '$lib/trips/options';
  import { invalidateAll, pushState } from '$app/navigation';
  import { tick, untrack } from 'svelte';
  import TripDetails from '$lib/components/trips/TripDetails.svelte';
  import { changedStops, groupDay } from '$lib/trips/stages';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import GoesWith from '$lib/components/things/GoesWith.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import TripMap, { type MapDay } from '$lib/components/trips/TripMap.svelte';
  import { dayLabel } from '$lib/trips/changes';
  import type { PlannedDay, Wish } from '$lib/trips/model';
  import RouteSketch from '$lib/components/trips/notes/RouteSketch.svelte';
  import { dateSpan, tripName, whenFrom } from '$lib/components/trips/notes/notes';
  import TripLine from '$lib/components/trips/line/TripLine.svelte';
  import { dayStops, lineSentence, readView, steps, viewHref, type View } from '$lib/components/trips/line/trip-line';
  import Bookings from '$lib/components/trips/studio/Bookings.svelte';
  import ChangeToast from '$lib/components/trips/studio/ChangeToast.svelte';
  import DayOffer from '$lib/components/trips/studio/DayOffer.svelte';
  import DayPart from '$lib/components/trips/studio/DayPart.svelte';
  import DayView from '$lib/components/trips/studio/DayView.svelte';
  import Decide from '$lib/components/trips/studio/Decide.svelte';
  import Knows from '$lib/components/trips/studio/Knows.svelte';
  import NextStep from '$lib/components/trips/studio/NextStep.svelte';
  import Planner from '$lib/components/trips/studio/Planner.svelte';
  import Plans from '$lib/components/trips/studio/Plans.svelte';
  import Tile from '$lib/components/trips/studio/Tile.svelte';

  let { data } = $props();

  const trip = $derived(data.trip);
  const base = $derived(`/api/trips/${data.trip.id}`);

  // ── Calls: every edit changes a constraint; the server re-plans; the page reloads ──
  let busy = $state(false);
  let notice = $state<string | null>(null);
  let problem = $state<string | null>(null);

  async function call(method: string, url: string, body?: unknown, done?: string): Promise<Record<string, unknown> | null> {
    busy = true;
    problem = null;
    notice = null;
    const before = data.plan?.plan ?? null;
    try {
      const res = await fetch(url, {
        method,
        headers: body === undefined ? {} : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const out = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        problem = String(out.error ?? out.message ?? `That did not work (${res.status}).`);
        return null;
      }
      if (typeof out.warning === 'string') problem = out.warning;
      else if (done && !out.replanned) notice = done;
      await reloadAndHighlight(before);
      // v8: a direct edit shows What changed, with Undo, like every other change.
      if (out.replanned && typeof out.planVersion === 'number') {
        desk.showChange(done ? `Changed directly: ${done.replace(/\.$/, '').toLowerCase()}` : 'Changed directly', { planVersion: out.planVersion, changes: data.versions[0]?.changes ?? [] });
      }
      return out;
    } catch {
      problem = 'The site did not answer. Try again.';
      return null;
    } finally {
      busy = false;
    }
  }

  // ── Dates and small formatters ──
  const loadOf = (d: string) => (data.trip.dayLoads ?? {})[d] ?? 'normal';
  const dates = $derived.by(() => {
    const out: string[] = [];
    const [y, m, d] = trip.startDate.split('-').map(Number);
    for (let t = Date.UTC(y, m - 1, d); ; t += 86_400_000) {
      const iso = new Date(t).toISOString().slice(0, 10);
      if (iso > trip.endDate || out.length > 40) break;
      out.push(iso);
    }
    return out;
  });
  // ── The conversation (v2): the planner is the editor; the forms below are a view ──
  let draft = $state('');
  let sending = $state(false);
  let pending = $state<string | null>(null);
  let quick = $state<string[]>([]);

  // ── What is beside the Line; its address is `?day=` or `?view=` ──
  let view = $state<View>(untrack(() => data.initialView));
  let mainEl = $state<HTMLElement | null>(null);
  function show(v: View) {
    view = v;
    if (!v.match(/^\d/) || previewing?.scope.date !== v) previewId = null;
  }
  /** Go to a view: its address, the top of it, and its heading for a screen reader. */
  function go(v: View) {
    show(v);
    pushState(viewHref(v), {});
    void tick().then(() => {
      const top = (mainEl?.getBoundingClientRect().top ?? 0) < 0 || window.innerWidth <= 980;
      if (top) mainEl?.scrollIntoView({ block: 'start' });
      document.getElementById('view-h')?.focus({ preventScroll: true });
    });
  }
  /** Back and forward: the address already says where. */
  const onBack = () => show(readView(new URLSearchParams(location.search), dates));

  // Changed items glow briefly after a reply.
  let highlight = $state<Set<string>>(new Set());
  let talkOpen = $state(false);
  /** Hand the planner a question, for the person to finish and send. */
  function ask(text: string) {
    if (text) draft = text;
    talkOpen = true;
  }

  // v8: what the last turn brought back — proposals and questions as cards in
  // the thread (the legacy `options`, never shown before, as cards when a turn
  // has no proposals).
  type TurnOut = {
    quickReplies?: string[];
    changes?: string[];
    planVersion?: number | null;
    proposals?: Proposal[];
    questions?: Question[];
    options?: PlanOption[];
    diff?: PlanDiff | null;
    undo?: { toVersion: number } | null;
  };
  let turn = $state<{ proposals: Proposal[]; questions: Question[] }>({ proposals: [], questions: [] });

  /** Reload the page's data and briefly highlight what the change moved. */
  async function reloadAndHighlight(before = data.plan?.plan ?? null) {
    await invalidateAll();
    if (!data.plan) return;
    highlight = changedStops(before, data.plan.plan);
    setTimeout(() => (highlight = new Set()), 4000);
  }

  // ── v8: decisions ──
  const desk = new DecisionDesk(() => base, {
    reload: async () => {
      const was = data.plan?.version ?? null;
      await reloadAndHighlight();
      const now = data.plan?.version ?? null;
      return now !== null && now !== was ? { planVersion: now, changes: data.versions[0]?.changes ?? [] } : undefined;
    },
    tell: ask,
  });
  const proposals = $derived(mergeProposals(data.decisions.proposals, desk.local, desk.gone));
  const grouped = $derived(groupProposals(proposals));
  const questions = $derived(data.decisions.questions.filter((q) => !desk.goneQuestions.has(q.id)));
  const turnProposals = $derived(turn.proposals.filter((p) => !desk.gone.has(p.id) && !desk.gone.has(`group:${p.groupId}`)));
  const turnGroups = $derived.by(() => {
    const g = groupProposals(turnProposals);
    return g.shapes.length ? [{ groupId: 'turn-shapes', kind: 'shape' as const, heading: 'Ways to do the trip', proposals: g.shapes }, ...g.groups] : g.groups;
  });
  const turnQuestions = $derived(turn.questions.filter((q) => !desk.goneQuestions.has(q.id)));
  const travellers = $derived(
    (data.profile?.travellers ?? []).map((t) => ({ name: t.name, age: t.age ?? null, personId: t.personId ?? null })),
  );

  // Cards the last reply brought sit in the thread while it is open, never in two places at once.
  const inThread = $derived(new Set(talkOpen ? [...turnProposals.map((p) => p.id), ...turnQuestions.map((q) => q.id)] : []));
  const openQuestions = $derived(questions.filter((q) => !inThread.has(q.id)));
  const scopeOf = (g: { proposals: Proposal[] }) => g.proposals[0].scope;
  // Not those for a day the trip no longer has.
  const openGroups = $derived(grouped.groups.map((g) => ({ ...g, proposals: g.proposals.filter((p) => !inThread.has(p.id)) })).filter((g) => g.proposals.length && (!scopeOf(g).date || dates.includes(scopeOf(g).date!))));
  /** Each group belongs to a part of a day, a day, or the whole trip. */
  const partGroups = (date: string, stage: string) => openGroups.filter((g) => scopeOf(g).date === date && scopeOf(g).stage === stage);
  const dayGroups = (date: string) => openGroups.filter((g) => scopeOf(g).date === date && !scopeOf(g).stage);
  const tripGroups = $derived(openGroups.filter((g) => !scopeOf(g).date && g.kind === 'day'));

  // Preview: the proposal drawn as a ghost on the map, its days and stops marked.
  let previewId = $state<string | null>(null);
  const previewing = $derived(previewId ? (proposals.find((p) => p.id === previewId) ?? turnProposals.find((p) => p.id === previewId) ?? null) : null);
  const ghost = $derived(previewing ? ghostDays(previewing) : []);
  const markedStops = $derived(previewing ? affectedStops(previewing) : new Set<string>());
    function preview(p: Proposal | null) {
    previewId = p?.id ?? null;
    if (!p || !plan) return;
    talkOpen = false; // it would hide the map
    const days = affectedDates(p).filter((d) => plan.days.some((x) => x.date === d));
    const to = days.length === 1 ? days[0] : 'trip';
    if (view !== to) {
      view = to;
      pushState(viewHref(to), {});
    }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    void tick().then(() => document.getElementById('trip-map')?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }));
  }

  // A choice made in the planner's drawer: close it, so what changed is what you see next.
  let seenChange = 0;
  $effect(() => {
    const c = desk.change;
    if (!c || c.id === seenChange) return;
    seenChange = c.id;
    if (c.quiet) return;
    untrack(() => {
      talkOpen = false;
    });
  });

  // Another trip in the same page (a client-side navigation reuses it): start clean.
  let shownTrip = '';
  $effect(() => {
    const id = data.trip.id;
    if (id === shownTrip) return;
    const first = !shownTrip;
    shownTrip = id;
    if (first) return;
    untrack(() => {
      desk.reset();
      previewId = null;
      view = data.initialView;
      turn = { proposals: [], questions: [] };
      quick = [];
    });
  });

  // While the research is still running, look again every so often; reload once it is done.
  $effect(() => {
    if (data.decisions.pack.status !== 'building') return;
    const url = `${base}/decisions`;
    const t = setInterval(async () => {
      const r = await api<{ pack?: { status?: string } }>('GET', url);
      if (!r.ok || r.body.pack?.status !== 'building') {
        clearInterval(t);
        await invalidateAll();
      }
    }, 10_000);
    return () => clearInterval(t);
  });

  async function send(text: string) {
    const t = text.trim();
    if (!t || sending) return;
    const before = data.plan?.plan ?? null;
    sending = true;
    pending = t;
    draft = '';
    quick = [];
    problem = null;
    turn = { proposals: [], questions: [] };
    try {
      // v6: as a job, polled, so a long turn is not cut off by a proxy timeout.
      const { ok, body: out } = await postAsJob<TurnOut>(`${base}/converse`, { text: t });
      if (!ok) {
        problem = out.error ?? 'The planner did not answer.';
        draft = t;
      } else {
        quick = out.quickReplies ?? [];
        const ps = Array.isArray(out.proposals) ? out.proposals : [];
        const options = !ps.length && Array.isArray(out.options) ? desk.optionCards(out.options) : [];
        turn = { proposals: [...ps, ...options], questions: Array.isArray(out.questions) ? out.questions : [] };
        // Shown in the rail without taking focus: the person is still in the conversation.
        if (changeLines(out.changes).length || out.diff?.changes?.length) desk.showChange('The planner changed the plan', out, { quiet: true });
      }
      await reloadAndHighlight(before);
    } catch {
      problem = 'The site did not answer. Try again.';
      draft = t;
    } finally {
      sending = false;
      pending = null;
    }
  }

  const suggestions = $derived(data.wishes.filter((w) => w.suggested));
  const patchWish = (w: Wish, patch: Record<string, unknown>, done = 'Saved.') => call('PATCH', `${base}/wishes/${w.id}`, patch, done);

  // ── The plan ──
  const plan = $derived(data.plan?.plan ?? null);
  const titleOf = $derived(Object.fromEntries(data.wishes.map((w) => [w.id, w.title])));
  const mapDays = $derived.by((): MapDay[] => (plan ? plan.days.map(mapDayOf) : []));
  const mapSuggestions = $derived(suggestions.filter((w) => w.place).map((w) => ({ title: w.title, location: w.place!.location })));

  let live = $state<Record<string, number | null>>({});
  let liveNote = $state<Record<string, string>>({});
  async function liveDrive(day: PlannedDay) {
    liveNote[day.date] = 'Asking…';
    const res = await fetch(`${base}/live?date=${day.date}`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.available) {
      liveNote[day.date] = 'Live drive times unavailable (no Mapbox token on this server).';
      return;
    }
    for (const l of body.legs as Array<{ fromStopId: string; toStopId: string; liveMin: number | null }>) {
      live[`${day.date}|${l.fromStopId}|${l.toStopId}`] = l.liveMin;
    }
    liveNote[day.date] = `Live, ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} — shown only, never saved.`;
  }

  // ── The Line, the next step and the tiles ──
  const name = $derived(tripName(trip));
  const place = $derived(trip.destination.split(',')[0]?.trim() || trip.destination);
  const span = $derived(dateSpan(trip.startDate, trip.endDate));
  const openAhead = $derived(data.ideas.open);
  const stops = $derived(plan ? dayStops(plan.days, openAhead, data.today) : []);
  const openParts = $derived(openAhead.filter((o) => !o.meal).length);
  const firstOpen = $derived(stops.find((s) => s.open && !s.gone) ?? null);
  const toBook = $derived(data.checklist.filter((c) => c.status !== 'booked'));
  const toCheck = $derived(data.decisions.brief.assumed);
  const toDecide = $derived(openQuestions.length + openGroups.length + (grouped.shapes.length ? 1 : 0));
  const todo = $derived(steps({ travellers: travellers.length, stays: data.stays.length, hasPlan: !!plan?.days.some((d) => d.stops.some((s) => s.kind === 'wish')), shapes: grouped.shapes.length, openParts, toBook: toBook.length }));
  const stayName = (id: string | null) => (id ? (data.stays.find((s) => s.id === id)?.name ?? null) : null);
  // What they did before, leaving out what is already listed as a like or a need.
  const history = $derived((data.profile?.history ?? []).filter((h) => !data.decisions.brief.items.some((i) => h.includes(i.label))));
  const day = $derived(plan?.days.find((d) => d.date === view) ?? null);
  const dayStop = $derived(stops.find((s) => s.date === view) ?? null);
  const out = $derived(data.transport.find((t) => t.direction === 'outbound') ?? null);
  const drives = $derived(!!day?.legs.some((l) => l.mode === 'drive' || l.mode === 'taxi'));
  const over = $derived(trip.endDate < data.today);
  const link = (v: View) => ({ href: viewHref(v), onclick: (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(v); } });
</script>

<svelte:window onpopstate={onBack} />

<svelte:head><title>{name.name} — Trips</title></svelte:head>

{#snippet map_(focus: string | null)}
  <div id="trip-map">
    <TripMap days={mapDays} suggestions={focus ? [] : mapSuggestions} {focus} ghost={focus ? ghost.filter((g) => !g.date || g.date === focus) : ghost}>
      {#snippet fallback()}<RouteSketch days={mapDays} {focus} ghost={focus ? ghost.filter((g) => !g.date || g.date === focus) : ghost} />{/snippet}
    </TripMap>
  </div>
{/snippet}

{#snippet whole(groups: typeof openGroups)}
  {#each groups as g (g.groupId)}
    {#each g.proposals as p (p.id)}<DayOffer {p} {desk} previewing={previewId === p.id} onPreview={preview} />{/each}
  {/each}
{/snippet}

<PageFrame type="workbench" path="/trips/{trip.id}" footer={['strangeramblings.com/trips', 'Plans are checked against opening times and the walks between', 'The owner only']}>
{#snippet head()}
  <TitleBand kicker="Trips" title={[name.name]} strap="{span}, {whenFrom(trip.startDate, trip.endDate, data.today)}" />
{/snippet}

<section class="band trip-band">
  <div class="inner studio sr-grid" data-kind="split" data-ratio="rail" class:inside={view !== 'trip'}>
    <div class="rail">
      <TripLine sentence={lineSentence(place, stops)} when={span} {stops} {view} onGo={go} toBook={toBook.length} {toDecide} {toCheck} />
    </div>

    <div class="main" bind:this={mainEl}>
      {#if problem && !talkOpen}<p class="say error" role="alert">{problem}</p>{/if}
      {#if notice}<p class="say" role="status">{notice}</p>{/if}
      {#if desk.problem?.where === 'plan'}<p class="say error" role="alert">{desk.problem.text}</p>{/if}
      {#if previewing}
        <div class="say preview" role="status">
          <p><strong>Previewing: {previewing.title}.</strong> The dashed line shows how it would go. Nothing has changed yet.</p>
          <button class="btn sm" type="button" disabled={!!desk.busy} onclick={() => { const p = previewing; if (p) void desk.accept(p).then((ok) => ok && (previewId = null)); }}>Use this</button>
          <button class="dx-link" type="button" onclick={() => (previewId = null)}>Stop preview</button>
        </div>
      {/if}

      {#if day && dayStop && plan}
        <DayView {day} stop={dayStop} {stops} days={plan.days} load={loadOf(day.date)} from={stayName(day.stayId)} {desk} onGo={go} groups={groupDay(day)}>
          {#snippet map()}{@render map_(day.date)}{/snippet}
          {#snippet extra()}
            {@render whole(dayGroups(day.date))}
            {#if drives}<p class="say quiet"><button class="dx-link" type="button" onclick={() => liveDrive(day)}>Drive times now</button> {liveNote[day.date] ?? ''}</p>{/if}
          {/snippet}
          {#snippet part(g)}
            <DayPart
              stage={g.stage}
              date={day.date}
              items={g.items}
              open={openAhead.find((o) => o.date === day.date && o.stage === g.stage) ?? null}
              groups={partGroups(day.date, g.stage)}
              wishes={data.wishes}
              photos={data.ideas.photos}
              {dates}
              {desk}
              {busy}
              {base}
              {highlight}
              marked={markedStops}
              {live}
              gone={dayStop.gone}
              empty={!!day && !day.stops.some((s) => s.kind === 'wish')}
              {previewId}
              onPreview={preview}
              onPatch={patchWish}
              onAdded={() => reloadAndHighlight()}
            />
          {/snippet}
        </DayView>
      {:else if view === 'book'}
        <h2 id="view-h" class="view-h" tabindex="-1">Travel and bookings</h2>
        <Bookings checklist={data.checklist} transport={data.transport} {dates} {base} {busy} {call} onAsk={ask} />
      {:else if view === 'decide'}
        <h2 id="view-h" class="view-h" tabindex="-1">To decide</h2>
        {#if grouped.shapes.length}
          <Plans plans={grouped.shapes} {desk} {previewId} onPreview={preview} />
        {/if}
        <Decide questions={openQuestions} answered={data.decisions.answered} groups={openGroups} pack={data.decisions.pack} {desk} today={data.today} {previewId} onPreview={preview} placesHref="/trips/{trip.id}/places" versions={data.versions} questionPushes={data.questionPushes} />
      {:else if view === 'know'}
        <h2 id="view-h" class="view-h" tabindex="-1">What it knows</h2>
        <Knows brief={data.decisions.brief} {trip} stays={data.stays} {travellers} family={data.family} {desk} {history} gatheredAt={data.profile?.gatheredAt ?? null} {busy} onGather={() => call('POST', `${base}/profile`, undefined, 'Looked again.')} />
        <details class="by-hand">
          <summary>Edit everything by hand</summary>
          <p><button class="btn sm" type="button" disabled={busy} onclick={() => call('POST', `${base}/plan`, undefined, 'Plan checked.')}>{busy ? 'Working…' : 'Work out the times again'}</button></p>
          <TripDetails {trip} stays={data.stays} wishes={data.wishes} guide={data.guide} events={data.events} {dates} {busy} {call} {base} hasPlan={!!data.plan} />
        </details>
      {:else}
        <h2 id="view-h" class="dx-vh" tabindex="-1">The whole trip</h2>
        <div class="lead sr-grid" data-kind="split" data-ratio="even" class:alone={!mapDays.some((d) => d.stops.length)}>
          {#if !over}
            <NextStep steps={todo} {desk} family={data.family} startDate={trip.startDate} endDate={trip.endDate} {openParts} {firstOpen} book={toBook[0] ?? null} building={data.decisions.pack.status === 'building'} onGo={go} onAsk={ask} />
          {/if}
          {#if mapDays.some((d) => d.stops.length)}<div class="map">{@render map_(null)}</div>{/if}
        </div>

        {#if grouped.shapes.length}
          <Plans plans={grouped.shapes} {desk} {previewId} onPreview={preview} />
        {/if}
        {@render whole(tripGroups)}

        {#each over ? [] : data.ideas.mismatches as m (m.key)}
          <div class="say">
            <p>{m.text}</p>
            <button class="btn sm" type="button" disabled={!!desk.busy} onclick={() => desk.patchBrief({ field: 'pace', pace: m.pace }, `${m.action}: a relaxed pace`)}>{desk.busy === 'brief' ? 'Working…' : m.action}</button>
          </div>
        {/each}

        <div class="tiles sr-grid" data-kind="tiles">
          <Tile ground="petrol" label="Getting there" title={out ? `${out.from.name} to ${out.to.name}` : 'No journey yet'} line={out ? `${dayLabel(out.departDate)}` : 'Add your flights or trains'} {...link('book')} />
          <Tile ground="pale" label="To book" title={toBook.length ? toBook[0].title : 'Nothing to book'} line={toBook.length > 1 ? `and ${toBook.length - 1} more` : null} {...link('book')} />
          <Tile ground="olive" label="Staying" title={data.stays[0]?.name ?? 'Nowhere yet'} line={data.stays.length > 1 ? `and ${data.stays.length - 1} more` : null} {...link('know')} />
          <Tile ground="sky" label="Places it found" title={data.decisions.pack.counts.places ? `${data.decisions.pack.counts.places} places` : 'None yet'} line="Browse them all" href="/trips/{trip.id}/places" />
        </div>

        {#if plan && (plan.warnings.length || plan.dropped.length)}
          <details class="know">
            <summary>Worth knowing ({plan.warnings.length + plan.dropped.length})</summary>
            <ul>
              {#each plan.warnings as wn, wi (wi)}<li>{wn}</li>{/each}
              {#each plan.dropped as d (d.wishId)}<li><strong>{titleOf[d.wishId] ?? 'A place'}</strong> did not fit: {d.reason}</li>{/each}
            </ul>
          </details>
        {/if}
      {/if}
    </div>
  </div>
</section>

<GoesWith of="trip:{trip.id}" />

{#if desk.change && !talkOpen}<ChangeToast card={desk.change} {desk} onMore={() => go('decide')} />{/if}
<Planner bind:open={talkOpen} bind:draft messages={data.messages} {pending} {sending} {quick} {turnQuestions} {turnGroups} {desk} today={data.today} {problem} {previewId} onPreview={preview} onSend={(t) => void send(t)} />
</PageFrame>

<style>
  .trip-band {
    padding-top: 24px;
    padding-bottom: 96px;
  }
  .studio {
    --split-aside: 320px;
    gap: 36px;
    align-items: start;
  }
  /* The Line stays in view while a long day scrolls. */
  .rail {
    position: sticky;
    top: calc(var(--site-nav-height, 48px) + 16px);
    max-height: calc(100dvh - var(--site-nav-height, 48px) - 32px);
    overflow-y: auto;
    min-width: 0;
  }
  .main {
    min-width: 0;
    scroll-margin-top: calc(var(--site-nav-height, 48px) + 16px);
  }
  .view-h {
    margin: 0 0 18px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-sm);
    line-height: 1.05;
    letter-spacing: var(--tracking-display);
  }
  .view-h:focus {
    outline: none;
  }
  .lead,
  .tiles {
    gap: var(--tile-gap);
    align-items: stretch;
  }
  .lead {
    margin-bottom: var(--tile-gap);
  }
  .lead.alone {
    grid-template-columns: minmax(0, 1fr);
  }
  .map {
    min-width: 0;
  }
  .tiles {
    --layout-tile-min: 200px;
  }
  .say {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
    margin: 0 0 var(--tile-gap);
    padding: 12px 16px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-card);
    font-size: var(--fs-body-sm);
    line-height: 1.45;
  }
  .say p {
    flex: 1 1 260px;
    margin: 0;
  }
  .error {
    border-color: var(--error);
    color: var(--error);
  }
  .preview {
    border-style: dashed;
  }
  .quiet {
    justify-content: flex-start;
    padding: 0;
    border: 0;
  }
  .by-hand,
  .know {
    margin-top: 28px;
  }
  .by-hand summary,
  .know summary {
    cursor: pointer;
    font-weight: 600;
  }
  .know ul {
    margin: 10px 0 0;
    padding-left: 20px;
    line-height: 1.5;
  }
  @media (max-width: 760px) {
    .tiles {
      --layout-tile-min: 150px;
    }
  }
  @media (max-width: 980px) {
    .studio {
      grid-template-columns: minmax(0, 1fr);
      gap: 20px;
    }
    .rail {
      position: static;
      max-height: none;
      overflow: visible;
    }
    .inside .rail {
      position: sticky;
      top: var(--site-nav-height, 48px);
      z-index: 20;
      margin-inline: calc(var(--gutter) * -1);
      padding: 6px var(--gutter);
      background: var(--bg);
      border-bottom: 1px solid var(--line-strong);
    }
    .main {
      scroll-margin-top: calc(var(--site-nav-height, 48px) + 90px);
    }
  }
</style>
