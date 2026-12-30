<script lang="ts">
  // The engine (2026-12-25): what is on the table, what it was ranked against,
  // and what came of each thing, as a picture that plays and then as lists. The scores are the ones the queue
  // really runs on (`$lib/daydream/rank`); the reasons are the model's own words,
  // and the page says which is which.
  import { onMount } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import Checks from '$lib/components/jkai/daydream/engine/Checks.svelte';
  import Engine from '$lib/components/jkai/daydream/engine/Engine.svelte';
  import LookChart from '$lib/components/jkai/daydream/engine/LookChart.svelte';
  import Paper from '$lib/components/jkai/daydream/engine/Paper.svelte';
  import LoadErrorCard from '$lib/components/jkai/daydream/hub/LoadErrorCard.svelte';
  import { WEIGHT, oddsInWords, thingsOfLook, thingsOfNow, thingsOfQueue } from '$lib/daydream/engine';
  import { ago, clock, stamp } from '$lib/daydream/format';
  import { PASSED_ASK, toolWords, type LookGroup, type LookItem, type LookNow, type Step } from '$lib/daydream/looks';
  import { FAILED_RUN, MARKETING, PART_LABEL, PART_MAX, PART_RULE, SEATS_EACH, partsShown } from '$lib/daydream/rank';
  import type { Subject } from '$lib/daydream/looks.server';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const w = $derived(data.working);
  const parts = $derived(partsShown([...(w?.queue.lines ?? []), ...(w?.looks.flatMap((l) => l.look.items) ?? [])]));
  let polled = $state.raw<{ now: LookNow | null; subjects: Record<string, Subject> } | null>(null);
  const live = $derived(polled ? polled.now : (w?.now ?? null));
  const about = $derived({ ...(w?.subjects ?? {}), ...(polled?.subjects ?? {}) });

  const reads = (steps: Step[]) => [...new Set(steps.filter((s) => !s.failed).map((s) => `${toolWords(s.tool)}${s.asked ? ` (${s.asked})` : ''}`))];

  // ── What the engine is showing ────────────────────────────────────────────
  /** A look he picked, `next` for the top of the queue, or null: what is live, else the last look. */
  let view = $state<number | 'next' | null>(null);
  const weighed = $derived(w?.looks.find((l) => l.look.kind !== 'question') ?? w?.looks[0] ?? null);
  const onShow = $derived(view === 'next' || (view === null && !live && !weighed) ? null : (w?.looks.find((l) => l.id === view) ?? weighed));
  const showing = $derived.by(() => {
    if (!w) return null;
    if (view === null && live) {
      return { key: `live-${live.at}`, mode: 'live' as const, today: london(live.at), things: thingsOfNow(live, about), reads: reads(live.steps), waiting: w.queue.fresh + w.queue.older, when: `Live. It began at ${clock(live.at)}`, below: '' };
    }
    if (!onShow) {
      const lines = w.queue.lines.slice(0, w.queue.seats);
      return lines.length ? { key: `next-${lines.map((l) => l.id).join()}`, mode: 'next' as const, today: london(new Date().toISOString()), things: thingsOfQueue(lines, about), reads: [], waiting: w.queue.fresh + w.queue.older, when: w.next.mail ? `The next look, due about ${clock(w.next.mail)}` : 'The next look', below: missed(w.queue.lines[w.queue.seats]?.score) } : null;
    }
    const l = onShow;
    return { key: `look-${l.id}`, mode: 'look' as const, today: london(l.at), things: thingsOfLook(l.look, about, w.notes), reads: reads(l.look.steps), waiting: l.look.waiting, when: `The look at ${stamp(l.at)}, played again slowly`, below: missed(l.look.missed) };
  });
  const missed = (score: number | null | undefined) => (typeof score === 'number' ? `The best that had to wait scored ${score}.` : '');
  const chart = $derived((w?.looks ?? []).map((l) => ({ id: l.id, at: l.at, kind: l.look.kind, things: thingsOfLook(l.look, about, w?.notes) })).reverse());
  const checks = $derived((w?.looks ?? []).flatMap((l) => (l.look.checks ?? []).map((c) => ({ ...c, at: l.at }))));
  const down = $derived(checks.filter((c) => c.went === 'held').length);
  let top = $state<HTMLElement>();
  function pickLook(id: number) {
    view = id;
    top?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  let listed = $state(8);
  let busy = $state(false);
  let told = $state('');
  let tick = $state(Date.now());

  onMount(() => {
    let here = true;
    let t: ReturnType<typeof setTimeout>;
    const ask = async () => {
      const was = !!live;
      if (!document.hidden) {
        const r = await fetch('/jkai/daydreams/working/now').then((x) => (x.ok ? x.json() : null)).catch(() => null);
        if (!here) return;
        if (r) polled = r;
        tick = Date.now();
        // It has just finished: the queue has moved and there is a look to read.
        if (was && r && !r.now) await invalidateAll();
      }
      if (here) t = setTimeout(ask, live || busy ? 3000 : 20_000);
    };
    t = setTimeout(ask, 3000);
    again = () => {
      clearTimeout(t);
      t = setTimeout(ask, 800);
    };
    return () => {
      here = false;
      clearTimeout(t);
    };
  });
  let again = () => {};

  async function lookNow() {
    if (!w?.next.mailId) return;
    busy = true;
    view = null;
    told = '';
    again();
    const r = await fetch(`/api/admin/pulse/actions/${encodeURIComponent(w.next.mailId)}/run`, { method: 'POST' }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    busy = false;
    // What was on the table is off it: the page's own copy is the newer one now.
    polled = null;
    const res = r?.result as { outcome?: string; summary?: string } | undefined;
    told = !res ? 'It could not be started. Try again in a minute.' : res.outcome === 'ok' ? 'Done. This is what came of it.' : `It did not look: ${res.summary ?? 'no reason given'}.`;
    await invalidateAll();
  }

  const n = (x: number) => x.toLocaleString('en-GB');
  const plural = (x: number, one: string, many = `${one}s`) => `${n(x)} ${x === 1 ? one : many}`;
  const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });
  const kept = (xs: ReadonlyArray<LookItem | LookGroup>) => xs.filter((x) => x.came === 'note').length;
  const secs = $derived(live ? Math.max(0, Math.round((tick - Date.parse(live.at)) / 1000)) : 0);
  const widest = $derived(Math.max(1, ...(w?.queue.bands.map((b) => b.fresh + b.older) ?? [])));
  const FIT = { recent: 'How recent', date: 'A date ahead', ask: 'Asks something', you: 'Written to you', stake: 'Money or a change', near: 'Time and place', fit: 'How well they fit' } as const;
  const london = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  const times = (x: number) => `${Math.round(x * 100) / 100}`;
</script>

{#snippet subject(id: string)}
  {@const s = about[id]}
  {#if s}
    <span class="says">{s.says}</span>
    <span class="meta">{s.from} · {day(s.day)}{#if s.href}{' · '}<a href={s.href} target="_blank" rel="noopener noreferrer">Open the original</a>{/if}</span>
  {:else}
    <span class="says">An item that is no longer there</span>
  {/if}
{/snippet}

{#if data.error || !w}
  <section class="band"><div class="inner"><LoadErrorCard kicker="This did not load" message={data.error ?? 'It came back empty.'} /></div></section>
{:else}
  <section class="band">
    <div class="inner" bind:this={top}>
      {#snippet tools()}
        <div class="tools btns" role="group" aria-label="What to show">
          {#if live}<button type="button" aria-pressed={view === null} onclick={() => (view = null)}>On the table now</button>{/if}
          {#if weighed}<button type="button" aria-pressed={!!onShow && !(view === null && live)} onclick={() => (view = live ? weighed.id : null)}>{typeof view === 'number' && view !== weighed.id ? 'Back to the last look' : 'The last look'}</button>{/if}
          {#if w.queue.lines.length}<button type="button" aria-pressed={showing?.mode === 'next'} onclick={() => (view = 'next')}>What goes next</button>{/if}
        </div>
        {#if w.next.mailId}
          <div class="btns"><button type="button" disabled={busy || !!live || !w.queue.lines.length} onclick={lookNow}>{busy ? 'Looking…' : `Look at the next ${Math.min(w.queue.seats, w.queue.lines.length) || w.queue.seats} now`}</button></div>
        {/if}
      {/snippet}
      {#if showing}
        {#key showing.key}
          <Engine things={showing.things} reads={showing.reads} mode={showing.mode} when={showing.when} waiting={showing.waiting} below={showing.below} today={showing.today} checking={showing.mode === 'live' ? live?.checking : ''} {tools} />
        {/key}
      {:else}
        <p>Nothing has been looked at yet, and nothing is waiting.</p>
      {/if}
      <p class="due" role="status">
        {#if told}<b>{told}</b>{/if}
        {#if w.next.mail}The next look at your mail is due about {clock(w.next.mail)}.{/if}
        {#if w.next.joined}What goes together is looked at about {clock(w.next.joined)}.{/if}
        {#if w.next.said}Last time it did not look: {w.next.said}.{/if}
      </p>
    </div>
  </section>

  {#if chart.length}
    <section class="band">
      <div class="inner">
        <SectionHead kicker="The last looks" title={['One column', 'for each look']} strap="A block is one thing, in the colour of what weighed most. Pick a column to play it." />
        <Paper><LookChart looks={chart} picked={onShow?.id ?? null} onpick={pickLook} /></Paper>
      </div>
    </section>
  {/if}

  <section class="band">
    <div class="inner">
      <SectionHead kicker="The second look" title={['Does it', 'stand up?']} strap="Every note it writes is argued with before you see it: the sources read again, the whole email and not its summary, and one question. What would you lose if nobody said it?" />
      {#if checks.length}
        <p class="meta lead">{plural(checks.length, 'note')} argued with lately, {n(down)} knocked down. Those never reached you.</p>
        <Paper><Checks {checks} /></Paper>
      {:else}
        <p class="meta">No note has been through it yet. The next one it writes will be.</p>
      {/if}
    </div>
  </section>

  <section class="band">
    <div class="inner">
      <SectionHead kicker="The queue" title={['Ranked against', 'each other']} strap="New mail and the back catalogue in one line, best first. A look takes from the top." />
      {#if !w.queue.lines.length}
        <p class="meta">Nothing is waiting.</p>
      {:else}
        <Paper>
        <div class="rank" role="table" aria-label="The queue, best first" style="--cells: {parts.length}">
          <div class="queue-row head" role="row">
            <span role="columnheader">Place</span><span role="columnheader">What it is</span>
            {#each parts as p (p)}<span role="columnheader" style="--paint: {WEIGHT[p].paint}">{PART_LABEL[p]}<small>of {PART_MAX[p]}</small></span>{/each}
            <span role="columnheader" class="tot">Score</span>
          </div>
          {#each w.queue.lines as l, i (l.id)}
            {#if i === w.queue.seats}<p class="cut">The next look takes the {w.queue.seats} above. These wait, and are ranked again every time.</p>{/if}
            <div class="queue-row" class:wait={i >= w.queue.seats} role="row">
              <span class="num" role="cell">{i + 1}</span>
              <span class="what" role="cell">
                {@render subject(l.id)}
                <span class="because">{parts.map((p) => l.why[p]).filter(Boolean).join(' · ')}{#if l.older}<em>Back catalogue</em>{/if}{#if l.more}<em>{l.more} more like it</em>{/if}</span>
              </span>
              {#each parts as p (p)}
                <span class="cell" role="cell" title={l.why[p] || 'Nothing'}>
                  <span class="lab">{PART_LABEL[p]}</span>
                  <span class="track" style="--max: {PART_MAX[p]}; --paint: {WEIGHT[p].paint}"><i style="--pts: {l.points[p] ?? 0}"></i></span>
                  <span class="pts">{l.points[p] ?? 0}</span>
                </span>
              {/each}
              <span class="tot" role="cell">{l.score}</span>
            </div>
          {/each}
        </div>

        </Paper>
        <h3>The whole queue, by score</h3>
        <ul class="bands">
          {#each w.queue.bands as b (b.from)}
            <li><span class="num">{b.from} to {b.to}</span><span class="track wide"><i style="width: {((b.fresh + b.older) / widest) * 100}%"></i></span><span class="meta">{n(b.fresh)} new, {n(b.older)} back catalogue</span></li>
          {/each}
        </ul>
        {#if w.queue.older}
          <p class="meta">{plural(w.queue.older, 'thing')} left in the back catalogue{#if w.days}, about {plural(w.days, 'day')} at the pace of the last fortnight{/if}.</p>
        {/if}
      {/if}
    </div>
  </section>

  <section class="band">
    <div class="inner">
      <SectionHead kicker="In words" title={['What came', 'of each']} strap="The scores are the exact ones the queue ran on. The reasons are the model’s own words, asked for at the time: a fair account, and not proof of how it decided." />
      {#each w.looks.filter((l) => l.look.kind !== 'question').slice(0, listed) as l (l.id)}
        {@const things = [...l.look.items, ...l.look.groups]}
        {@const read = reads(l.look.steps)}
        <details>
          <summary>
            <b>{ago(l.at)}</b>
            <span>{l.look.kind === 'mail' ? `${plural(things.length, 'item')} from the queue` : `${plural(things.length, 'group')} of things that may go together`}</span>
            <span class="meta">{kept(things)} kept, {things.length - kept(things)} passed over{#if l.seconds}{' · '}{l.seconds} s{/if}</span>
          </summary>
          <p class="meta">
            Chosen from {n(l.look.waiting)}.{#if l.look.missed !== null}{' '}The best that had to wait scored {l.look.missed}.{/if}
            {#if read.length} To check, it read {read.join('; ')}.{:else} It read nothing else.{/if}
            {#if l.model} Model: {l.model.split('/').at(-1)}.{/if}
            {#if l.error} It went wrong: {l.error}.{/if}
          </p>
          {#if l.look.refused.length}
            <p class="meta">The checks threw out {plural(l.look.refused.length, 'note')} it wrote: {l.look.refused.join('; ')}.</p>
          {/if}
          <ol class="table">
            {#each l.look.items as x (x.id)}
              <li>
                <span class="num" title={parts.map((p) => `${PART_LABEL[p]} ${x.points[p] ?? 0}`).join(', ')}>{x.score}</span>
                <span>
                  {@render subject(x.id)}
                  <span class="came" class:kept={x.came === 'note'}>
                    {#if x.came === 'note'}Kept: <a href="/jkai/daydreams?note={encodeURIComponent(x.noteId ?? '')}">{w.notes[x.noteId ?? ''] ?? 'the note'}</a>
                    {:else if x.came === 'held'}Knocked down by the second look. {l.look.checks?.find((c) => c.id === x.noteId)?.why ?? ''}
                    {:else if x.came === 'unread'}The model did not answer, so it went back in the queue.
                    {:else}Passed over. {x.why ?? (l.look.refused.length ? 'It gave no reason, or its note was thrown out: see above.' : 'It gave no reason.')}{/if}
                  </span>
                </span>
              </li>
            {/each}
            {#each l.look.groups as g (g.key)}
              <li>
                <span class="num">{g.promise}</span>
                <span>
                  <span class="says">{g.title}</span>
                  <span class="meta">{g.parts.map((p) => `${p.stream}: ${p.title}${p.contexts?.length ? ` (${p.contexts.join(', ')})` : ''}`).join(' · ')}</span>
                  <span class="meta">Put together because {g.because.join('; ')}.{#if g.relevance !== undefined} {oddsInWords(g.relevance)}.{/if}</span>
                  <span class="meta">Points: {(Object.keys(FIT) as Array<keyof typeof FIT>).map((k) => `${FIT[k].toLowerCase()} ${g.points[k] ?? 0}`).join(', ')}.</span>
                  <span class="came" class:kept={g.came === 'note'}>
                    {g.came === 'note' ? 'Kept.' : g.came === 'unread' ? 'The model did not answer, so it waits.' : g.came === 'held' ? 'Knocked down by the second look.' : 'Passed over.'}
                    {#if g.worth !== undefined}Judged worth {g.worth}, and {g.stake} needs {g.bar}.{/if}
                    {#if g.came !== 'unread'}{g.why ?? (l.look.refused.length ? 'It gave no reason, or its note was thrown out: see above.' : 'It gave no reason.')}{/if}
                  </span>
                </span>
              </li>
            {/each}
          </ol>
        </details>
      {:else}
        <p class="meta">No looks recorded yet. The first one will be here as soon as it is done.</p>
      {/each}
      {#if w.looks.filter((l) => l.look.kind !== 'question').length > listed}<p><button type="button" class="btn" onclick={() => (listed = 100)}>Show them all</button></p>{/if}
    </div>
  </section>

  {#if w.record.length}
    <section class="band">
      <div class="inner">
        <SectionHead kicker="What ties things together" title={['What has', 'earned its place']} strap="Nothing is ruled out. Each kind of tie starts with a guess at how often it is right, and what you do with the ones it finds moves it, between half and one and a half times. One place in every look is kept for a long shot." />
        <div class="ties">
          <table>
            <thead><tr><th>Tie</th><th>Starts at</th><th>Now</th><th>Acted on, or useful</th><th>Turned down</th><th>Passed over by the model</th></tr></thead>
            <tbody>
              {#each w.record as r (r.tie)}<tr><td>{r.tie}</td><td>{times(r.start)}</td><td><b>{times(r.now)}</b></td><td>{r.acted}</td><td>{r.dismissed}</td><td>{r.passed}</td></tr>{/each}
            </tbody>
          </table>
        </div>
        <p class="meta">1 is a sure thing. Turning one down counts here a little. It does not raise the bar: only “Fewer like this” does that.</p>
      </div>
    </section>
  {/if}

  <section class="band">
    <div class="inner">
      <SectionHead kicker="The rules" title={['How the score', 'is made']} strap="Out of 100, worked out afresh before every look." />
      <dl class="rules">
        {#each parts as p (p)}<div class="rule-row"><dt>{PART_LABEL[p]}</dt><dd>{PART_RULE[p]}</dd></div>{/each}
        <div class="rule-row"><dt>One sender</dt><dd>{SEATS_EACH} seats in a look at most. When a sender writes again and again about one thing, only the newest takes a seat, and the rest are filed with it.</dd></div>
        <div class="rule-row"><dt>Marketing</dt><dd>Counts for {MARKETING * 100}% of all that.</dd></div>
        <div class="rule-row"><dt>Failed runs</dt><dd>A GitHub email about a failed run counts for {FAILED_RUN * 100}%, and when it finished is not a date ahead: the session that started the run fixes it. Sign-ins, bills and access requests from GitHub count in full.</dd></div>
        <div class="rule-row"><dt>What goes together</dt><dd>Everything is given the parts of life it belongs to, more than one if need be: work, the house, school, a trip. Two things from different parts can go together, and a clash in the diary between them counts for the most. A sum or a word that merely matches between two parts that never meet goes to the back.</dd></div>
        <div class="rule-row"><dt>Arriving somewhere</dt><dd>When a phone settles 25 km or more from home, the place is looked up, and what kind of place it is says what the trip is for.</dd></div>
        <div class="rule-row"><dt>Then the model</dt><dd>It sees the facts taken from each email, never the email itself. It can check your diary, spending, home, health and past chats, and writes a note only when something is worth your time.</dd></div>
        <div class="rule-row"><dt>Then the second look</dt><dd>A sceptic reads the sources again, and the whole email. A note that is wrong, or that you would shrug at, is knocked down. One nobody could settle waits on the page without interrupting you, unless a date on it is close.</dd></div>
        <div class="rule-row"><dt>Your answers</dt><dd>“Not this one” is about that note only. “Fewer like this” is what makes the next one like it work harder.</dd></div>
      </dl>
      <details>
        <summary>What it is told about giving reasons</summary>
        <p class="meta">{PASSED_ASK}</p>
      </details>
    </div>
  </section>
{/if}

<style>
  .band { --band-y-section: 34px; }
  .meta { margin: 0; font-size: var(--fs-label); color: var(--text-secondary); overflow-wrap: anywhere; }
  .meta a, .came a { color: var(--accent-text); }
  .num, .pts, .tot { font-variant-numeric: tabular-nums; }
  .num { font-weight: 600; }
  .says { display: block; overflow-wrap: anywhere; }

  .inner { scroll-margin-top: 60px; }
  .lead { margin-bottom: 12px; }
  .due { margin: 12px 0 0; font-size: var(--fs-label); color: var(--text-secondary); }
  .due b { color: var(--text-primary); }

  .table { width: 100%; max-width: none; margin: 12px 0 0; padding: 0; list-style: none; }
  .table li { display: grid; grid-template-columns: 40px minmax(0, 1fr); gap: 10px; padding: 10px 0; border-top: 1px solid var(--line-hair); }
  .table .meta { display: block; }
  .came { display: block; margin-top: 4px; padding-left: 10px; border-left: 3px solid var(--line-strong); font-size: var(--fs-body-sm); }
  .came.kept { border-left-color: var(--accent); font-weight: 600; }

  /* Every bar is drawn to one scale, so a long bar in one column is worth more than a short one in the next. */
  .rank { --pt: 2.2px; --cells: 5; }
  .queue-row { display: grid; grid-template-columns: 44px minmax(0, 1fr) repeat(var(--cells), 100px) 52px; gap: 12px; align-items: start; padding: 12px 0; border-top: 1px solid var(--line-hair); }
  .queue-row.head span[style] { padding-top: 6px; border-top: 4px solid var(--paint); }
  .queue-row.head { align-items: end; border-top: 0; font-size: var(--fs-label); color: var(--text-secondary); }
  .head small { display: block; font-size: var(--fs-label-xs); color: var(--text-muted); }
  .queue-row.wait .track i { opacity: 0.55; }
  .because { display: block; margin-top: 2px; font-size: var(--fs-label); }
  .because em { margin-left: 8px; padding: 1px 6px; border: 1px solid var(--line-strong); font-style: normal; color: var(--text-secondary); white-space: nowrap; }
  .cell { display: flex; align-items: center; gap: 6px; padding-top: 4px; }
  .lab { display: none; }
  .track { position: relative; display: block; flex: none; width: calc(var(--max) * var(--pt)); height: 10px; background: var(--line-hair); }
  .track i { position: absolute; inset: 0 auto 0 0; width: calc(var(--pts) * var(--pt)); background: var(--paint, var(--accent)); }
  .pts { font-size: var(--fs-label); color: var(--text-secondary); }
  .tot { font-size: var(--fs-num-sm, var(--fs-body)); font-weight: 700; text-align: right; }
  .cut { margin: 0; padding: 8px 0; border-top: 3px solid var(--accent); font-size: var(--fs-label); font-weight: 600; }

  h3 { margin: 28px 0 8px; font-size: var(--fs-body); }
  .bands { margin: 0 0 12px; padding: 0; list-style: none; }
  .bands li { display: grid; grid-template-columns: 84px minmax(0, 1fr) 220px; gap: 12px; align-items: center; padding: 6px 0; }
  .track.wide { width: 100%; }

  details { border-top: 1px solid var(--line); padding: 12px 0; }
  summary { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: baseline; min-height: 24px; cursor: pointer; }
  summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  details > .meta { margin-top: 8px; }

  .ties { overflow-x: auto; margin-bottom: 10px; }
  .ties table { width: 100%; border-collapse: collapse; font-size: var(--fs-label); font-variant-numeric: tabular-nums; }
  .ties :is(th, td) { padding: 8px 14px 8px 0; border-top: 1px solid var(--line-hair); text-align: left; }

  .rules { margin: 12px 0 20px; }
  .rule-row { display: grid; grid-template-columns: 180px minmax(0, 1fr); gap: 12px; padding: 10px 0; border-top: 1px solid var(--line-hair); }
  dt { font-weight: 600; }
  dd { margin: 0; }

  @media (max-width: 1100px) {
    .queue-row { grid-template-columns: 32px repeat(var(--cells), minmax(0, 1fr)) 44px; row-gap: 8px; }
    .queue-row.head { display: none; }
    .what { grid-column: 2 / 7; grid-row: 1; }
    .queue-row > .num { grid-row: 1; }
    .queue-row > .tot { grid-column: 7; grid-row: 1; }
    .cell { grid-row: 2; flex-wrap: wrap; }
    .cell:nth-of-type(3) { grid-column: 2; }
    .lab { display: block; width: 100%; font-size: var(--fs-label-xs); color: var(--text-secondary); }
  }
  @media (max-width: 760px) {
    .queue-row { grid-template-columns: 28px repeat(2, minmax(0, 1fr)) 40px; }
    .what { grid-column: 2 / 4; }
    .queue-row > .tot { grid-column: 4; }
    .cell, .cell:nth-of-type(3) { grid-row: auto; grid-column: auto; }
    .cell:nth-of-type(odd) { grid-column: 2; }
    .bands li { grid-template-columns: 84px minmax(0, 1fr); }
    .bands .meta { grid-column: 2; }
    .rule-row { grid-template-columns: minmax(0, 1fr); gap: 2px; }
  }
</style>
