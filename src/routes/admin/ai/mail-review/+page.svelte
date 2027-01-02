<script lang="ts">
  import { onMount } from 'svelte';
  import { invalidate } from '$app/navigation';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import { GO, HAIKU, LUNA, THEMES, TIERS, type Tier } from '$lib/mail-review/review';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
  type Item = PageData['findings'][number];

  let busy = $state<string | null>(null);
  let problem = $state<string | null>(null);
  let cap = $state(10);
  let editing = $state<string | null>(null);
  let draft = $state('');
  let sure = $state<'remove' | 'undo-all' | 'restart' | null>(null);

  const run = $derived(data.run);
  /** What he has picked and not yet saved. */
  let picked = $state<string | null>(null);
  const canUse = $derived(data.models.filter((m) => !m.off));
  const usual = $derived([GO, LUNA, HAIKU].flatMap((id) => canUse.filter((m) => m.id === id))[0] ?? canUse[0]);
  const model = $derived(data.models.find((m) => m.id === (picked ?? (run?.phase === 'counted' ? usual?.id : run?.choice))));
  const groups = $derived([...new Set(data.models.map((m) => m.group))].map((g) => ({ name: g, list: data.models.filter((m) => m.group === g) })));
  const working = $derived(!!run && !run.paused && ['counting', 'reading', 'finding'].includes(run.phase));
  const waiting = $derived(data.findings.filter((f) => f.state === 'waiting' && !f.search));
  const fromSearch = $derived(data.findings.filter((f) => f.state === 'waiting' && f.search));
  /** A new run for a search also shows its findings there, so the same words asked twice are one list. */
  const searched = $derived([...new Set(fromSearch.map((f) => f.search!))].map((words) => ({ words, list: fromSearch.filter((f) => f.search === words) })));
  let looking = $state('');
  const overCap = $derived(!!run && run.capUsd > 0 && run.usd >= run.capUsd);
  const beyond = $derived(!!run && run.month < run.since);
  async function search() {
    if (!run) return;
    const ready = run.phase === 'ready';
    if (await post({ op: 'search', id: run.id, words: looking, ...(ready && model ? { model: model.id } : {}), ...(overCap ? { capUsd: onCap ?? suggestedCap } : {}) }, 'search')) { looking = ''; picked = null; onCap = null; }
  }
  const accepted = $derived(data.findings.filter((f) => f.state === 'yes'));
  const refused = $derived(data.findings.filter((f) => f.state === 'no'));
  const inTier = (t: Tier) => waiting.filter((f) => f.tier === t);
  const byTheme = (list: Item[]) => THEMES.map((t) => ({ ...t, list: list.filter((f) => f.theme === t.id) })).filter((t) => t.list.length);

  const num = (n: number) => n.toLocaleString('en-GB');
  const money = (n: number) => `$${n.toFixed(2)}`;
  const month = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const span = (f: Item) => (f.from.slice(0, 4) === f.to.slice(0, 4) ? f.from.slice(0, 4) : `${f.from.slice(0, 4)} to ${f.to.slice(0, 4)}`);
  const done = $derived(run ? run.read + run.passed + run.unread : 0);
  const doneOf = $derived(run?.total && done <= run.total.mail ? `${num(done)} of ${num(run.total.mail)}` : num(done));

  const canReadOn = $derived(!!run && !run.readAll && (run.phase === 'ready' || (run.phase === 'finding' && !run.interim)));

  /** A new limit for reading on: what he allowed before, or a little over what is spent. */
  let onCap = $state<number | null>(null);
  const suggestedCap = $derived(run ? Math.min(100, Math.max(run.capUsd || 10, Math.ceil(run.usd) + (run.usd >= run.capUsd ? 5 : 0))) : 10);

  // The age of the last sign of life, by the server's clock, so a wrong one here does not matter.
  let clock = $state(0);
  let loadedAt = $state(0);
  $effect(() => {
    void data.serverTime;
    loadedAt = performance.now();
  });
  const quietFor = $derived(data.now ? Math.max(0, Math.round((Date.parse(data.serverTime) - Date.parse(data.now.at) + Math.max(0, clock - loadedAt)) / 1000)) : null);
  /** He has just set it going: what it last said is from before. */
  const justAsked = $derived(!!run && Date.parse(data.serverTime) + Math.max(0, clock - loadedAt) - Date.parse(run.updatedAt) < 180_000);
  const ago = (s: number) => (s < 60 ? `${s} seconds ago` : s < 120 ? 'a minute ago' : s < 7200 ? `${Math.floor(s / 60)} minutes ago` : `${Math.floor(s / 3600)} hours ago`);
  const left = (m: number) => (m < 90 ? `${Math.max(1, Math.round(m))} minutes` : m < 2880 ? `${Math.round(m / 60)} hours` : `${Math.round(m / 1440)} days`);
  /** A question can take four minutes and be asked twice. */
  const QUIET_S = 600;

  type Note = { key: string; day: string; type: string; about: string; who: string; what: string; feeling: string | null; quote: string | null };
  let notes = $state.raw<Note[] | null>(null);
  let notesWrong = $state(false);
  let find = $state('');
  let showing = $state(100);
  const matching = $derived((notes ?? []).filter((n) => `${n.who} ${n.what} ${n.about} ${n.type} ${n.quote ?? ''}`.toLowerCase().includes(find.trim().toLowerCase())));
  async function loadNotes() {
    notesWrong = false;
    try {
      const res = await fetch('/api/admin/mail-review');
      if (!res.ok) throw new Error();
      notes = ((await res.json()) as { notes: Note[] }).notes;
    } catch {
      notesWrong = true;
    }
  }

  onMount(() => {
    const timer = setInterval(() => {
      if ((working || run?.search) && !busy && document.visibilityState === 'visible') void invalidate('mail-review');
    }, 5_000);
    const second = setInterval(() => (clock = performance.now()), 1_000);
    return () => { clearInterval(timer); clearInterval(second); };
  });

  async function post(body: Record<string, unknown>, tag: string): Promise<boolean> {
    if (busy) return false;
    busy = tag;
    problem = null;
    try {
      // Accepting or undoing many comes back with how many are left.
      for (let left = 1; left > 0; ) {
        const res = await fetch('/api/admin/mail-review', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const answer = (await res.json().catch(() => ({}))) as { error?: string; left?: number };
        if (!res.ok) throw new Error(answer.error ?? 'That did not work.');
        left = answer.left ?? 0;
      }
      return true;
    } catch (err) {
      problem = err instanceof Error ? err.message : 'That did not work.';
      return false;
    } finally {
      await invalidate('mail-review').catch(() => {});
      busy = null;
      sure = null;
    }
  }

  async function yes(f: Item, replace = false) {
    // The words he can see: more email may have changed them since the page loaded.
    const words = editing === f.id ? draft : f.statement;
    if (await post({ op: 'yes', id: f.id, statement: words, replace }, f.id)) editing = null;
  }
  function edit(f: Item) {
    editing = f.id;
    draft = f.statement;
  }
</script>

<svelte:head><title>Mail review — Admin</title></svelte:head>

{#snippet finding(f: Item)}
  <li class="mr-row">
    {#if editing === f.id}
      <label><span class="field-label">What jkai will remember</span><textarea class="text-input area" rows="3" maxlength="300" bind:value={draft}></textarea></label>
    {:else}
      <p class="mr-say">{f.statement}</p>
    {/if}
    <p class="mr-meta">
      {f.emails} {f.emails === 1 ? 'email' : 'emails'}, {span(f)}{f.why.length ? `. ${f.why.join('; ').replace(/^./, (c) => c.toUpperCase())}.` : ''}
    </p>
    {#if f.first}<p class="mr-meta">First written as: “{f.first}”</p>{/if}
    {#if f.clash}<p class="mr-meta">jkai now remembers: “{f.clash.content}”</p>{/if}
    <details open={f.tier === 'careful' && f.state === 'waiting'}>
      <summary>What it rests on</summary>
      <ul class="mr-proof">
        {#each f.evidence as e, i (i)}
          <li>
            {#if e.href}<a class="link" href={e.href} target="_blank" rel="noreferrer">{day(e.day)}</a>{:else}{day(e.day)}{/if}
            {e.who ? `${e.who}: ` : ''}{e.what}{e.quote ? ` “${e.quote}”` : ''}
          </li>
        {/each}
      </ul>
    </details>
    <div class="mr-acts">
      {#if f.state === 'waiting'}
        <button class="btn sm" disabled={!!busy} onclick={() => yes(f)}>{f.clash ? 'Yes, keep both' : 'Yes, remember it'}</button>
        {#if f.clash}<button class="btn sm" disabled={!!busy} onclick={() => yes(f, true)}>Yes, replace the old one</button>{/if}
        <button class="btn sm danger" disabled={!!busy} onclick={() => post({ op: 'no', id: f.id }, f.id)}>No</button>
        {#if editing === f.id}
          <button class="btn sm" disabled={!!busy} onclick={() => (editing = null)}>Cancel edit</button>
        {:else}
          <button class="btn sm" disabled={!!busy} onclick={() => edit(f)}>Change the words</button>
        {/if}
      {:else if f.forgotten}
        <span class="mr-meta">jkai has since forgotten or replaced this.</span>
      {:else if f.replaced}
        <span class="mr-meta">Took the place of an older memory.</span>
      {:else}
        <button class="btn sm" disabled={!!busy} onclick={() => post({ op: 'undo', id: f.id }, f.id)}>Undo</button>
      {/if}
    </div>
  </li>
{/snippet}

{#snippet chooser()}
  <label class="mr-cap">
    <span class="field-label">Model</span>
    <select class="text-input mr-model" value={model?.id} disabled={!!busy} onchange={(e) => (picked = e.currentTarget.value)}>
      {#each groups as g (g.name)}
        <optgroup label={g.name}>
          {#each g.list as m (m.id)}<option value={m.id} disabled={!!m.off}>{m.name}{m.off ? `: ${m.off}` : ''}</option>{/each}
        </optgroup>
      {/each}
    </select>
  </label>
  {#if data.models.some((m) => m.id === HAIKU && m.off)}
    <p class="mr-meta">To use Haiku, save an Anthropic key at <a class="link" href="/admin/connections/credentials#anthropic">Credentials</a>.</p>
  {/if}
{/snippet}

<PageWrap>
  {#snippet head()}
    <PageHeader
      title="Mail review"
      sub="Let jkai go through the past year of your email once and say what it learned about you: what you buy, the services you have used and how they went, what you do each year, and the basics about the family. It remembers nothing until you say yes."
    />
  {/snippet}

  {#if problem}<div class="banner banner-error" role="alert">{problem}</div>{/if}

  <section class="nm-sec">
    <div class="nm-sec-hd">
      <span class="sr-label-tight">The review</span>
      {#if run}<span class="nm-sec-meta">{run.accounts.join(', ')}</span>{/if}
    </div>

    {#if !run}
      <p class="mr-p">First it counts the past 12 months of your email, which is free and takes a minute or two. Then you see the numbers and the most it could cost, and decide whether to start.</p>
      <div class="mr-acts"><button class="cta" disabled={!!busy} onclick={() => post({ op: 'count' }, 'count')}>Count my email</button></div>
    {:else if run.phase === 'counting'}
      <p class="mr-p" aria-live="polite">{run.paused ? 'Counting is paused.' : `Counting ${run.countingYear}. ${num(run.total?.mail ?? 0)} emails so far.`}</p>
    {:else if run.phase === 'counted'}
      <p class="mr-p">
        {run.total ? `${num(run.total.mail)} emails since ${month(run.since)} to go through, and ${num(run.total.marketing)} marketing emails that are only counted by sender.` : `It will go through your email since ${month(run.since)}.`}
      </p>
      {@render chooser()}
      <p class="mr-p mr-cost">
        {#if model?.id.startsWith('codex/')}
          Nothing to pay: it uses the ChatGPT plan, at most {num(run.mostCalls)} questions. It waits whenever 70% of the plan’s five hours or week is used, so a big mailbox can take days.
        {:else if model?.id.startsWith('opencode-go/')}
          It uses the OpenCode Go plan, which Wildmind shares, at most {num(run.mostCalls)} questions. This model thinks for a while before each answer, so it is slow. If the plan runs out, the same model on OpenRouter carries on for cash, up to the limit below.
        {:else if model && model.perCallUsd !== null}
          At most about {money(model.perCallUsd * run.mostCalls)} to read, plus a little to write the findings. It should be less: sign-in codes, parcel updates and newsletters are passed over for free.
        {:else}
          No price is known for this one. Anything it does charge counts towards the limit below.
        {/if}
      </p>
      <details>
        <summary>By year</summary>
        <div class="mr-scroll">
          <table class="nm-table">
            <thead><tr><th>Year</th><th>Email</th><th>Marketing</th></tr></thead>
            <tbody>{#each run.counts as c (c.year)}<tr><td>{c.year}</td><td>{num(c.mail)}</td><td>{num(c.marketing)}</td></tr>{/each}</tbody>
          </table>
        </div>
      </details>
      <label class="mr-cap"><span class="field-label">Stop if it spends (US dollars)</span><input class="text-input" type="number" min="1" max="100" step="1" bind:value={cap} /></label>
      <div class="mr-acts">
        <button class="cta" disabled={!!busy || !model} onclick={() => post({ op: 'start', id: run.id, capUsd: cap, model: model?.id }, 'start')}>Start reading</button>
        <button class="btn" disabled={!!busy} onclick={() => post({ op: 'remove' }, 'remove')}>Not now</button>
      </div>
    {:else if run.phase === 'reading'}
      <p class="mr-p" aria-live="polite">
        {run.paused ? 'Paused at' : 'Reading'} {month(run.month)}{run.lane === 'marketing' ? ', marketing senders' : ''}. {doneOf} emails done, {num(run.signals)} things noted, {money(run.usd)} spent.
      </p>
      <progress max={run.total ? run.total.mail + run.total.marketing || 1 : 1} value={run.total ? Math.min(done, run.total.mail) + run.marketingSeen : 0} aria-label="How far it has got"></progress>
    {:else if run.phase === 'finding'}
      <p class="mr-p" aria-live="polite">
        {run.paused ? 'Paused while writing' : 'Writing'} up what it found{run.interim ? ' so far. Then it goes back to reading' : ''}. {data.findings.length} findings, {doneOf} emails done, {money(run.usd)} spent.
      </p>
    {:else}
      <p class="mr-p">
        {run.readAll ? 'Finished.' : `Stopped at ${month(run.month)}.`} It read {num(run.read)} emails, passed over {num(run.passed)}, and spent {money(run.usd)}.{run.unread ? ` ${num(run.unread)} could not be read.` : ''} {num(waiting.length + fromSearch.length)} waiting for you, {num(accepted.length)} remembered.
      </p>
    {/if}

    {#if run && (working || run.search) && !run.waiting}
      {#if data.now && quietFor !== null && quietFor < QUIET_S}
        <div class="mr-live">
          <span class="mr-dot" aria-hidden="true"></span>
          <span>{data.now.doing}{data.now.asked ? `: ${data.now.answered} of ${data.now.asked} answers back` : ''}. <span class="mr-quiet">Last sign of life {ago(quietFor)}.</span></span>
        </div>
      {:else if run.phase !== 'counting'}
        <p class="mr-meta">{quietFor === null || justAsked ? 'Waiting for the next turn, within a minute or so.' : `Nothing heard for ${ago(quietFor).replace(' ago', '')}. It tries again every minute and keeps its place, so there is nothing to lose by waiting.`}</p>
      {/if}
      {#if run.phase === 'reading' && run.lane === 'mail' && !run.paused && !run.search}
        <p class="mr-meta">{run.pace ? `About ${num(Math.max(1, Math.round(run.pace.perMinute)))} emails a minute: ${left(run.pace.minutesLeft)} left at this pace.` : 'Working out how fast it goes.'} Findings are added below every thousand emails.</p>
      {/if}
    {/if}

    {#if canReadOn && run}
      {#if run.phase === 'ready'}
        <p class="mr-p">{beyond ? 'It has already gone past the last 12 months here. What is left is counting who sends the marketing, and any other mailbox.' : `It can carry on from ${month(run.month)} back to ${month(run.since)}, which makes 12 months.`} Everything noted so far, every finding and every answer you have given stays.</p>
        {@render chooser()}
        <label class="mr-cap"><span class="field-label">Stop when the total spent reaches (US dollars)</span><input class="text-input" type="number" min="1" max="100" step="1" bind:value={() => onCap ?? suggestedCap, (v) => (onCap = v)} /></label>
      {/if}
      <div class="mr-acts">
        <button class="cta" disabled={!!busy || !model} onclick={async () => { if (await post({ op: 'read-on', id: run.id, capUsd: onCap ?? suggestedCap, model: model?.id }, 'read-on')) { picked = null; onCap = null; } }}>{beyond ? 'Finish the past 12 months' : 'Keep reading'}</button>
      </div>
    {/if}

    {#if run?.waiting && (!run.paused || run.search)}<div class="banner banner-warn">{run.waiting}</div>{/if}
    {#if run?.stopped}<div class="banner banner-warn">{run.stopped}</div>{/if}

    {#if run && ['counting', 'reading', 'finding'].includes(run.phase)}
      {#if run.paused && run.phase === 'reading' && run.capUsd > 0 && run.usd >= run.capUsd}
        <label class="mr-cap"><span class="field-label">New limit (US dollars)</span><input class="text-input" type="number" min="1" max="100" step="1" bind:value={cap} /></label>
      {/if}
      <div class="mr-acts">
        {#if run.paused}
          <button class="cta" disabled={!!busy} onclick={() => post({ op: 'resume', id: run.id, ...(run.capUsd > 0 && run.usd >= run.capUsd ? { capUsd: cap } : {}) }, 'resume')}>Resume</button>
        {:else}
          <button class="btn" disabled={!!busy} onclick={() => post({ op: 'pause', id: run.id }, 'pause')}>Pause</button>
        {/if}
        {#if run.phase === 'reading' || run.interim}
          <button class="btn" disabled={!!busy} onclick={() => post({ op: 'finish', id: run.id }, 'finish')}>Stop reading and write up</button>
        {/if}
      </div>
      {#if run.phase === 'reading' || run.interim}<p class="mr-meta">You can carry on from the same place after stopping.</p>{/if}
      {#if run.phase !== 'counting'}
        {@render chooser()}
        {#if model && model.id !== run.choice}
          <p class="mr-meta">Used from the next batch on. The {money(run.capUsd)} limit still applies to anything that costs money.</p>
          <div class="mr-acts"><button class="btn" disabled={!!busy} onclick={async () => { if (await post({ op: 'model', id: run.id, model: model.id }, 'model')) picked = null; }}>Change model</button></div>
        {/if}
      {/if}
    {/if}
  </section>

  {#if run && ['reading', 'finding', 'ready'].includes(run.phase)}
    <section class="nm-sec">
      <div class="nm-sec-hd"><span class="sr-label-tight">Look further back</span><span class="nm-sec-meta">before {month(run.since)}</span></div>
      <p class="mr-p">The review covers the past 12 months. For anything older, say what you want it to find: “family holidays”, “cars we have owned”, “energy suppliers and why I left them”. It reads up to 180 emails that match, spread over the years, and writes up what they say for your yes or no.</p>
      {#if run.search}
        <p class="mr-p" aria-live="polite">
          Looking for “{run.search.words}”.{run.search.toRead !== null ? ` ${num(run.search.matched)} emails match; ${num(run.search.done)} of ${num(run.search.toRead)} gone through.` : ''}{working ? ' The review carries on after it.' : ''}
        </p>
        {#if run.search.toRead}<progress max={run.search.toRead} value={run.search.done} aria-label="How far the search has got"></progress>{/if}
        <div class="mr-acts"><button class="btn" disabled={!!busy} onclick={() => post({ op: 'search-stop', id: run.id }, 'search-stop')}>Stop this search</button></div>
      {:else}
        <form onsubmit={(e) => { e.preventDefault(); void search(); }}>
          <label class="mr-cap"><span class="field-label">What to look for</span><input class="text-input mr-model" type="text" maxlength="200" bind:value={looking} /></label>
          {#if run.phase === 'ready' && run.readAll}{@render chooser()}{/if}
          {#if overCap && !canReadOn}
            <label class="mr-cap"><span class="field-label">Stop when the total spent reaches (US dollars)</span><input class="text-input" type="number" min="1" max="100" step="1" bind:value={() => onCap ?? suggestedCap, (v) => (onCap = v)} /></label>
          {/if}
          <div class="mr-acts"><button class="cta" type="submit" disabled={!!busy || looking.trim().length < 3}>Look for it</button></div>
        </form>
      {/if}
      {#each searched as s (s.words)}
        <h3 class="kicker mr-theme">{s.words}</h3>
        <ul class="mr-list">{#each s.list as f (f.id)}{@render finding(f)}{/each}</ul>
      {/each}
      {#if run.searches.length}
        <details>
          <summary>Searches so far</summary>
          <ul class="mr-notes">
            {#each run.searches as s (s.id)}<li>“{s.words}”: {num(s.matched)} emails matched, {num(s.read)} read, {num(s.notes)} noted, {num(s.found)} {s.found === 1 ? 'finding' : 'findings'}.{s.problem ? ` ${s.problem}` : ''}</li>{/each}
          </ul>
        </details>
      {/if}
    </section>
  {/if}

  {#if run && run.signals > 0}
    <section class="nm-sec">
      <div class="nm-sec-hd"><span class="sr-label-tight">What it has noted</span><span class="nm-sec-meta">{num(run.signals)}</span></div>
      <p class="mr-p">The raw notes the findings are written from. jkai cannot see these. They are kept until you delete the review.</p>
      {#if data.now?.latest.length && (run.phase !== 'ready' || run.search)}
        <ul class="mr-notes" aria-label="Latest notes">
          {#each data.now.latest as n, i (i)}<li><span class="mr-when">{day(n.day)}</span> {n.about === 'me' ? '' : `${n.about}: `}{n.who ? `${n.who}: ` : ''}{n.what}</li>{/each}
        </ul>
      {/if}
      {#if notes}
        <label class="mr-cap"><span class="field-label">Find in the notes</span><input class="text-input mr-model" type="search" bind:value={find} oninput={() => (showing = 100)} /></label>
        <p class="mr-meta">{num(matching.length)} of {num(notes.length)} notes, newest email first.</p>
        <ul class="mr-notes">
          {#each matching.slice(0, showing) as n (n.key)}<li><span class="mr-when">{day(n.day)}</span> {n.about === 'me' ? '' : `${n.about}: `}{n.who ? `${n.who}: ` : ''}{n.what}{n.feeling ? ` (${n.feeling})` : ''}{n.quote ? ` “${n.quote}”` : ''}</li>{/each}
        </ul>
      {/if}
      {#if notesWrong}<p class="mr-meta" role="alert">The notes did not load. Try again.</p>{/if}
      <div class="mr-acts">
        {#if notes && matching.length > showing}<button class="btn sm" onclick={() => (showing += 200)}>Show more</button>{/if}
        <button class="btn sm" onclick={loadNotes}>{notes ? 'Load the newest notes' : 'Show every note'}</button>
      </div>
    </section>
  {/if}

  {#if run && (data.findings.length || run.phase === 'ready')}
    {#each TIERS as tier (tier.id)}
      {@const list = inTier(tier.id)}
      {#if list.length}
        <section class="nm-sec" data-tier={tier.id}>
          <div class="nm-sec-hd"><span class="sr-label-tight">{tier.label}</span><span class="nm-sec-meta">{list.length}</span></div>
          <p class="mr-p">{tier.what}</p>
          {#if tier.id === 'suggest'}
            <div class="mr-acts">
              <button class="cta" disabled={!!busy} onclick={() => post({ op: 'accept-suggested', seen: list.map((f) => ({ id: f.id, statement: f.statement })) }, 'accept')}>{busy === 'accept' ? 'Accepting…' : `Accept all ${list.length}`}</button>
            </div>
          {/if}
          {#each byTheme(list) as t (t.id)}
            <h3 class="kicker mr-theme">{t.label}</h3>
            <ul class="mr-list">{#each t.list as f (f.id)}{@render finding(f)}{/each}</ul>
          {/each}
        </section>
      {/if}
    {/each}
    {#if !data.findings.length}
      <section class="nm-sec"><p class="mr-p">It found nothing worth remembering.</p></section>
    {/if}
  {/if}

  {#if accepted.length || refused.length}
    <section class="nm-sec">
      <div class="nm-sec-hd"><span class="sr-label-tight">Decided</span><span class="nm-sec-meta">{accepted.length} yes, {refused.length} no</span></div>
      {#if accepted.length}<details><summary>Remembered</summary><ul class="mr-list">{#each accepted as f (f.id)}{@render finding(f)}{/each}</ul></details>{/if}
      {#if refused.length}<details><summary>Said no</summary><ul class="mr-list">{#each refused as f (f.id)}{@render finding(f)}{/each}</ul></details>{/if}
    </section>
  {/if}

  {#if run && (run.phase === 'ready' || run.paused)}
    <section class="nm-sec">
      <div class="nm-sec-hd"><span class="sr-label-tight">When you are done</span></div>
      <p class="mr-p">Deleting the review removes its notes from your email and every finding, decided or not. What you said yes to stays in jkai’s memory.</p>
      <div class="mr-acts">
        {#if sure === 'remove'}
          <button class="btn danger picked" disabled={!!busy} onclick={() => post({ op: 'remove' }, 'remove')}>Yes, delete the review</button>
          <button class="btn" onclick={() => (sure = null)}>Keep it</button>
        {:else if sure === 'undo-all'}
          <button class="btn danger picked" disabled={!!busy} onclick={() => post({ op: 'undo-all' }, 'undo-all')}>{busy === 'undo-all' ? 'Forgetting…' : 'Yes, forget them all'}</button>
          <button class="btn" onclick={() => (sure = null)}>Keep them</button>
        {:else if sure === 'restart'}
          <button class="btn danger picked" disabled={!!busy} onclick={() => post({ op: 'count' }, 'count')}>Yes, delete this one and count again</button>
          <button class="btn" onclick={() => (sure = null)}>Keep it</button>
        {:else}
          <button class="btn danger" onclick={() => (sure = 'remove')}>Delete the review</button>
          {#if accepted.some((f) => !f.replaced && !f.forgotten)}<button class="btn danger" onclick={() => (sure = 'undo-all')}>Forget everything it taught jkai</button>{/if}
          {#if run.phase === 'ready'}<button class="btn" onclick={() => (sure = 'restart')}>Run a new review</button>{/if}
        {/if}
      </div>
    </section>
  {/if}
</PageWrap>

<style>
  .mr-p { margin: 0 0 0.6rem; line-height: 1.5; color: var(--text-secondary); }
  .mr-acts { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin-top: 0.4rem; }
  .mr-cap { display: flex; flex-direction: column; margin-top: 0.8rem; }
  .mr-cap .text-input { flex: none; width: 8rem; }
  .mr-cap .mr-model { width: 26rem; max-width: 100%; }
  .mr-cost { margin-top: 0.6rem; }
  .mr-theme { margin: 1.2rem 0 0.2rem; }
  .mr-list { list-style: none; margin: 0; padding: 0; }
  .mr-row { padding: 0.9rem 0; border-top: 1px solid var(--line-hair); }
  .mr-say { margin: 0; color: var(--text-primary); line-height: 1.5; overflow-wrap: anywhere; }
  .mr-meta { margin: 0.25rem 0 0; font-size: var(--fs-nav); color: var(--text-muted); overflow-wrap: anywhere; }
  .mr-proof { margin: 0.4rem 0 0; padding-left: 1.1rem; font-size: var(--fs-nav); color: var(--text-secondary); overflow-wrap: anywhere; }
  .mr-live { display: flex; gap: 0.6rem; align-items: baseline; margin-top: 0.6rem; color: var(--text-primary); line-height: 1.5; }
  .mr-quiet { color: var(--text-muted); }
  .mr-dot { flex: none; width: 0.55rem; height: 0.55rem; border-radius: 50%; background: var(--accent); animation: mr-beat 1.6s ease-in-out infinite; }
  @keyframes mr-beat { 50% { opacity: 0.25; } }
  @media (prefers-reduced-motion: reduce) { .mr-dot { animation: none; } }
  .mr-notes { list-style: none; margin: 0.6rem 0 0; padding: 0; font-size: var(--fs-nav); color: var(--text-secondary); }
  .mr-notes li { padding: 0.3rem 0; border-top: 1px solid var(--line-hair); overflow-wrap: anywhere; }
  .mr-when { color: var(--text-muted); }
  .mr-scroll { overflow-x: auto; }
  details { margin-top: 0.4rem; }
  summary { cursor: pointer; font-size: var(--fs-nav); color: var(--text-muted); }
  progress { appearance: none; display: block; width: 100%; height: 0.6rem; border: 0; background: var(--line-hair); }
  progress::-webkit-progress-bar { background: var(--line-hair); }
  progress::-webkit-progress-value { background: var(--accent); }
  progress::-moz-progress-bar { background: var(--accent); }
</style>
