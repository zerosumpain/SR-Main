<script lang="ts">
  // What jkai remembers in one group: notes, plans and diary. Every form here
  // posts the group's jid; the server reads and writes by that group's key only.
  import type { PageData } from './$types';
  import { enhance } from '$app/forms';

  type Group = PageData['groups'][number];
  let {
    group,
    noteKinds,
    agreementStatuses,
  }: { group: Group; noteKinds: PageData['noteKinds']; agreementStatuses: PageData['agreementStatuses'] } = $props();

  const KIND_LABEL: Record<string, string> = { person: 'People', news: 'Lately', joke: 'Running jokes', quote: 'Hall of fame', fact: 'Things to know' };
  const KIND_HINT: Record<string, string> = {
    person: 'e.g. Goes by “Big Dave”; always late; supports Spurs.',
    news: 'e.g. Job interview on Monday; off to Lisbon next week.',
    joke: 'e.g. The time the satnav sent everyone to Swindon.',
    quote: 'e.g. “I’ll only have one.”',
    fact: 'e.g. Pub quiz is the first Thursday of the month.',
  };
  const STATUS_LABEL: Record<string, string> = { open: 'Still deciding', settled: 'Agreed', done: 'Done', dropped: 'Dropped' };

  let section = $state<'notes' | 'plans' | 'diary'>('notes');
  let kind = $state<string>('all');
  let find = $state('');
  let newKind = $state<string>('person');
  let newPlanKind = $state<'plan' | 'bet'>('plan');

  const off = $derived(!group.memory || group.readOnly);
  const q = $derived(find.trim().toLowerCase());
  const notes = $derived(
    group.memories.filter(
      (m) => (kind === 'all' || m.kind === kind) && (!q || `${m.subject ?? ''} ${m.content}`.toLowerCase().includes(q)),
    ),
  );
  const counts = $derived(Object.fromEntries(noteKinds.map((k) => [k, group.memories.filter((m) => m.kind === k).length])));
  const livePlans = $derived(group.agreements.filter((a) => a.status === 'open' || a.status === 'settled'));
  const pastPlans = $derived(group.agreements.filter((a) => a.status === 'done' || a.status === 'dropped'));

  function when(iso: string | null): string {
    if (!iso) return '';
    return new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  function day(iso: string): string {
    return new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  }
  const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
    await update({ reset: false });
  };
  const confirmFirst = (msg: string) => ({ cancel }: { cancel: () => void }) => {
    if (!confirm(msg)) cancel();
    return keep();
  };
</script>

<div class="mem">
  {#if off}
    <p class="notice">Memory is {group.readOnly ? 'off because the group is read-only' : 'off'}: nothing new is kept and none of this is used. Turn it on under Behaviour.</p>
  {:else}
    <p class="help">Kept with this group and used only here. jkai adds to it on its own after each conversation; you can add, pin and correct anything. Pinned and your own notes are never changed by jkai.</p>
  {/if}

  <div class="seg" role="tablist">
    <button type="button" class="seg-btn" class:on={section === 'notes'} onclick={() => (section = 'notes')}>Notes <span class="n">{group.memories.length}</span></button>
    <button type="button" class="seg-btn" class:on={section === 'plans'} onclick={() => (section = 'plans')}>Plans <span class="n">{livePlans.length}</span></button>
    <button type="button" class="seg-btn" class:on={section === 'diary'} onclick={() => (section = 'diary')}>Diary <span class="n">{group.episodes.length}</span></button>
  </div>

  {#if section === 'notes'}
    <form method="POST" action="?/addMemory" use:enhance class="add">
      <input type="hidden" name="jid" value={group.jid} />
      <span class="sr-label-tight">Teach it something</span>
      <div class="add-row">
        <select class="nm-text-input" name="kind" bind:value={newKind} aria-label="Kind of note">
          {#each noteKinds as k (k)}<option value={k}>{KIND_LABEL[k] ?? k}</option>{/each}
        </select>
        {#if newKind === 'person' || newKind === 'news'}
          <input class="nm-text-input who" name="subject" maxlength="60" placeholder="Who" aria-label="Who" />
        {/if}
        <input class="nm-text-input grow" name="content" maxlength="300" placeholder={KIND_HINT[newKind]} aria-label="Note" required />
        <button class="nm-save-btn" type="submit">Remember</button>
      </div>
    </form>

    {#if group.memories.length}
      <div class="filters">
        <div class="chips">
          <button type="button" class="fchip" class:on={kind === 'all'} onclick={() => (kind = 'all')}>All {group.memories.length}</button>
          {#each noteKinds as k (k)}
            {#if counts[k]}<button type="button" class="fchip" class:on={kind === k} onclick={() => (kind = k)}>{KIND_LABEL[k] ?? k} {counts[k]}</button>{/if}
          {/each}
        </div>
        <input class="nm-text-input find" type="search" placeholder="Find a note" bind:value={find} aria-label="Find a note" />
      </div>
      <ul class="notes">
        {#each notes as m (m.id)}
          <li class:pinned={m.pinned}>
            <span class="kind-tag">{KIND_LABEL[m.kind] ?? m.kind}</span>
            <p>{#if m.subject}<strong>{`${m.subject}: `}</strong>{/if}{m.content}</p>
            <span class="badges">
              {#if m.source === 'owner'}<span class="tag">yours</span>{/if}
              {#if m.pinned}<span class="tag">pinned</span>{/if}
            </span>
            <span class="acts">
              <form method="POST" action="?/pinMemory" use:enhance={keep}>
                <input type="hidden" name="jid" value={group.jid} />
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="pinned" value={m.pinned ? 'false' : 'true'} />
                <button class="row-link" type="submit" title={m.pinned ? 'Let jkai update it' : 'jkai will never change or drop it'}>{m.pinned ? 'Unpin' : 'Pin'}</button>
              </form>
              <form method="POST" action="?/deleteMemory" use:enhance={keep}>
                <input type="hidden" name="jid" value={group.jid} />
                <button class="row-link danger" type="submit" name="id" value={m.id}>Delete</button>
              </form>
            </span>
          </li>
        {:else}
          <li class="empty">No notes match.</li>
        {/each}
      </ul>
      <form method="POST" action="?/clearMemories" use:enhance={confirmFirst(`Delete all ${group.memories.length} notes for this group?`)} class="foot">
        <input type="hidden" name="jid" value={group.jid} />
        <button class="row-link danger" type="submit">Delete all notes</button>
      </form>
    {:else}
      <p class="empty-state">No notes yet. Start with nicknames, a running joke or two, and who is who: it makes jkai feel like part of the group from the first reply.</p>
    {/if}
  {/if}

  {#if section === 'plans'}
    <details class="add">
      <summary class="sr-label-tight">Add a plan or a bet</summary>
      <form method="POST" action="?/addAgreement" use:enhance class="plan-form sr-grid" data-kind="tiles" style="--layout-tile-min: 12rem">
        <input type="hidden" name="jid" value={group.jid} />
        <label class="field"><span class="sr-label-tight">Kind</span>
          <select class="nm-text-input" name="kind" bind:value={newPlanKind}>
            <option value="plan">Plan</option>
            <option value="bet">Bet or prediction</option>
          </select>
        </label>
        <label class="field"><span class="sr-label-tight">{newPlanKind === 'bet' ? 'The claim' : 'What'}</span><input class="nm-text-input" name="what" maxlength="200" placeholder={newPlanKind === 'bet' ? 'e.g. Spurs finish top four' : 'e.g. Drinks for Sam’s birthday'} required /></label>
        <label class="field"><span class="sr-label-tight">Who</span><input class="nm-text-input" name="who" placeholder="Names, comma-separated" /></label>
        <label class="field"><span class="sr-label-tight">{newPlanKind === 'bet' ? 'Settles (UK)' : 'When (UK)'}</span><input class="nm-text-input" type="datetime-local" name="due" /></label>
        <label class="field"><span class="sr-label-tight">{newPlanKind === 'bet' ? 'Stake' : 'Still to decide'}</span><input class="nm-text-input" name="open" maxlength="200" placeholder={newPlanKind === 'bet' ? 'e.g. loser buys a round' : 'e.g. venue'} /></label>
        <div class="field end"><button class="nm-save-btn" type="submit">{newPlanKind === 'bet' ? 'Add bet' : 'Add plan'}</button></div>
      </form>
    </details>
    {#if group.agreements.length}
      <ul class="plans">
        {#each [...livePlans, ...pastPlans] as a (a.id)}
          <li class="plan" class:past={a.status === 'done' || a.status === 'dropped'}>
            <div class="plan-main">
              <strong>{#if a.kind === 'bet'}<span class="bet-tag">Bet</span> {/if}{a.what}</strong>
              <p class="plan-meta">
                {#if a.dueAt}<span>{a.kind === 'bet' ? 'settles ' : ''}{when(a.dueAt)}</span>{/if}
                {#if a.place}<span>{a.place}</span>{/if}
                {#if a.who.length}<span>{a.who.join(', ')}</span>{/if}
                {#if a.nudges}<span>reminded {a.nudges}×</span>{/if}
              </p>
              {#if a.open}<p class="open">{a.kind === 'bet' ? 'Stake' : 'Still to decide'}: {a.open}</p>{/if}
              {#if a.outcome}<p class="outcome">Outcome: {a.outcome}</p>{/if}
            </div>
            <div class="plan-acts">
              <form method="POST" action="?/setAgreementStatus" use:enhance={keep}>
                <input type="hidden" name="jid" value={group.jid} />
                <input type="hidden" name="id" value={a.id} />
                <select class="nm-text-input status s-{a.status}" name="status" value={a.status} aria-label="Status" onchange={(e) => (e.currentTarget as HTMLSelectElement).form?.requestSubmit()}>
                  {#each agreementStatuses as st (st)}<option value={st}>{STATUS_LABEL[st] ?? st}</option>{/each}
                </select>
              </form>
              <form method="POST" action="?/deleteAgreement" use:enhance={keep}>
                <input type="hidden" name="jid" value={group.jid} />
                <button class="row-link danger" type="submit" name="id" value={a.id}>Delete</button>
              </form>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="empty-state">No plans or bets yet. When the group agrees to do something, jkai notes it here and reminds them nearer the time; bold predictions go on record and are called in when they are due.</p>
    {/if}
  {/if}

  {#if section === 'diary'}
    {#if group.episodes.length}
      <ol class="diary">
        {#each group.episodes as e (e.id)}
          <li>
            <div class="diary-hd">
              <span class="d-day">{day(e.startedAt)}</span>
              <span class="meta">{e.messageCount} messages{e.mood ? ` · ${e.mood}` : ''}</span>
              <form method="POST" action="?/deleteEpisode" use:enhance={keep}>
                <input type="hidden" name="jid" value={group.jid} />
                <button class="row-link danger" type="submit" name="id" value={e.id}>Delete</button>
              </form>
            </div>
            <p>{e.summary}</p>
            {#if e.topics.length}<div class="topics">{#each e.topics as t (t)}<span class="tag">{t}</span>{/each}</div>{/if}
            {#each e.highlights as hl (hl)}<blockquote>{hl}</blockquote>{/each}
          </li>
        {/each}
      </ol>
    {:else}
      <p class="empty-state">The diary fills in on its own: after each lull of 45 minutes, jkai writes up what the group talked about. It uses it to call back to earlier conversations.</p>
    {/if}
  {/if}
</div>

<style>
  .mem { display: flex; flex-direction: column; gap: 0.9rem; }
  .help { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .notice { margin: 0; padding: 0.55rem 0.8rem; border: 1px solid var(--warn); font-size: var(--fs-body-sm); }
  .empty-state { margin: 0; padding: 1rem; border: 1px dashed var(--line-strong); font-size: var(--fs-body-sm); color: var(--text-secondary); }

  .seg { display: inline-flex; border: 1px solid var(--line-strong); align-self: flex-start; }
  .seg-btn { background: none; border: 0; padding: 7px 14px; font-family: var(--font-mono); font-size: var(--fs-label-xs); letter-spacing: 0.1em; text-transform: uppercase; color: var(--text-muted); cursor: pointer; }
  .seg-btn + .seg-btn { border-left: 1px solid var(--line-strong); }
  .seg-btn.on { background: var(--text-primary); color: var(--bg); }
  .seg-btn .n { margin-left: 0.35rem; opacity: 0.7; }

  .add { display: flex; flex-direction: column; gap: 0.4rem; border: 1px solid var(--line-hair); padding: 0.7rem 0.8rem; }
  details.add summary { cursor: pointer; }
  .add-row { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
  .add-row select { width: auto; }
  .add-row .who { width: 9rem; }
  .add-row .grow { flex: 1; min-width: 14rem; }

  .filters { display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; align-items: center; justify-content: space-between; }
  .chips { display: flex; flex-wrap: wrap; gap: 0.35rem; }
  .fchip { background: none; border: 1px solid var(--line-hair); border-radius: 100px; padding: 0.2rem 0.65rem; font: inherit; font-size: var(--fs-body-sm); color: var(--text-secondary); cursor: pointer; text-transform: none; letter-spacing: normal; }
  .fchip.on { background: var(--text-primary); border-color: var(--text-primary); color: var(--bg); }
  .find { width: 14rem; }

  .notes { list-style: none; margin: 0; padding: 0; }
  .notes li { display: grid; grid-template-columns: 8.5rem 1fr auto auto; gap: 0.75rem; align-items: baseline; padding: 0.5rem 0; border-bottom: 1px solid var(--line-hair); }
  .notes li.pinned { border-left: 2px solid var(--accent-ink); padding-left: 0.5rem; }
  .notes li.empty { display: block; color: var(--text-muted); font-size: var(--fs-body-sm); }
  .notes p { margin: 0; font-size: var(--fs-body-sm); }
  .kind-tag { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); }
  .badges { display: inline-flex; gap: 0.3rem; }
  .acts { display: inline-flex; gap: 0.75rem; }
  .acts form, .plan-acts form, .diary-hd form { display: inline; }
  .tag { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--accent-ink); border: 1px solid var(--accent-ink); padding: 0 0.3rem; border-radius: 2px; }
  .foot { display: flex; justify-content: flex-end; }

  .plan-form { display: grid; gap: 0.6rem 1rem; align-items: end; margin-top: 0.5rem; }
  .field { display: flex; flex-direction: column; gap: 0.25rem; }
  .field input { width: 100%; box-sizing: border-box; }
  .plans { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.5rem; }
  .plan { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.5rem 1rem; border: 1px solid var(--line-strong); padding: 0.7rem 0.8rem; }
  .plan.past { border-color: var(--line-hair); opacity: 0.7; }
  .plan.past strong { text-decoration: line-through; }
  .plan-main { display: flex; flex-direction: column; gap: 0.2rem; min-width: 0; }
  .plan-meta { margin: 0; display: flex; flex-wrap: wrap; gap: 0.25rem 0.75rem; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); }
  .open { margin: 0; font-size: var(--fs-body-sm); color: var(--warn); }
  .outcome { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .bet-tag { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent-ink); border: 1px solid var(--accent-ink); border-radius: 2px; padding: 0 0.3rem; vertical-align: middle; }
  .plan-acts { display: flex; gap: 0.75rem; align-items: center; }
  .status { width: auto; }
  .status.s-open { border-color: var(--warn); }
  .status.s-settled { border-color: var(--success); }

  .diary { list-style: none; margin: 0; padding: 0 0 0 0.9rem; border-left: 2px solid var(--line-strong); display: flex; flex-direction: column; gap: 1rem; }
  .diary li { position: relative; }
  .diary li::before { content: ''; position: absolute; left: calc(-0.9rem - 5px); top: 0.35rem; width: 8px; height: 8px; border-radius: 100px; background: var(--accent); }
  .diary-hd { display: flex; gap: 0.75rem; align-items: baseline; }
  .diary-hd form { margin-left: auto; }
  .d-day { font-family: var(--font-mono); font-size: var(--fs-label); color: var(--text-primary); }
  .meta { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); }
  .diary p { margin: 0.25rem 0 0; font-size: var(--fs-body-sm); line-height: 1.55; }
  .topics { display: flex; flex-wrap: wrap; gap: 0.3rem; margin-top: 0.35rem; }
  blockquote { margin: 0.35rem 0 0; padding-left: 0.6rem; border-left: 2px solid var(--line-hair); font-style: italic; font-size: var(--fs-body-sm); color: var(--text-secondary); }

  @media (max-width: 640px) {
    .notes li { grid-template-columns: 1fr auto; }
    .kind-tag { grid-column: 1 / -1; }
  }
</style>
