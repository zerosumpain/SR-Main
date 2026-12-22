<script lang="ts">
  // How much the group's memory shapes a reply, with a live view of what the
  // next reply would read under the settings being edited (same code as the engine).
  import type { GroupTuning } from '$lib/integrations/whatsapp/group/tuning';
  import type { Recall, Picked } from '$lib/integrations/whatsapp/group/recall';
  import Segmented from '$lib/components/whatsapp-contacts/Segmented.svelte';
  import { CALLBACKS, HISTORY, LIVE_HOURS, MEMORY_WEIGHT } from '$lib/components/whatsapp-contacts/group-guide';
  import { cleanTermList } from '$lib/integrations/whatsapp/group/tuning';

  let {
    tuning = $bindable(),
    recall,
    suggestions = [],
    off,
    offReason,
  }: { tuning: GroupTuning; recall: Recall | null; suggestions?: string[]; off: boolean; offReason: string } = $props();

  const finishedList = $derived(cleanTermList(tuning.finishedTopics));
  function finish(t: string) {
    tuning.finishedTopics = [...finishedList, t].join('\n');
  }
  function reopen(t: string) {
    tuning.finishedTopics = finishedList.filter((x) => x !== t).join('\n');
  }
  const SECTION: Record<Picked['section'], string> = {
    pinned: 'Pinned',
    person: 'People',
    news: 'Lately',
    fact: 'Things to know',
    joke: 'Running jokes',
    quote: 'Hall of fame',
    episode: 'Diary',
    agreement: 'Plans',
    bet: 'Bets',
  };
  const groups = $derived.by(() => {
    const out = new Map<Picked['section'], Picked[]>();
    for (const p of recall?.picked ?? []) out.set(p.section, [...(out.get(p.section) ?? []), p]);
    return [...out.entries()];
  });
  const notePct = $derived(recall && recall.counts.notes ? Math.round((recall.counts.notesUsed / recall.counts.notes) * 100) : 0);
</script>

<section class="block">
  <h3 class="sr-label-tight">How much memory shapes replies</h3>
  <p class="help">Replies follow the conversation as it is now. Memory is background, chosen by what is being talked about and who is talking. Raise it only if replies feel forgetful.</p>
  <div class="grid sr-grid" data-kind="tiles" style="--layout-tile-min: 20rem">
    <Segmented name="tune_memoryWeight" label="Memory weight" options={MEMORY_WEIGHT} bind:value={tuning.memoryWeight} />
    <Segmented name="tune_callbacks" label="Callbacks to running jokes" options={CALLBACKS} bind:value={tuning.callbacks} />
    <Segmented
      name="tune_historyRows"
      label="Recent messages it reads"
      options={HISTORY}
      bind:value={() => String(tuning.historyRows), (v) => (tuning.historyRows = Number(v))}
    />
  </div>
</section>

<section class="block">
  <h3 class="sr-label-tight">Moving on</h3>
  <p class="help">
    Only the live window is the current conversation. A topic nobody has raised in that time is finished: its plans, notes and diary stay out of
    replies, and jkai will not bring it back, remind anyone or joke about it unless a member raises it first.
  </p>
  <Segmented
    name="tune_liveHours"
    label="Live window"
    options={LIVE_HOURS}
    bind:value={() => String(tuning.liveHours), (v) => (tuning.liveHours = Number(v))}
  />
  <label class="field">
    <span class="sr-label-tight">Finished topics</span>
    <textarea class="nm-text-input" rows="3" maxlength="2400" bind:value={tuning.finishedTopics} placeholder="One per line, e.g. hotel booking"></textarea>
    <span class="help">
      Closed for good: nothing about them is read, learned or reminded, and plans about them are dropped. If a member brings one up, jkai follows
      briefly and moves on.
    </span>
  </label>
  {#if finishedList.length}
    <div class="topics">
      <span class="sr-label-tight">Closed</span>
      {#each finishedList as t (t)}<button type="button" class="chip closed" onclick={() => reopen(t)} title="Reopen">{t} ×</button>{/each}
    </div>
  {/if}
  {#if suggestions.length}
    <div class="topics">
      <span class="sr-label-tight">Close one</span>
      {#each suggestions as t (t)}<button type="button" class="chip add" onclick={() => finish(t)}>+ {t}</button>{/each}
    </div>
  {/if}
</section>

<section class="block">
  <div class="hd">
    <h3 class="sr-label-tight">What the next reply would read</h3>
    <span class="meta">Live, as set above</span>
  </div>
  {#if off}
    <p class="help">{offReason} It reads only the recent chat.</p>
  {:else if recall}
    <div class="topics">
      <span class="sr-label-tight">Live in the last {tuning.liveHours}h</span>
      {#each recall.topics as t (t)}<span class="chip">{t}</span>{:else}<span class="help">Nothing: nobody has spoken in the live window, so no topic is in play.</span>{/each}
    </div>
    <div class="meters sr-grid" data-kind="tiles" style="--layout-tile-min: 12rem">
      <div class="meter">
        <span class="sr-label-tight">Notes used</span>
        <b>{recall.counts.notesUsed}<small> of {recall.counts.notes}</small></b>
        <span class="bar" aria-hidden="true"><span style="width: {notePct}%"></span></span>
      </div>
      <div class="meter">
        <span class="sr-label-tight">Diary entries used</span>
        <b>{recall.counts.episodesUsed}<small> of {recall.counts.episodes}</small></b>
      </div>
      <div class="meter">
        <span class="sr-label-tight">Recent messages</span>
        <b>{tuning.historyRows}</b>
      </div>
    </div>
    {#if groups.length}
      <div class="picked">
        {#each groups as [section, items] (section)}
          <div class="pgroup">
            <span class="sr-label-tight">{SECTION[section]} · {items.length}</span>
            <ul>
              {#each items as p, i (i)}
                <li><span class="ptext">{p.text}</span><span class="why">{p.why}</span></li>
              {/each}
            </ul>
          </div>
        {/each}
      </div>
    {:else}
      <p class="help">No memories fit the current conversation, so the next reply reads the chat alone.</p>
    {/if}
    {#if recall.skipped.length}
      <details class="skipped">
        <summary class="sr-label-tight">Kept out · {recall.skipped.length}</summary>
        <ul>
          {#each recall.skipped as p, i (i)}
            <li><span class="ptext">{p.text}</span><span class="why">{p.why}</span></li>
          {/each}
        </ul>
      </details>
    {/if}
  {/if}
</section>

<style>
  .block { display: flex; flex-direction: column; gap: 0.6rem; padding-bottom: 1.1rem; border-bottom: 1px solid var(--line-hair); }
  .block h3 { margin: 0; }
  .hd { display: flex; justify-content: space-between; align-items: baseline; }
  .meta { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--accent-ink); text-transform: uppercase; letter-spacing: 0.08em; }
  .help { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .grid { display: grid; gap: 1rem 1.5rem; }
  .field { display: flex; flex-direction: column; gap: 0.3rem; min-width: 0; }
  .field select { max-width: 16rem; }

  .topics { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }
  .topics .sr-label-tight { margin-right: 0.3rem; }
  .chip { border: 1px solid var(--accent-ink); color: var(--accent-ink); border-radius: 100px; padding: 0.1rem 0.6rem; font-size: var(--fs-body-sm); background: none; font-family: inherit; }
  button.chip { cursor: pointer; }
  .chip { max-width: 100%; overflow-wrap: anywhere; text-align: left; }
  .chip.closed { border-color: var(--text-muted); color: var(--text-secondary); text-decoration: line-through; }
  .chip.add { border-style: dashed; }
  textarea { width: 100%; box-sizing: border-box; resize: vertical; }
  .skipped summary { cursor: pointer; }
  .skipped ul { list-style: none; margin: 0.25rem 0 0; padding: 0; }
  .skipped li { display: flex; justify-content: space-between; gap: 1rem; padding: 0.3rem 0; border-bottom: 1px solid var(--line-hair); font-size: var(--fs-body-sm); color: var(--text-secondary); }

  .meters { display: grid; gap: 0.6rem; }
  .meter { border: 1px solid var(--line-hair); padding: 0.55rem 0.7rem; display: flex; flex-direction: column; gap: 0.2rem; }
  .meter b { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: 1.4rem; line-height: 1.1; }
  .meter small { font-family: var(--font-mono); font-size: var(--fs-label-xs); font-weight: 400; color: var(--text-muted); }
  .bar { height: 4px; background: var(--line-hair); }
  .bar span { display: block; height: 100%; background: var(--accent-ink); }

  .picked { display: flex; flex-direction: column; gap: 0.6rem; }
  .pgroup ul { list-style: none; margin: 0.25rem 0 0; padding: 0; display: flex; flex-direction: column; }
  .pgroup li { display: flex; justify-content: space-between; gap: 1rem; padding: 0.3rem 0; border-bottom: 1px solid var(--line-hair); font-size: var(--fs-body-sm); }
  .pgroup li:last-child { border-bottom: 0; }
  .ptext { min-width: 0; overflow-wrap: anywhere; }
  .why { flex: none; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); white-space: nowrap; }
  @media (max-width: 640px) {
    .pgroup li { flex-direction: column; gap: 0.1rem; }
    .why { white-space: normal; }
  }
</style>
