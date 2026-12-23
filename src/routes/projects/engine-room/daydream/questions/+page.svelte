<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // Questions — the channel × outcome schedule the think loop rotates through. The clock, the
  // grid, the skip reasons and the upcoming slots are all read from the feature's own module
  // (daydream/think/questions.ts) by the layout load; nothing here is a copy.
  import LeafHead from '../../components/LeafHead.svelte';
  import PageFoot from '../../components/PageFoot.svelte';
  import Band from '../../components/kit/Band.svelte';
  import Masthead from '../../components/kit/Masthead.svelte';
  import Split from '../../components/kit/Split.svelte';
  import Wall from '../../components/kit/Wall.svelte';
  import Stat from '../../components/viz/Stat.svelte';
  import Stats from '../../components/viz/Stats.svelte';
  import ThoughtClock from '../../components/art/daydream/ThoughtClock.svelte';
  import TwoRooms from '../../components/art/daydream/TwoRooms.svelte';
  import { DAYDREAM_COPY as C, SITUATION_ROWS } from '../../lib/daydream';
  import { app } from '../../lib/appState.svelte';

  let { data } = $props();
  const f = $derived(data.facts.daydream);
  const eli = $derived(app.narrative === 'eli5');
  const t = (x: { plain: string; eng: string }) => (eli ? x.plain : x.eng);

  const skipWhy = $derived(new Map(f.skipped.map((s) => [`${s.channel}|${s.outcome}`, s.why])));
  const scheduled = (c: string, o: string) => f.schedule[c]?.includes(o) ?? false;
  const channelLabel = $derived(new Map<string, string>(f.channels.map((c) => [c.id, c.label])));
  const outcomeLabel = $derived(new Map<string, string>(f.outcomes.map((o) => [o.id, o.label])));
  const asked = $derived(f.channels.reduce((n, c) => n + f.outcomes.filter((o) => scheduled(c.id, o.id)).length, 0));

  let cell = $state<{ c: string; o: string } | null>(null);
  const cellInfo = $derived.by(() => {
    if (!cell) return null;
    const on = scheduled(cell.c, cell.o);
    const why = skipWhy.get(`${cell.c}|${cell.o}`);
    return {
      c: channelLabel.get(cell.c) ?? cell.c, o: outcomeLabel.get(cell.o) ?? cell.o, on,
      text: on ? 'On the schedule. When the clock lands here, a cycle starts from this part of my life looking for this kind of thing.'
        : why ? `Never asked, because ${why}.` : 'Not on the schedule this period.',
    };
  });

  const privateChannels = $derived(f.channels.filter((c) => c.id !== 'research').map((c) => c.label));
</script>
<svelte:head><title>Questions — Daydream — The Engine Room</title></svelte:head>
<Wall><Layout>
{#snippet head()}
<LeafHead part="daydream" title="Questions" line={C.questions.line.eng} lineEli5={C.questions.line.plain}>
  {#snippet art()}
    <ThoughtClock upcoming={f.upcoming} {channelLabel} {outcomeLabel} cadence={f.cadenceMinutes} activeHours={f.activeHours} />
  {/snippet}
</LeafHead>
{/snippet}
<Band ground="ink" label="The rhythm">
  <Split>
    {#snippet intro()}<Masthead stack kicker="The rhythm" lines={['Small, often,', 'and only when', 'I’m awake']} strap={t(C.questions.why)} />{/snippet}
    <Stats min={210}>
      <Stat value={f.cadenceMinutes} unit="min" label="between one thought and the next" lead />
      <Stat value={`${f.activeHours.start}–${f.activeHours.end}`} label="the waking hours it thinks in, UK time" lead />
      <Stat value={f.maxToolCalls} label="tool calls a single thought may make, at most" lead />
      <Stat value={f.maxNotesPerCycle} label="notes a single thought may write, at most" lead />
    </Stats>
  </Split>
</Band>

<Band ground="cream" label="The schedule">
  <Masthead kicker="The schedule" lines={['Where it starts,', 'and what it’s after']} strap={eli
      ? 'Down the side, the parts of my life a thought can start from. Along the top, what it hopes to find. A filled square is a question it asks. Tap any square to see why.'
      : 'Rows are channels, columns outcomes. Filled cells are on the clock-keyed schedule; empty cells are excluded by the skip table, each with its reason. Select a cell.'} />

  <div class="q-wrap">
    <div class="q-grid" style="--n:{f.outcomes.length}" role="grid" aria-label="Channels against outcomes">
      <span aria-hidden="true"></span>
      {#each f.outcomes as o (o.id)}<span class="q-col" class:hot={cell?.o === o.id}>{o.label}</span>{/each}
      {#each f.channels as c (c.id)}
        <span class="q-row" class:hot={cell?.c === c.id}>{c.label}</span>
        {#each f.outcomes as o (o.id)}
          {@const on = scheduled(c.id, o.id)}
          <button class="q-cell" class:on class:sel={cell?.c === c.id && cell?.o === o.id}
            aria-label="{c.label} towards {o.label}: {on ? 'asked' : 'never asked'}"
            onclick={() => (cell = cell?.c === c.id && cell?.o === o.id ? null : { c: c.id, o: o.id })}>
          </button>
        {/each}
      {/each}
    </div>
  </div>

  <div class="q-why" aria-live="polite">
    {#if cellInfo}
      <p class="title">{cellInfo.c}, {cellInfo.o.toLowerCase()}: {cellInfo.on ? 'asked' : 'never asked'}</p>
      <p class="say">{cellInfo.text}</p>
    {:else}
      <p class="title">{asked} of {f.pairCount} are asked</p>
      <p class="say">{f.skipped.length} are ruled out on purpose, each with a reason. Pick a square.</p>
    {/if}
  </div>
</Band>

<Band ground="pale" label="Right now">
  <Split top>
    {#snippet intro()}
      <div class="stacked">
        <Masthead stack kicker="Right now" lines={['It reads my day', 'before it thinks']} strap={t(C.questions.situation)} />
        <p class="sub">{t(C.questions.capabilities)}</p>
        <Stat value={f.capabilitiesKnown} label="things the site already does, listed in every prompt" lead />
      </div>
    {/snippet}
    <ol class="er-list" aria-label="What the Right now card holds">
      {#each SITUATION_ROWS as row, i (i)}<li class="numbered"><b aria-hidden="true">{i + 1}</b><p>{t(row)}</p></li>{/each}
    </ol>
  </Split>
</Band>

<Band ground="ink" label="Running the numbers">
  <Masthead kicker="Running the numbers" lines={['Tested once,', 'not twice']} strap={t(C.questions.correlate)} />
  <Stats min={220}>
    <Stat value={f.correlate.series} label="day series it can test against each other" lead />
    <Stat value={`${f.correlate.minDays}–${f.correlate.maxDays}`} unit="days" label="of history a single test may span" lead />
    <Stat value={f.correlate.retestDays} unit="days" label="before a tested pair may be tested again without new data" lead />
    <Stat value={f.correlate.summaryEveryDays} unit="days" label="between summaries of everything it has tested" lead />
  </Stats>
</Band>

<Band ground="cream" label="Private or the web" fade>
  <Masthead kicker="Two kinds of thought" lines={['Private or the web,', 'never both']} strap={t(C.questions.privacy)} />
  <TwoRooms {privateChannels} privateTools={f.tools.private} webTools={f.tools.web} />
</Band>

<Band ground="olive" label="One interest at a time">
  <Split>
    {#snippet intro()}<Masthead stack kicker="On the web" lines={['One interest', 'at a time']} strap={t(C.questions.interests)} />{/snippet}
    <Stats min={210}>
      <Stat value={f.interests.restDays} unit="days" label="an interest rests after a visit" lead />
      <Stat value={f.interests.declinedRestDays} unit="days" label="it rests after I’ve said no to it twice" lead />
    </Stats>
  </Split>
</Band>

<PageFoot />
</Layout></Wall>

<style>
  .stacked { display: grid; gap: 28px; }
  .numbered { grid-template-columns: 40px minmax(0, 1fr); align-items: baseline; }

  .q-wrap { overflow-x: auto; margin-inline: calc(-1 * var(--gutter)); padding: 4px var(--gutter) 10px; }
  .q-grid { display: grid; grid-template-columns: max-content repeat(var(--n), minmax(72px, 1fr)); gap: 6px; align-items: end; min-width: max-content; }
  .q-col { width: min-content; justify-self: center; padding-bottom: 6px; font-size: var(--fs-body-sm); font-weight: 600; line-height: 1.15; text-align: center; }
  .q-row { padding-right: 18px; align-self: center; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(1.25rem, 2.4cqi, 2.25rem); letter-spacing: -0.035em; }
  .hot { text-decoration: underline; text-decoration-thickness: 4px; text-underline-offset: 0.2em; }
  .q-cell { width: 100%; height: clamp(44px, 4.6cqi, 68px); border: 0; border-radius: 0; padding: 0; background: var(--p-line); cursor: pointer; transition: transform 0.25s var(--er-ease); }
  .q-cell.on { background: var(--p-mark); }
  .q-cell:hover { transform: scale(1.08); }
  .q-cell.sel { background: var(--p-text); }

  .q-why { margin-top: 28px; min-height: 120px; display: grid; gap: 10px; align-content: start; }
  .q-why .title { --title: clamp(1.75rem, 4cqi, 4rem); }
</style>
