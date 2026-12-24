<script lang="ts">
  // One piece of work on the desk: what it is and where from, what it is for,
  // and the one thing to do about it. Everything that changes something asks
  // once, in the row, saying what will happen; nothing here opens a dialog.
  import { tick } from 'svelte';
  import { full, plural } from '$lib/now/maths';
  import { ORIGIN, type Work } from '$lib/releases/desk';
  import type { DeskAct } from './desk-act';

  interface Props {
    /** On the idea's own page, which has said its words already. */
    alone?: boolean;
    work: Work;
    now: string;
    /** Something on the page is being done. */
    busy: boolean;
    /** Resolves when it is over; the page says how it went. */
    act: (what: DeskAct) => Promise<boolean>;
  }
  let { work: w, now, busy, act, alone = false }: Props = $props();

  type Ask = 'merge' | 'close' | 'good' | 'back' | 'drop' | 'start' | 'yes' | 'no' | 'later';
  let ask = $state<Ask | null>(null);
  let why = $state('');
  let working = $state(false);
  let row: HTMLElement;

  const p = $derived(w.pull);
  const bare = $derived(alone && !p);
  const failing = $derived(p?.checks.filter((c) => ['failure', 'error', 'cancelled', 'timed_out', 'action_required', 'startup_failure'].includes(c.state)) ?? []);
  const passed = $derived(p?.checks.filter((c) => c.state === 'success').length ?? 0);

  function since(iso: string): string {
    const mins = Math.max(0, Math.round((Date.parse(now) - Date.parse(iso)) / 60_000));
    if (mins < 60) return `${mins || 1} min ago`;
    const hours = Math.round(mins / 60);
    if (hours < 36) return `${hours} ${plural(hours, 'hour')} ago`;
    const days = Math.round(hours / 24);
    return `${days} days ago`;
  }

  async function open(next: Ask | null) {
    const from = ask;
    ask = next;
    await tick();
    // To the safe choice or the box to type in; and back to what was pressed.
    const to = next ? (next === 'back' || next === 'no' ? 'textarea' : '[data-no]') : `[data-ask="${from}"]`;
    row.querySelector<HTMLElement>(to)?.focus();
  }

  async function go() {
    if (!ask) return;
    const what: DeskAct | null =
      ask === 'drop' ? (w.drop ? { action: 'drop', slug: w.drop } : null) :
      ask === 'start' ? (w.start ? { action: 'start', slug: w.start } : null) :
      ask === 'yes' || ask === 'no' || ask === 'later' ? (w.suggestion ? { action: 'suggestion', id: w.suggestion, answer: ask, why } : null) :
      ask === 'good' || ask === 'back'
        ? w.answer ? { action: 'answer', slug: w.answer, good: ask === 'good', why } : null
        : p ? { action: ask, repo: p.repo, number: p.number, sha: p.headSha } : null;
    if (!what) return;
    working = true;
    const done = await act(what);
    working = false;
    if (done) { ask = null; why = ''; }
  }

  const SAYS: Record<Ask, string> = $derived({
    merge: p?.consequence ?? '',
    close: 'It closes without merging. The branch is kept, so it can be reopened.',
    good: 'It is marked as good, and the next Claude Code session on the site queue merges it.',
    back: 'It goes back to the queue with this note, for the next Claude Code session.',
    start: 'Claude Code builds it on the home server and opens a pull request for you to test. It never merges, and it stops at $30 of use.',
    yes: 'It joins the queue for Claude Code. Nothing is built until you start it or a session takes it.',
    no: 'It is not suggested again.',
    later: w.suggestion?.startsWith('note:') ? 'It is put aside. The daily review may come back to it another month.' : 'It moves down the list.',
    drop: 'Nobody has started it. It leaves the queue, and you can ask for it again.',
  });
  const DO: Record<Ask, string> = { merge: 'Merge it', close: 'Close it', good: 'It is good', back: 'Send it back', start: 'Start it', drop: 'Take it out', yes: 'Yes, do it', no: 'No', later: 'Not now' };
</script>

<li class="row" class:yours={w.group === 'you'} id={w.key} bind:this={row}>
  <div class="tag-col"><span class="kind" data-paint={ORIGIN[w.origin].paint}>{ORIGIN[w.origin].label}</span></div>
  <div class="words">
    {#if !bare}
    <h3>{#if p}<a href={p.url} target="_blank" rel="noopener">{w.title}</a>{:else if w.home}<a href={w.home}>{w.title}</a>{:else}{w.title}{/if}</h3>
    {#if w.promise && !w.suggestion}<p>{w.promise}.</p>{:else if w.why}<p class="short">{w.why}</p>{/if}
    {/if}
    <p class="facts">
      {#if w.repo}<b>{w.repo}</b>{/if}
      {#if p}<span>#{p.number}</span>{/if}
      {#if w.from}<span>{w.from}</span>{/if}
      <span>{since(p?.createdAt ?? w.at)}</span>
      {#if p}
        <span><span class="add">+{full(p.additions)}</span> <span class="del">−{full(p.deletions)}</span> in {full(p.changedFiles)} {plural(p.changedFiles, 'file')}</span>
        {#if failing.length}
          <span class="bad">Failed: {#each failing as c, i (i)}{i ? ', ' : ''}{#if c.url}<a href={c.url} target="_blank" rel="noopener">{c.name}</a>{:else}{c.name}{/if}{/each}</span>
        {:else if passed}<span>{passed} {plural(passed, 'check')} passed</span>{:else if !p.checks.length}<span>No checks</span>{/if}
        {#if p.touchesSchema}<span class="tag t-watch">Changes the database</span>{/if}
      {/if}
      {#if p && w.home && !alone}<a href={w.home}>The idea</a>{/if}
    </p>
    {#if w.note}<p class="note-line"><b>Last note.</b> {w.note}</p>{/if}
    {#if !bare && (p?.body.trim() || p?.files.length || w.mustHave.length || (w.promise && w.why))}
      <details>
        <summary>What is in it</summary>
        <div class="inside">
          {#if w.promise && w.why}<p>{w.suggestion ? `It worked if: ${w.promise}, a month after it is live.` : w.why}</p>{/if}
          {#if w.mustHave.length}<h4>It must</h4><ul class="must">{#each w.mustHave as m, i (i)}<li>{m}</li>{/each}</ul>{/if}
          {#if p?.body.trim()}<pre>{p.body.trim()}</pre>{/if}
          {#if p?.files.length}
            <table><tbody>{#each p.files as f (f.path)}<tr><th scope="row">{f.path}</th><td class="add">+{full(f.additions)}</td><td class="del">−{full(f.deletions)}</td></tr>{/each}</tbody></table>
            {#if p.files.length < p.changedFiles}<p>The first {p.files.length} of {full(p.changedFiles)} files. The rest are on GitHub.</p>{/if}
          {/if}
        </div>
      </details>
    {/if}
  </div>

  <div class="do">
    <p class="step" class:bad={w.trouble}>{w.step}</p>
    {#if ask}
      <div class="ask" role="group" aria-label="{DO[ask]}: {w.title}">
        {#if ask === 'back'}<label>What is wrong with it?<textarea class="text-input" rows="3" maxlength="500" bind:value={why}></textarea></label>{/if}
        {#if ask === 'no'}<label>Why not? You can leave this empty.<textarea class="text-input" rows="2" maxlength="300" bind:value={why}></textarea></label>{/if}
        <p>{SAYS[ask]}{#if ask === 'merge' && p?.touchesSchema}{' '}It changes the database, which a rollback does not undo.{/if}</p>
        <div class="btns">
          <button type="button" class="cta" disabled={busy || (ask === 'back' && !why.trim())} onclick={go}>{working ? 'Working…' : DO[ask]}</button>
          <button type="button" class="btn" data-no disabled={working} onclick={() => open(null)}>{w.suggestion ? 'Back' : 'Not now'}</button>
        </div>
      </div>
    {:else}
      <div class="btns">
        {#if w.test}<a class="btn sm" href={w.test} target="_blank" rel="noopener">Test it</a>{/if}
        {#if p?.verdict.ready}<button type="button" class="btn sm" data-ask="merge" disabled={busy} onclick={() => open('merge')}>Merge</button>{/if}
        {#if w.answer && !p}<button type="button" class="btn sm" data-ask="good" disabled={busy} onclick={() => open('good')}>It is good</button>{/if}
        {#if w.answer}<button type="button" class="btn sm" data-ask="back" disabled={busy} onclick={() => open('back')}>Send it back</button>{/if}
        {#if w.suggestion}{#each ['yes', 'later', 'no'] as const as a (a)}<button type="button" class="btn sm" data-ask={a} disabled={busy} onclick={() => open(a)}>{DO[a]}</button>{/each}{/if}
        {#if w.start}<button type="button" class="btn sm" data-ask="start" disabled={busy} onclick={() => open('start')}>Start it</button>{/if}
        {#if w.drop}<button type="button" class="btn sm" data-ask="drop" disabled={busy} onclick={() => open('drop')}>Take it out</button>{/if}
        {#if p}<button type="button" class="btn sm" data-ask="close" disabled={busy} onclick={() => open('close')}>Close</button>{/if}
      </div>
    {/if}
  </div>
</li>

<style>
  .row { display: flex; gap: 14px 18px; padding: 18px 0 20px; border-bottom: 1px solid var(--line-strong); scroll-margin-top: calc(var(--site-nav-height, 48px) + 16px); }
  .row:target { background: var(--surface-sunken); }
  .tag-col { flex: none; width: 6.25rem; padding-top: 2px; }
  .kind { --on: var(--c-ink); display: inline-block; padding: 3px 8px 4px; background: var(--paint); color: var(--on); font-size: var(--fs-label); font-weight: 700; line-height: 1.2; }
  [data-paint='orange'] { --paint: var(--c-orange); }
  [data-paint='paper'] { --paint: var(--c-paper); }
  [data-paint='ink'] { --paint: var(--c-ink); --on: var(--c-paper); outline: 1px solid var(--line-strong); }
  [data-paint='rust'] { --paint: var(--c-rust); --on: var(--c-paper); }
  .words { flex: 1; min-width: 0; }
  h3 { margin: 0; font-family: var(--font-body); font-size: var(--fs-body-lg); font-weight: 700; line-height: 1.28; letter-spacing: 0; text-transform: none; overflow-wrap: anywhere; }
  h3 a { color: var(--text-primary); text-decoration: none; }
  h3 a:hover { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 0.16em; }
  p { margin: 0; }
  .words > p { margin-top: 5px; font-size: var(--fs-body-sm); line-height: 1.5; color: var(--text-secondary); overflow-wrap: anywhere; }
  .short { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
  .words > .facts { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; margin-top: 8px; font-size: var(--fs-label); color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .facts b, .note-line b { color: var(--text-primary); }
  .facts a { color: var(--accent-ink); text-underline-offset: 3px; }
  .add { color: var(--success); }
  .del, .bad { color: var(--error); }
  .bad a { color: inherit; }

  .do { flex: 0 0 clamp(240px, 25vw, 340px); display: grid; align-content: start; gap: 11px; }
  .step { font-size: var(--fs-body-sm); font-weight: 700; line-height: 1.35; }
  .row:not(.yours) .step { font-weight: 400; color: var(--text-secondary); }
  .btns { display: flex; flex-wrap: wrap; gap: 8px; }
  .ask { display: grid; gap: 11px; padding: 14px; background: var(--surface-sunken); border-left: 6px solid var(--accent); font-size: var(--fs-label); line-height: 1.5; }
  .ask label { display: grid; gap: 6px; font-weight: 700; }
  textarea { width: 100%; font-family: var(--font-body); font-size: var(--fs-body); font-weight: 400; resize: vertical; }

  details { margin-top: 9px; }
  summary { width: fit-content; font-size: var(--fs-label); color: var(--text-secondary); cursor: pointer; }
  summary:hover { color: var(--text-primary); }
  .inside { display: grid; gap: 12px; padding-top: 12px; font-size: var(--fs-label); line-height: 1.55; color: var(--text-secondary); }
  .inside > * { min-width: 0; overflow-wrap: anywhere; }
  h4 { margin: 0 0 -8px; font-family: var(--font-body); font-size: var(--fs-label); font-weight: 700; color: var(--text-primary); }
  .must { margin: 0; padding-left: 1.2em; }
  pre { max-height: 420px; margin: 0; padding: 12px 14px; overflow: auto; background: var(--surface-sunken); font-family: var(--font-body); font-size: var(--fs-label); white-space: pre-wrap; }
  table { width: 100%; border-collapse: collapse; font-family: var(--font-code); font-size: var(--fs-label-xs); }
  th { font-weight: 400; text-align: left; overflow-wrap: anywhere; }
  th, td { padding: 5px 0 5px 10px; border-top: 1px solid var(--line-hair); }
  th { padding-left: 0; }
  td { text-align: right; white-space: nowrap; }
  @media (max-width: 860px) {
    .row { flex-direction: column; }
    .tag-col { width: auto; padding: 0; }
    .do { flex: none; }
    .btns > :global(*) { min-height: 44px; }
  }
</style>
