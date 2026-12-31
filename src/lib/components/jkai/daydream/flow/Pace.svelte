<script lang="ts">
  // How often daydream looks, and what that has used of the ChatGPT allowance.
  // The slider saves when it is let go. `compact` is the front page's tile: the
  // figure and the slider, and nothing under them.
  import { invalidateAll } from '$app/navigation';
  import { postThought } from '$lib/daydream/feed-client';
  import { ago, stamp } from '$lib/daydream/format';
  import { LOOK_SECONDS, STOPS, looksADay, pacesFor, paceWords } from '$lib/daydream/pace';
  import { openBars } from '$lib/daydream/schedule';
  import type { Tracker } from '$lib/daydream/pace.server';
  import { PROPOSALS_MAX } from '$lib/daydream/proposals/proposal';
  import { pctWords } from '$lib/daydream/usage';

  let { tracker, on, compact = false }: { tracker: Tracker; on: boolean; compact?: boolean } = $props();
  const uid = $props.id();

  /** Where he has dragged it to, until the page has it. */
  let picked = $state<number | null>(null);
  let saying = $state<string | null>(null);
  let failed = $state(false);
  const seconds = $derived(picked ?? tracker.seconds);
  const at = $derived(STOPS.findIndex((s) => s === seconds));
  const gpt = $derived(tracker.chatgpt);
  const paces = $derived(pacesFor(seconds, tracker.slowed));
  const open = $derived(openBars(...tracker.hours.mail).reduce((n, b) => n + (b.to - b.from) * 24, 0));
  const most = $derived(looksADay(paces.mail, open));
  /** How many looks the day's limit pays for, at what they have cost this week. */
  const paidFor = $derived(gpt?.perLook ? Math.max(1, Math.round(gpt.today.cap / gpt.perLook)) : null);
  const wide = (n: number, of = 100) => `${Math.min(100, Math.max(0, (n / of) * 100))}%`;

  async function save() {
    const want = seconds;
    if (want === tracker.seconds) return void (picked = null);
    saying = 'Saving…';
    failed = false;
    const r = await postThought({ action: 'set_pace', seconds: want });
    if (r.ok) await invalidateAll();
    failed = !r.ok;
    saying = r.ok ? 'Saved.' : `Not saved: ${r.error}`;
    // Unless he has moved it again since.
    if (picked === want) picked = null;
  }

  let counting = $state(false);
  let notCounted = $state<string | null>(null);
  async function setProposals(perDay: number) {
    counting = true;
    const r = await postThought({ action: 'set_proposals', perDay });
    notCounted = r.ok ? null : `Not saved: ${r.error}`;
    if (r.ok) await invalidateAll();
    counting = false;
  }
</script>

<div class="pace" class:compact class:sr-grid={!compact} data-kind="split" data-ratio="even">
  <div>
    <h2 id="{uid}-used">ChatGPT used</h2>
    {#if !gpt}
      <p class="soft">Daydream is not running on a ChatGPT model just now, so it uses none of the allowance.</p>
    {:else if !gpt.week}
      <p class="soft">ChatGPT did not say how much is left just now, so there is no figure to show. Daydream keeps to short looks until it does.</p>
    {:else}
      <p class="big"><strong>{pctWords(gpt.week.ours)}</strong> <span>of this week's allowance, by daydream</span></p>
      <div class="bar" role="img" aria-label="{pctWords(gpt.week.ours)} used by daydream, {pctWords(gpt.week.used)} used by everything together">
        <span class="all" style:width={wide(gpt.week.used)}></span><span class="ours" style:width={wide(gpt.week.ours)}></span>
      </div>
      {#if !compact}<p class="soft">
        <span class="key ours" aria-hidden="true"></span>Daydream
        <span class="key all" aria-hidden="true"></span>Everything together, {pctWords(gpt.week.used)}{#if gpt.week.resetAt}. Starts again {stamp(new Date(gpt.week.resetAt))}{/if}
      </p>{/if}
      {#if !compact}<dl>
        <div><dt>Today</dt><dd>{pctWords(gpt.today.ours)} of the week <span>It stops at {gpt.today.cap}%</span></dd></div>
        {#if gpt.window}<div><dt>This 5 hours</dt><dd>{pctWords(gpt.window.ours)} <span>It stops at {gpt.window.cap}%</span></dd></div>{/if}
      </dl>
      <p class="soft">Daydream's part is an estimate, from the words it sent and got back. Anything you do in ChatGPT's own Codex is not seen here, which makes this look higher than it is.</p>{/if}
    {/if}
    {#if gpt?.stopped}<p class="stop" role="status"><strong>Stopped for now:</strong> {gpt.stopped}.</p>{/if}
  </div>

  <div>
    <label class="h" for="{uid}-slider">How often it looks</label>
    <p class="big"><output for="{uid}-slider"><strong>{paceWords(seconds)}</strong></output></p>
    <input
      id="{uid}-slider"
      type="range"
      min="0"
      max={STOPS.length - 1}
      step="1"
      value={at}
      aria-valuetext={paceWords(seconds)}
      oninput={(e) => { picked = STOPS[Number(e.currentTarget.value)]; saying = null; }}
      onchange={save}
    />
    <p class="ends" aria-hidden="true"><span>Once a day</span><span>Every 30 seconds</span></p>
    <p class="said" class:failed role="status">{saying ?? ''}</p>
    {#if tracker.slowed}
      <p>While you have an ambition on, your email and what goes together are looked at half as often, to pay for the looks at it. Email with a date close still goes at the full pace. Four turns in five of its own question go to an ambition.</p>
    {/if}
    {#if !compact}
    <p>
      {#if paces.mail < LOOK_SECONDS}A look takes about a minute, so this is one straight after another.{:else}Up to {most.toLocaleString('en-GB')} {most === 1 ? 'look' : 'looks'} a day, from {tracker.hours.mail[0]} to {tracker.hours.mail[1]}.{/if}
      {#if gpt?.perLook && paidFor}A look that finds something to read uses {gpt.perLook < 0.1 ? '' : 'about '}{pctWords(gpt.perLook)} of the week, so {paidFor < most ? `the day's ${gpt.today.cap}% pays for about ${paidFor.toLocaleString('en-GB')}` : `at most about ${pctWords(gpt.perLook * most)} a day`}.{/if}
      New things are looked at first. Older email waits its turn, so the day's allowance is not gone by the morning.
    </p>
    <p class="soft">
      That is your email, calendar and documents. What goes together: {paceWords(paces.joined).toLowerCase()}. Its own question: {paceWords(paces.question).toLowerCase()}.
      {on ? `${tracker.looksToday} ${tracker.looksToday === 1 ? 'look' : 'looks'} today, the last ${ago(tracker.lastLook)}.` : 'Daydream is paused, so it is not looking at all.'}
    </p>
    <div class="deep">
      <p class="h" id="{uid}-deep">Thought through, a day</p>
      <div class="seg" role="group" aria-labelledby="{uid}-deep">
        {#each Array.from({ length: PROPOSALS_MAX + 1 }, (_, i) => i) as i (i)}<button type="button" aria-pressed={tracker.proposals.perDay === i} disabled={counting} onclick={() => setProposals(i)}>{i || 'None'}</button>{/each}
      </div>
      <p>The best of what it spots goes to the engine behind jkai's long answers, which comes back with a proposal or tells it to drop the idea. {tracker.proposals.today} so far today. {#if gpt}Each has used {tracker.proposals.each === null ? 'an unknown part of the week so far; expect one to three percent' : `about ${pctWords(tracker.proposals.each)} of the week`}, inside the same daily limit.{/if} Any you ask for are on top.</p>
      {#if notCounted}<p class="said failed" role="alert">{notCounted}</p>{/if}
    </div>
    {/if}
  </div>
</div>

<style>
  .pace {
    --cols-phone: 1;
    gap: 28px clamp(28px, 5vw, 72px);
    padding: 20px 0;
    border-top: 1px solid var(--line-strong);
    border-bottom: 1px solid var(--line);
  }
  .pace > div {
    min-width: 0;
  }
  .compact {
    display: grid;
    gap: 14px;
    padding: 0;
    border: 0;
  }
  .compact .said:empty {
    display: none;
  }
  .deep {
    margin-top: 18px;
    padding-top: 16px;
    border-top: 1px solid var(--line);
  }
  .deep .seg {
    margin-top: 8px;
  }
  h2,
  .h {
    display: block;
    margin: 0;
    font: inherit;
    font-size: var(--fs-body-sm);
    font-weight: 600;
  }
  p {
    margin: 10px 0 0;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .big {
    margin-top: 4px;
  }
  .big strong {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
    font-variant-numeric: tabular-nums;
  }
  .soft,
  dd span {
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .bar {
    position: relative;
    height: 12px;
    margin-top: 14px;
    background: var(--surface-sunken);
    border: 1px solid var(--line-strong);
  }
  .bar span {
    position: absolute;
    inset: 0 auto 0 0;
  }
  .all {
    background: var(--text-muted);
  }
  .ours {
    background: var(--accent);
  }
  /* A sliver he can see, for a part too small to draw. */
  .bar .ours {
    min-width: 3px;
  }
  .key {
    display: inline-block;
    width: 10px;
    height: 10px;
    margin-right: 6px;
  }
  .key.all {
    margin-left: 14px;
  }
  dl {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 32px;
    margin: 14px 0 0;
  }
  dt {
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
  dd span {
    display: block;
  }
  .stop {
    padding: 10px 14px;
    background: var(--surface-sunken);
  }
  input {
    display: block;
    width: 100%;
    height: 44px;
    margin: 6px 0 0;
    accent-color: var(--accent);
    cursor: pointer;
  }
  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .ends {
    display: flex;
    justify-content: space-between;
    margin: 0;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  .said {
    min-height: 1.5em;
    margin-top: 4px;
    font-size: var(--fs-body-sm);
  }
  .said.failed {
    font-weight: 600;
    color: var(--accent-text);
  }
</style>
