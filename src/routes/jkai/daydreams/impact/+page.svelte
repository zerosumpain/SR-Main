<script lang="ts">
  // What came of it: Impact and Solutions, which asked one question on two
  // pages. First what the notes led to, because that is the answer; then the
  // figures; then what jkai may do by itself; then how it is counted, folded.
  //
  // A member sees the figures only: `data.owner` is null and nothing with a
  // note's title in it was read.
  import LoadErrorCard from '$lib/components/jkai/daydream/hub/LoadErrorCard.svelte';
  import AreaGlyph from '$lib/components/jkai/daydream/flow/AreaGlyph.svelte';
  import OutcomeList from '$lib/components/jkai/daydream/flow/OutcomeList.svelte';
  import WeeklyVerdicts from '$lib/components/jkai/daydream/flow/WeeklyVerdicts.svelte';
  import { invalidateAll } from '$app/navigation';
  import { postThought } from '$lib/daydream/feed-client';
  import { pct } from '$lib/daydream/format';
  import type { Breakdown } from '$lib/daydream/impact';
  import { impactSentence } from '$lib/daydream/outcomes';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
  const i = $derived(data.impact);
  const o = $derived(data.owner);

  const running = $derived(o?.trackers.filter((t) => !t.stoppedAt && !t.reportedAt) ?? []);
  const ended = $derived(o?.trackers.filter((t) => t.stoppedAt || t.reportedAt).reverse() ?? []);

  const LIST = 12;
  let showing = $state(LIST);

  const sentence = $derived(i ? impactSentence({ windowDays: i.windowDays, noticed: i.current.noticed, rated: i.current.rated, useful: i.current.useful, led: o?.led ?? 0 }) : '');
  /** The change in what he keeps, once both windows have answers. */
  const trend = $derived.by(() => {
    if (!i || i.current.hitRate == null || i.previous.hitRate == null) return '';
    const d = Math.round((i.current.hitRate - i.previous.hitRate) * 100);
    const now = `You kept ${pct(i.current.hitRate)} of what you answered`;
    return d === 0 ? `${now}, the same as the ${i.windowDays} days before.` : `${now}, ${Math.abs(d)} points ${d > 0 ? 'up' : 'down'} on the ${i.windowDays} days before.`;
  });

  const steps = $derived(
    i
      ? [
          { k: 'Spotted', v: i.funnel.spotted, s: 'notes that reached you' },
          { k: 'Answered', v: i.funnel.decided, s: 'you said one way or the other' },
          { k: 'Kept', v: i.funnel.useful, s: 'worth knowing' },
          { k: 'Acted on', v: i.funnel.actedOn, s: 'a double-check approved or a build accepted' },
          { k: 'Came back', v: i.funnel.result, s: 'a report, or a build that shipped' },
        ]
      : [],
  );
  const most = $derived(Math.max(1, ...steps.map((f) => f.v)));
  const rate = (b: Breakdown): number | null => (b.rated ? b.useful / b.rated : null);

  let busy = $state<string | null>(null);
  let failed = $state<string | null>(null);
  async function send(key: string, body: Record<string, unknown>) {
    busy = key;
    failed = null;
    const r = await postThought(body);
    if (r.ok) await invalidateAll();
    else failed = 'That was not saved. Try it again.';
    busy = null;
  }

  function day(iso: string): string {
    const d = new Date(`${iso}T12:00:00Z`);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' });
  }
</script>

{#if data.loadError || !i}
  <section class="band"><div class="inner"><LoadErrorCard kicker="This page did not load" message={data.loadError ?? 'There are no figures yet.'} /></div></section>
{:else}
  <section class="band">
    <div class="inner">
      <p class="sum">{sentence}</p>
      {#if trend}<p class="sub">{trend}</p>{/if}
      {#if failed}<p class="err" role="alert">{failed}</p>{/if}
    </div>
  </section>

  {#if o}
    {#if o.trackers.length}
      <section class="band" aria-labelledby="track">
        <div class="inner">
          <h2 id="track">Being tracked</h2>
          <ul class="tracks sr-grid" data-kind="cols">
            {#each [...running, ...ended] as t (t.id)}
              {@const over = !!(t.stoppedAt || t.reportedAt)}
              <li id="tracker-{t.id}" class:over>
                <p class="t-head"><strong>{t.label}</strong> <span>{t.stoppedAt ? 'Stopped' : t.reportedAt ? 'Finished' : `${t.progress.daysLeft} day${t.progress.daysLeft === 1 ? '' : 's'} left`}</span></p>
                <div class="t-bar" aria-hidden="true"><span style="width: {Math.min(100, (t.progress.daysIn / t.days) * 100)}%"></span></div>
                <p>{t.line}</p>
                <p class="dim">
                  {day(t.startDay)} to {day(t.endDay)}, from <a href="/jkai/daydreams?note={encodeURIComponent(t.thoughtId)}">{t.noteTitle}</a>
                  {#if !over}<button type="button" class="link" disabled={busy === t.id} onclick={() => send(t.id, { action: 'stop_tracker', trackerId: t.id })}>Stop tracking</button>{/if}
                </p>
              </li>
            {/each}
          </ul>
        </div>
      </section>
    {/if}

    <section class="band" aria-labelledby="led">
      <div class="inner">
        <h2 id="led">What it led to</h2>
        {#if o.list.length}
          <OutcomeList list={o.list.slice(0, showing)} />
          {#if o.list.length > showing}<button type="button" class="btn more" onclick={() => (showing = o.list.length)}>Show all {o.list.length}</button>{/if}
        {:else}
          <p class="dim">Nothing yet. When you press what a note offers to do, or a double-check reports back, it is listed here.</p>
        {/if}
      </div>
    </section>
  {/if}

  <section class="band" aria-labelledby="far">
    <div class="inner">
      <h2 id="far">How far the notes got, last {i.windowDays} days</h2>
      <ol class="steps">
        {#each steps as f (f.k)}
          <li>
            <span class="k">{f.k}</span>
            <span class="bar" aria-hidden="true"><span style="width: {f.v ? Math.max(1, (f.v / most) * 100) : 0}%"></span></span>
            <span class="v">{f.v}</span>
            <span class="s">{f.s}</span>
          </li>
        {/each}
      </ol>
    </div>
  </section>

  <section class="band" aria-labelledby="weeks">
    <div class="inner">
      <h2 id="weeks">Twelve weeks</h2>
      <WeeklyVerdicts weeks={i.weeks} loopStart={i.loopStart} />
    </div>
  </section>

  {#if i.byArea.length || i.byKind.length}
    <section class="band" aria-labelledby="where">
      <div class="inner">
        <h2 id="where">What you keep</h2>
        <div class="split sr-grid" data-kind="cols">
          {#each [{ title: 'By part of your life', rows: i.byArea, glyph: true }, { title: 'By kind of note', rows: i.byKind, glyph: false }] as col (col.title)}
            <div>
              <h3>{col.title}</h3>
              <ul class="rates">
                {#each col.rows as b (b.key)}
                  {@const r = rate(b)}
                  <li>
                    <span class="k">{#if col.glyph}<AreaGlyph area={b.key} size={15} />{/if}{b.label}</span>
                    <span class="bar" aria-hidden="true">{#if r}<span style="width: {r * 100}%"></span>{/if}</span>
                    <span class="s">{b.rated ? `${b.useful} of ${b.rated} answered` : `${b.noticed} spotted, none answered`}</span>
                  </li>
                {/each}
              </ul>
            </div>
          {/each}
        </div>
      </div>
    </section>
  {/if}

  {#if o}
    <section class="band" aria-labelledby="self">
      <div class="inner">
        <h2 id="self">What it may do by itself</h2>
        <p class="dim">Each of these can be undone from the note. Undo two of a kind inside thirty days and jkai goes back to asking.</p>
        <ul class="ladder">
          {#each o.ladder as r (r.kind)}
            <li>
              <div>
                <p><strong>{r.label}</strong> {r.does} {r.undo}</p>
                {#if r.note}<p class="dim">{r.note}</p>{/if}
                {#if r.acted}<p class="dim">{r.acted} in the last 30 days{r.undone ? `, ${r.undone} undone` : ''}.</p>{/if}
              </div>
              <div class="seg" role="group" aria-label={r.label}>
                <button type="button" aria-pressed={r.level !== 'do'} disabled={busy === r.kind} onclick={() => r.level === 'do' && send(r.kind, { action: 'set_autonomy', kind: r.kind, level: 'ask' })}>Ask me</button>
                <button type="button" aria-pressed={r.level === 'do'} disabled={busy === r.kind} onclick={() => r.level !== 'do' && send(r.kind, { action: 'set_autonomy', kind: r.kind, level: 'do' })}>Do it</button>
              </div>
            </li>
          {/each}
        </ul>
        <details>
          <summary>What it always asks about</summary>
          <ul class="asks">
            {#each o.askOnly as a (a.label)}<li><strong>{a.label}</strong> {a.why}</li>{/each}
          </ul>
        </details>
      </div>
    </section>
  {/if}

  <section class="band">
    <div class="inner">
      <details>
        <summary>How this is counted</summary>
        <dl>
          <dt>Spotted</dt>
          <dd>A note that reached you, here or as a message. Notes jkai wrote and threw away, because it could not back them up or had said it before, are left out.</dd>
          <dt>Kept</dt>
          <dd>Notes you marked worth knowing, out of the ones you answered. A note you have not answered is not counted as a miss.</dd>
          <dt>Acted on</dt>
          <dd>A double-check you approved, or a build idea you accepted, in this window. These count by the day you did it, so they can belong to an older note.</dd>
          <dt>Led to something</dt>
          <dd>Notes, checks and builds with something to show for it: a tracker, a diary entry, a report, a build. A draft or a brief is listed but not counted, and neither is anything you took back.</dd>
          <dt>The dashed line</dt>
          <dd>On 25 September 2026 the old pattern engine was replaced by one question at a time. The twelve weeks include both until the old ones drop off.</dd>
        </dl>
      </details>
    </div>
  </section>
{/if}

<style>
  .band {
    --band-y-section: 28px;
  }
  .sum {
    margin: 0;
    font-size: var(--fs-body-lg);
    font-weight: 600;
    line-height: 1.45;
  }
  .sub {
    margin: 4px 0 0;
    color: var(--text-secondary);
  }
  h2 {
    margin: 0 0 12px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
  }
  h3 {
    margin: 0 0 8px;
    font-family: inherit;
    font-size: var(--fs-body);
    font-weight: 600;
    letter-spacing: 0;
    text-transform: none;
  }
  p {
    margin: 0 0 6px;
    line-height: 1.55;
    overflow-wrap: anywhere;
  }
  a {
    color: inherit;
    text-underline-offset: 3px;
  }
  .dim,
  .s {
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  ul,
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .link {
    margin-left: 10px;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: var(--text-secondary);
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 4px;
    cursor: pointer;
  }
  .link:hover:not(:disabled),
  summary:hover {
    color: var(--accent-text);
  }
  :is(.link, summary):focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .more {
    margin-top: 16px;
  }

  .tracks {
    display: grid;
    --cols: 2;
    --cols-phone: 1;
    gap: 14px 20px;
  }
  .tracks li {
    min-width: 0;
    padding: 14px 16px;
    background: var(--surface-card);
    border: 1px solid var(--line-strong);
    scroll-margin-top: 90px;
  }
  .tracks li:target {
    border-color: var(--accent);
  }
  .tracks .over {
    border-color: var(--line);
    background: none;
  }
  .t-head {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  .t-head span {
    flex: none;
    color: var(--text-secondary);
  }
  .t-bar,
  .bar {
    height: 10px;
    background: var(--surface-sunken);
  }
  .t-bar {
    margin: 0 0 10px;
  }
  .t-bar span,
  .bar span {
    display: block;
    height: 100%;
    background: var(--accent-ink);
  }

  .steps li {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr) 44px minmax(0, 300px);
    align-items: center;
    gap: 2px 16px;
    padding: 7px 0;
  }
  .steps .bar {
    height: 16px;
  }
  .steps .k {
    font-weight: 600;
  }
  .steps .v {
    font-weight: 600;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .split {
    display: grid;
    --cols: 2;
    --cols-phone: 1;
    gap: 24px 48px;
  }
  .rates li {
    display: grid;
    grid-template-columns: 124px minmax(0, 1fr) 150px;
    align-items: center;
    gap: 2px 14px;
    padding: 6px 0;
  }
  .rates .k {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }

  .ladder li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px 28px;
    padding: 12px 0;
    border-top: 1px solid var(--line);
  }
  .ladder p {
    margin: 0;
  }
  .ladder strong {
    margin-right: 6px;
  }
  .ladder .seg {
    flex: none;
  }

  details {
    padding: 12px 0;
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
  }
  summary {
    font-weight: 600;
    cursor: pointer;
  }
  .asks li {
    padding: 6px 0;
    line-height: 1.55;
    color: var(--text-secondary);
  }
  .asks strong {
    margin-right: 6px;
    color: var(--text-primary);
  }
  dl {
    margin: 12px 0 0;
  }
  dt {
    font-weight: 600;
  }
  dd {
    margin: 0 0 12px;
    line-height: 1.55;
    color: var(--text-secondary);
  }
  @media (max-width: 760px) {
    .steps li {
      grid-template-columns: 96px minmax(0, 1fr) 36px;
    }
    .steps .s {
      grid-column: 1 / -1;
    }
    .rates li {
      grid-template-columns: 112px minmax(0, 1fr);
    }
    .rates .s {
      grid-column: 2;
    }
    .ladder li {
      flex-direction: column;
      align-items: flex-start;
    }
    .link,
    .more,
    .ladder .seg button {
      min-height: 44px;
    }
  }
</style>
