<script lang="ts">
  /**
   * Starting a trip, one question at a time, down a Line: where, when, who,
   * how. Each answer folds to a line you can change, and the next question
   * opens. What your notes already hold turns up at the end to tick. Then the
   * research runs where you can watch it: a line per stage ("Found 38
   * places"), never a seconds counter. You can leave; it carries on, and the
   * trip opens on its plans when it is done. Cancel really cancels.
   *
   * POST /api/trips { start, async: true } → 202 { job }; the job is polled at
   * /api/trips/jobs/:id (its `stages`); DELETE there cancels. The job's id is
   * kept in this browser only, so coming back to /trips shows it again.
   */
  import { goto } from '$app/navigation';
  import { onMount, tick, untrack } from 'svelte';
  import type { NoteFact } from '$lib/trips/decisions';
  import { api, cancelJob, errorText, jobTripId, watchJob, type JobView } from '$lib/trips/decisions-client';
  import { startProblem, tripStartFrom, type StartForm } from '$lib/trips/decisions-view';
  import { dateSpan } from '$lib/components/trips/notes/notes';
  import JobProgress from '$lib/components/trips/decisions/JobProgress.svelte';

  let { family = [] }: { family?: Array<{ id: string; name: string }> } = $props();

  const KEPT = 'sr-trips-start-job';
  const PACES = [
    { v: 'relaxed', label: 'Relaxed', ground: 'pale', line: 'Late starts, long lunches, room to wander' },
    { v: 'normal', label: 'Normal', ground: 'petrol', line: 'A full day, home for dinner' },
    { v: 'packed', label: 'Packed', ground: 'orange', line: 'Early to late, dinner out' },
  ] as const;

  let f = $state<StartForm>({ destination: '', startDate: '', endDate: '', travellers: [], pace: 'normal', text: '' });
  let problem = $state<string | null>(null);
  let sending = $state(false);

  // ── From your notes: looked up once where, first and last day are set ──
  let notes = $state<NoteFact[]>([]);
  let notesState = $state<'idle' | 'looking' | 'done' | 'failed'>('idle');
  let ticked = $state<Set<string>>(new Set());
  let notesFor = '';
  $effect(() => {
    const d = f.destination.trim();
    const a = f.startDate;
    const b = f.endDate;
    if (!d || !a || !b || b < a) return;
    const key = `${d}|${a}|${b}`;
    const t = setTimeout(() => untrack(() => void lookUp(key, d, a, b)), 700);
    return () => clearTimeout(t);
  });
  async function lookUp(key: string, d: string, a: string, b: string) {
    if (key === notesFor) return;
    notesFor = key;
    notesState = 'looking';
    const q = new URLSearchParams({ destination: d, startDate: a, endDate: b });
    const r = await api<{ notes?: NoteFact[] }>('GET', `/api/trips/notes?${q}`);
    if (key !== notesFor) return; // a newer look-up is on its way
    if (!r.ok) {
      notesState = 'failed';
      notes = [];
      return;
    }
    notes = (r.body.notes ?? []).filter((n) => n && typeof n.id === 'string');
    ticked = new Set(notes.map((n) => n.id));
    notesState = 'done';
  }
  function tick_(id: string) {
    const next = new Set(ticked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    ticked = next;
  }

  // ── Who ──
  let peopleEl = $state<HTMLElement | null>(null);
  function addPerson(p: { name: string; age: number | null; personId: string | null } = { name: '', age: null, personId: null }) {
    f.travellers = [...f.travellers, p];
    if (!p.name) void tick().then(() => (peopleEl?.querySelector(`#gs-name-${f.travellers.length - 1}`) as HTMLInputElement | null)?.focus());
  }

  /** A family member, in or out with one press. */
  function toggle(m: { id: string; name: string }) {
    if (f.travellers.some((p) => p.personId === m.id)) f.travellers = f.travellers.filter((p) => p.personId !== m.id);
    else addPerson({ name: m.name, age: null, personId: m.id });
  }

  // ── One question at a time ──
  const LENGTHS = [
    { days: 3, label: 'A long weekend' },
    { days: 5, label: 'Five days' },
    { days: 7, label: 'A week' },
    { days: 14, label: 'Two weeks' },
  ];
  const plus = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  const long = $derived(f.startDate && f.endDate && f.endDate >= f.startDate ? Math.round((Date.parse(f.endDate) - Date.parse(f.startDate)) / 86_400_000) + 1 : 0);
  let at = $state(0);
  const named = $derived(f.travellers.map((p) => p.name.trim()).filter(Boolean));
  const QUESTIONS = $derived([
    { key: 'where', ask: 'Where to?', ground: 'orange', said: f.destination.trim(), ready: !!f.destination.trim() },
    { key: 'when', ask: 'When?', ground: 'petrol', said: long ? `${dateSpan(f.startDate, f.endDate)}, ${long} ${long === 1 ? 'day' : 'days'}` : '', ready: long > 0 },
    { key: 'who', ask: 'Who is going?', ground: 'olive', said: named.join(', ') || 'Not said yet', ready: true },
    { key: 'how', ask: 'How full should the days be?', ground: 'pale', said: PACES.find((p) => p.v === f.pace)?.label ?? '', ready: true },
  ] as const);
  let formEl = $state<HTMLElement | null>(null);
  function open(i: number) {
    at = i;
    problem = null;
    void tick().then(() => ((formEl?.querySelector('.now input:checked') ?? formEl?.querySelector('.now input, .now button')) as HTMLElement | null)?.focus());
  }
  function onwards() {
    problem = null;
    if (!QUESTIONS[at].ready) problem = at === 0 ? 'Say where you’re going first.' : 'Pick the first and last day.';
    else if (at < QUESTIONS.length - 1) open(at + 1);
  }

  // ── The research, once started ──
  let job = $state<JobView | null>(null);
  let startedHere = false;
  let cancelling = $state(false);
  let watching: { aborted: boolean } | null = null;
  let progressEl = $state<HTMLElement | null>(null);
  const tripId = $derived(job ? jobTripId(job) : null);
  const place = $derived(f.destination.trim() || 'the trip');

  function keep(j: JobView | null) {
    try {
      if (j && j.status === 'running') localStorage.setItem(KEPT, JSON.stringify({ id: j.id, destination: f.destination.trim(), startDate: f.startDate, endDate: f.endDate }));
      else localStorage.removeItem(KEPT);
    } catch {
      /* private window: it still runs, it just will not be shown again here */
    }
  }

  async function watch(j: JobView) {
    watching = { aborted: false };
    const end = await watchJob(j.id, { signal: watching, onUpdate: (u) => (job = u) });
    if (watching.aborted) return;
    job = end;
    keep(null);
    if (end.status === 'done' && startedHere) {
      const id = jobTripId(end);
      if (id) await goto(`/trips/${id}`);
    }
  }

  async function start(e: SubmitEvent) {
    e.preventDefault();
    // Enter in a question goes to the next one; only the last one starts the trip.
    if (at < QUESTIONS.length - 1) return onwards();
    problem = startProblem(f);
    if (problem || sending) return;
    sending = true;
    const r = await api<{ job?: JobView; id?: string }>('POST', '/api/trips', { start: tripStartFrom(f, notes.filter((n) => ticked.has(n.id)).map((n) => n.id)), async: true });
    sending = false;
    if (r.status === 202 && r.body.job) {
      startedHere = true;
      job = r.body.job;
      keep(r.body.job);
      void tick().then(() => progressEl?.focus());
      void watch(r.body.job);
      return;
    }
    if (r.ok && r.body.id) {
      await goto(`/trips/${r.body.id}`);
      return;
    }
    problem = errorText(r, 'Could not start the trip.');
  }

  async function cancel() {
    if (!job || cancelling) return;
    cancelling = true;
    const r = await cancelJob(job.id);
    cancelling = false;
    if (r.ok && r.body.job) job = r.body.job;
    else if (!r.ok) problem = errorText(r, 'Could not stop it just now.');
  }
  function again() {
    watching && (watching.aborted = true);
    job = null;
    problem = null;
    keep(null);
  }

  onMount(() => {
    // A start left running in this browser: show it again and keep watching.
    try {
      const kept = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as { id?: string; destination?: string; startDate?: string; endDate?: string } | null;
      if (kept?.id) {
        f.destination = kept.destination ?? '';
        f.startDate = kept.startDate ?? '';
        f.endDate = kept.endDate ?? '';
        job = { id: kept.id, status: 'running', result: null, error: null, stages: [] };
        void watch(job);
      }
    } catch {
      /* nothing kept */
    }
    return () => watching && (watching.aborted = true);
  });
</script>

{#if job}
  <section class="gs-progress card plain" aria-labelledby="gs-p-h" tabindex="-1" bind:this={progressEl}>
    <p class="dx-k">{job.status === 'running' ? 'Researching' : job.status === 'done' ? 'Ready' : job.status === 'cancelled' ? 'Stopped' : 'Not finished'}</p>
    <h3 id="gs-p-h" class="gs-h">Planning {place}{f.startDate && f.endDate ? `, ${dateSpan(f.startDate, f.endDate)}` : ''}</h3>
    <JobProgress stages={job.stages ?? []} title="What the planner is doing" />
    {#if job.status === 'running'}
      <p class="dx-aside gs-leave">You can leave — it carries on. The trip will be under Coming up, and opens on its plans when it is ready.</p>
      <div class="gs-go">
        {#if tripId}<a class="dx-link" href="/trips/{tripId}">Look at the trip so far</a>{/if}
        <button class="dx-btn small ghost" type="button" disabled={cancelling} onclick={cancel}>{cancelling ? 'Stopping…' : 'Cancel'}</button>
      </div>
    {:else if job.status === 'done'}
      <div class="gs-go">
        {#if tripId}<a class="cta" href="/trips/{tripId}">Open the trip →</a>{/if}
        <button class="dx-link" type="button" onclick={again}>Start another</button>
      </div>
    {:else}
      <p class="dx-err" role="alert">{job.status === 'cancelled' ? 'Stopped. Nothing more will be looked up.' : (job.error ?? 'The planner did not finish.')}</p>
      <div class="gs-go">
        {#if tripId}<a class="dx-link" href="/trips/{tripId}">The trip is saved — open it</a>{/if}
        <button class="dx-link" type="button" onclick={again}>Start again</button>
      </div>
    {/if}
    {#if problem}<p class="dx-err" role="alert">{problem}</p>{/if}
  </section>
{:else}
  <form class="gs" onsubmit={start} aria-label="Start a trip" novalidate bind:this={formEl}>
    <ol>
      {#each QUESTIONS as q, i (q.key)}
        <li class:now={i === at} class:done={i < at} class:last={i === QUESTIONS.length - 1}>
          <span class="mark" data-ground={i <= at ? q.ground : 'ink'} aria-hidden="true">{i + 1}</span>
          {#if i !== at}
            <button class="folded" type="button" disabled={i > at && !QUESTIONS.slice(0, i).every((x) => x.ready)} onclick={() => open(i)}>
              <span class="q">{q.ask}</span>
              {#if i < at}<span class="said">{q.said}</span><span class="chg">Change</span>{/if}
            </button>
          {:else}
            <fieldset>
              <legend>{q.ask}</legend>
              {#if q.key === 'where'}
                <label><span class="dx-vh">Where to</span><input class="text-input big" bind:value={f.destination} placeholder="Rome, or two places: Porto and Lisbon" autocomplete="off" /></label>
              {:else if q.key === 'when'}
                <div class="row">
                  <label>First day <input class="text-input" type="date" bind:value={f.startDate} onchange={() => { if (f.startDate && f.endDate && f.endDate < f.startDate) f.endDate = ''; }} /></label>
                  <label>Last day <input class="text-input" type="date" bind:value={f.endDate} min={f.startDate || undefined} /></label>
                </div>
                <div class="row" role="group" aria-label="How long">
                  {#each LENGTHS as l (l.days)}<button class="btn sm" type="button" disabled={!f.startDate} aria-pressed={long === l.days} onclick={() => (f.endDate = plus(f.startDate, l.days - 1))}>{l.label}</button>{/each}
                </div>
              {:else if q.key === 'who'}
                <div class="row" bind:this={peopleEl}>
                  {#each family as m (m.id)}<button class="btn" type="button" aria-pressed={f.travellers.some((p) => p.personId === m.id)} onclick={() => toggle(m)}>{m.name}</button>{/each}
                  <button class="btn" type="button" onclick={() => addPerson()}>+ Someone else</button>
                  {#each f.travellers as p, pi (pi)}
                    {#if !p.personId}
                      <div class="person">
                        <label>Name <input id="gs-name-{pi}" class="text-input" bind:value={p.name} /></label>
                        <label>Age, if a child <input class="text-input age" type="number" min="0" max="120" inputmode="numeric" value={p.age ?? ''} oninput={(e) => (p.age = e.currentTarget.value === '' ? null : Number(e.currentTarget.value))} /></label>
                        <button class="dx-link danger" type="button" onclick={() => (f.travellers = f.travellers.filter((_, x) => x !== pi))} aria-label="Remove {p.name || 'this traveller'}">Remove</button>
                      </div>
                    {/if}
                  {/each}
                </div>
              {:else}
                <div class="paces sr-grid" data-kind="tiles" data-fit>
                  {#each PACES as pc (pc.v)}
                    <label class="pace" class:on={f.pace === pc.v} data-ground={pc.ground}>
                      <input class="dx-vh" type="radio" name="gs-pace" value={pc.v} bind:group={f.pace} />
                      <strong>{pc.label}</strong><span>{pc.line}</span><em>{f.pace === pc.v ? 'This one' : ''}</em>
                    </label>
                  {/each}
                </div>
                <label><span>Anything it should know? <span class="opt">(optional)</span></span>
                  <textarea class="text-input" rows="2" bind:value={f.text} placeholder="We love food markets, no early starts, the Vatican is a must."></textarea>
                </label>
                {#if notesState !== 'idle'}
                  <div class="found">
                    <p class="k">From your notes</p>
      {#if notesState === 'looking'}
        <p class="dx-note" role="status"><span class="dx-pulse" aria-hidden="true"></span> Looking in your notes…</p>
      {:else if notesState === 'failed'}
        <p class="dx-note">Could not look in your notes just now. The planner will look again as it starts.</p>
      {:else if !notes.length}
        <p class="dx-note">Nothing in your notes about this trip.</p>
      {:else}
        <ul class="gs-notes" role="list">
          {#each notes as n (n.id)}
            <li>
              <label class="gs-note">
                <input type="checkbox" checked={ticked.has(n.id)} onchange={() => tick_(n.id)} />
                <span><strong>{n.label}</strong>{#if n.detail}<span class="dx-aside">{` — ${n.detail}`}</span>{/if}</span>
              </label>
            </li>
          {/each}
        </ul>
        <p class="dx-aside gs-hint">Ticked ones go in as facts, labelled “from your notes”. Untick anything wrong.</p>
      {/if}
                  </div>
                {/if}
              {/if}
              <div class="row go">
                {#if i < QUESTIONS.length - 1}
                  <button class="cta" type="submit" disabled={!q.ready}>Next</button>
                {:else}
                  <button class="cta" type="submit" disabled={sending}>{sending ? 'Starting…' : 'Plan my trip'}</button>
                  <span class="dx-aside">It reads up on the place, then offers you two or three plans.</span>
                {/if}
              </div>
              {#if problem}<p class="dx-err" role="alert">{problem}</p>{/if}
            </fieldset>
          {/if}
        </li>
      {/each}
    </ol>
  </form>
{/if}

<style>
  .gs-progress {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 20px;
  }
  .gs-progress:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .gs-h {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    letter-spacing: var(--tracking-display);
  }
  .gs-go,
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 10px 14px;
  }
  .gs-leave {
    font-size: var(--fs-body-sm);
  }
  ol,
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  ol > li {
    position: relative;
    display: flex;
    gap: 18px;
    padding-bottom: 20px;
  }
  /* The Line: solid behind you, dotted to what is still to say. */
  ol > li::before {
    content: '';
    position: absolute;
    left: 19px;
    top: 40px;
    bottom: 0;
    border-left: 2px dotted var(--line-strong);
  }
  ol > li.done::before {
    border-left-style: solid;
  }
  ol > li.last::before {
    display: none;
  }
  .mark {
    flex: none;
    box-sizing: border-box;
    width: 40px;
    height: 40px;
    display: grid;
    place-items: center;
    border: 1px solid var(--line-strong);
    border-radius: 100px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-body-lg);
  }
  .folded {
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 14px;
    min-height: 40px;
    padding: 7px 0;
    border: 0;
    background: none;
    color: var(--text-primary);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .folded:disabled {
    color: var(--text-muted);
    cursor: default;
  }
  .folded:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .done .q {
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  .said {
    font-weight: 600;
  }
  .chg {
    margin-left: auto;
    font-size: var(--fs-label);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  fieldset {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 16px;
    margin: 0;
    padding: 0 0 8px;
    border: 0;
  }
  legend {
    padding: 0;
    margin-bottom: 14px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-sm);
    line-height: 1.1;
    letter-spacing: var(--tracking-display);
  }
  fieldset label {
    display: grid;
    gap: 5px;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  .big {
    font-size: var(--fs-body-lg);
    padding: 13px 14px;
  }
  .person {
    flex: 1 1 100%;
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 10px 14px;
  }
  .age {
    width: 6em;
  }
  .opt {
    color: var(--text-muted);
  }
  .paces {
    --layout-tile-min: var(--layout-figure-min);
    gap: var(--tile-gap);
  }
  .pace {
    align-content: start;
    min-height: 128px;
    box-sizing: border-box;
    padding: 14px 16px;
    border-radius: var(--radius-card);
    color: var(--p-text);
    cursor: pointer;
  }
  .pace strong {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
  }
  .pace em {
    font-style: normal;
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  /* Picked: a frame inside its own colour, and it says so. */
  .pace.on {
    outline: 3px solid var(--p-text);
    outline-offset: -8px;
  }
  .pace:focus-within {
    outline: 3px dashed var(--p-text);
    outline-offset: -8px;
  }
  .found {
    padding: 14px 16px;
    border: 1px dashed var(--line-strong);
    border-radius: var(--radius-card);
  }
  .k {
    margin: 0 0 6px;
    font-weight: 600;
  }
  .gs-note {
    display: flex;
    gap: 10px;
    align-items: baseline;
    padding: 6px 0;
    color: var(--text-primary);
    cursor: pointer;
  }
  .gs-hint {
    font-size: var(--fs-label);
  }
  .go {
    align-items: center;
  }
  @media (max-width: 760px) {
    ol > li {
      gap: 12px;
    }
  }
</style>
