<script lang="ts">
  // Daydream's engine (2026-12-25), after Wildmind's "Who decided that?": things
  // travel under their own names, from the stream they came in on, past each
  // weight that gave them points, to a seat with a bar as long as their score,
  // and then they are kept or passed over. One paint means one thing here: what
  // weighed. What was kept is ink, and is no paint at all.
  //
  // Everything is worked out from the moment `t` (`$lib/daydream/engine`), so it
  // can be held, stepped and played again. The page gives it a new key for a new
  // look, and it starts afresh.
  import { onMount, type Snippet } from 'svelte';
  import Bar from './Bar.svelte';
  import WhenWhere from './WhenWhere.svelte';
  import { WEIGHT, WEIGHTS, gap, handedOut, livesIn, marks, oddsInWords, planOf, ruleOf, whereIs, type Thing, type Weight } from '$lib/daydream/engine';
  import { CAME_WORDS } from '$lib/daydream/looks';
  import { PART_MAX } from '$lib/daydream/rank';

  interface Props {
    things: Thing[];
    /** What was read to check them, in words. */
    reads: string[];
    /** `look`: one that is over. `next`: the top of the queue. `live`: on the table now. */
    mode: 'look' | 'next' | 'live';
    /** One line over the title: when this was, or will be. */
    when: string;
    /** How many were waiting when these were chosen. */
    waiting: number;
    /** The note being argued with this minute. */
    checking?: string;
    /** Said under the seats: what just missed. */
    below?: string;
    /** Set going as it arrives. */
    play?: boolean;
    /** The day it happened, for the line it is drawn on. */
    today: string;
    tools?: Snippet;
  }
  let { things, reads, mode, when, waiting, below = '', checking = '', play = true, today, tools }: Props = $props();

  const plan = $derived(planOf(things, reads.length));
  let t = $state(0);
  let playing = $state(false);
  let wide = $state(false);
  let pick = $state<{ thing: string } | { weight: Weight } | { stream: string } | null>(null);

  const at = $derived(things.map((_, i) => whereIs(plan.things[i], t)));
  const over = $derived(t >= plan.end);
  const sums = $derived(handedOut(things, plan, t));
  const streams = $derived([...new Set(things.flatMap((x) => x.streams))]);
  /** The weights this kind of look uses: how well they fit, and time and place, are only for things that go together. */
  const weights = $derived(WEIGHTS.filter((w) => (w !== 'fit' && w !== 'near') || things.some((x) => x.segs.some((s) => s.weight === w))));
  const setOut = (s: string) => things.filter((x, i) => x.streams.includes(s) && t >= plan.things[i].out).length;
  const keptNow = $derived(things.filter((x, i) => x.came === 'note' && at[i].where.at === 'decided').length);
  const decidedNow = $derived(at.filter((a) => a.where.at === 'decided').length);
  const hit = (x: Thing) => !pick || ('thing' in pick ? pick.thing === x.id : 'stream' in pick ? x.streams.includes(pick.stream) : x.segs.some((s) => 'weight' in pick! && s.weight === pick.weight));

  // ── What it is doing, in words ────────────────────────────────────────────
  const say = $derived.by(() => {
    if (over) {
      if (mode === 'live' && checking) return `Arguing with a note it wrote: ${checking}.`;
      if (mode === 'live') return 'On the table now. Nothing has been decided yet.';
      if (mode === 'next') return `These ${things.length} go first. The order is worked out again just before the look.`;
      const kept = things.filter((x) => x.came === 'note').length;
      return `${kept || 'None'} of ${things.length} kept.`;
    }
    if (decidedNow) {
      const x = things[at.findLastIndex((a) => a.where.at === 'decided')];
      return `${CAME_WORDS[x.came!]}: ${x.name}.`;
    }
    const read = plan.reads.findLastIndex((r) => r <= t);
    if (t >= plan.seated) return read < 0 ? 'Everything has its seat. The model reads the table.' : `Checking ${reads[read]}.`;
    const i = at.findIndex((a) => a.where.at === 'moving');
    if (i < 0) return '';
    const seg = things[i].segs[Math.max(0, at[i].gained - 1)];
    return at[i].gained && seg ? `${things[i].name}: ${WEIGHT[seg.weight].label.toLowerCase()} gives it ${seg.points}.` : `${things[i].name} comes in.`;
  });

  // ── The clock ─────────────────────────────────────────────────────────────
  onMount(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (play && !calm) playing = true;
    else t = plan.end;
    let last = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const d = Math.min(100, now - last);
      last = now;
      if (playing) {
        t = Math.min(plan.end, t + d);
        // A look that is still going may yet read something more.
        if (t >= plan.end && mode !== 'live') playing = false;
      }
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  });
  function toggle() {
    if (over && mode !== 'live') t = 0;
    playing = !playing;
    if (playing) pick = null;
  }
  function next() {
    playing = false;
    const m = marks(plan).find((x) => x > t + 1);
    if (m !== undefined) t = m;
  }

  // ── Where things are on the screen ────────────────────────────────────────
  let flow: HTMLElement;
  interface Spot { l: number; r: number; y: number; x: number }
  let spots = $state.raw<Record<string, Spot>>({});
  function measure() {
    wide = flow.clientWidth >= 900;
    const f = flow.getBoundingClientRect();
    spots = Object.fromEntries([...flow.querySelectorAll<HTMLElement>('[data-spot]')].map((el) => {
      const b = el.getBoundingClientRect();
      return [el.dataset.spot!, { l: b.left - f.left, r: b.right - f.left, x: (b.left + b.right) / 2 - f.left, y: (b.top + b.bottom) / 2 - f.top }];
    }));
  }
  onMount(() => {
    const seen = new ResizeObserver(measure);
    seen.observe(flow);
    measure();
    return () => seen.disconnect();
  });

  const ease = (f: number) => (f < 0.5 ? 4 * f * f * f : 1 - (-2 * f + 2) ** 3 / 2);
  /** The labels on the move. Each rests at a stop for the last third of a leg. */
  const movers = $derived.by(() => {
    if (!wide) return [];
    return things.flatMap((x, i) => {
      const w = at[i].where;
      if (w.at !== 'moving') return [];
      const stops = [spots[`stream:${x.streams[0]}`], ...x.segs.map((s) => spots[`weight:${s.weight}`]), spots[`seat:${i}`]];
      const [a, b] = [stops[w.leg], stops[w.leg + 1]];
      if (!a || !b) return [];
      const f = ease(Math.min(1, w.f / 0.68));
      const to = w.leg + 1 === stops.length - 1 ? b.l + 90 : b.x;
      return [{ x, gained: at[i].gained, left: a.x + (to - a.x) * f, top: a.y + (b.y - a.y) * f }];
    });
  });

  /** As wide as the points that went along them, in the paint of the weight they went to. */
  const roads = $derived.by(() => {
    if (!wide) return [];
    const inn = new Map<string, { a: Spot; b: Spot; w: Weight; points: number; on: boolean }>();
    const out: Array<{ d: string; paint: string; width: number; on: boolean }> = [];
    const curve = (x1: number, y1: number, x2: number, y2: number) => { const k = (x2 - x1) / 2; return `M${x1},${y1} C${x1 + k},${y1} ${x2 - k},${y2} ${x2},${y2}`; };
    things.forEach((x, i) => {
      const on = hit(x) && !(pick && 'weight' in pick);
      x.segs.forEach((s, k) => {
        if (plan.things[i].weights[k] > t) return;
        const b = spots[`weight:${s.weight}`], c = spots[`seat:${i}`], lit = on || (!!pick && 'weight' in pick && pick.weight === s.weight);
        if (!b || !c) return;
        for (const st of x.streams) {
          const a = spots[`stream:${st}`], key = `${st}|${s.weight}`, was = inn.get(key);
          if (a) inn.set(key, { a, b, w: s.weight, points: (was?.points ?? 0) + s.points, on: lit || !!was?.on });
        }
        if (at[i].where.at !== 'moving') out.push({ d: curve(b.r, b.y, c.l, c.y), paint: WEIGHT[s.weight].paint, width: Math.max(1.5, s.points * 0.24), on: lit });
      });
    });
    return [...[...inn.values()].map((r) => ({ d: curve(r.a.r, r.a.y, r.b.l, r.b.y), paint: WEIGHT[r.w].paint, width: Math.max(2, Math.min(30, r.points * 0.13)), on: r.on })), ...out];
  });

  // ── The strip under it: one thing's whole story, or one weight's rule ──────
  const told = $derived.by((): Array<[string, string, string?]> => {
    if (pick && 'weight' in pick) {
      const w = pick.weight, got = things.filter((x) => x.segs.some((s) => s.weight === w));
      const top = [...got].sort((a, b) => b.segs.find((s) => s.weight === w)!.points - a.segs.find((s) => s.weight === w)!.points)[0];
      return [['Weight', WEIGHT[w].label], ['The rule', ruleOf(w, weights.includes('fit'))], ['In this look', `${got.length} of ${things.length} had some`, top ? `most: ${top.name}` : undefined]];
    }
    if (pick && 'stream' in pick) {
      const s = pick.stream, got = things.filter((x) => x.streams.includes(s));
      return [['Came in from', s], ['In this look', `${got.length} of ${things.length}`, `${got.filter((x) => x.came === 'note').length} kept`]];
    }
    const i = pick ? things.findIndex((x) => x.id === (pick as { thing: string }).thing) : at.findLastIndex((a) => a.where.at === 'decided' || a.where.at === 'seat');
    const x = things[i];
    if (!x) return [];
    const g = gap(x);
    return [
      ['Came in from', x.streams.join(', ').toLowerCase().replace(/^./, (c) => c.toUpperCase()), x.meta + (x.older ? ', from the back catalogue' : '')],
      ...(x.segs.length ? [[`Weighed ${x.score}`, x.segs.map((s) => `${WEIGHT[s.weight].short} ${s.points}`).join(' + ') + (g < 0 ? ` − ${-g}` : ''), x.because.join('; ').replace(/^./, (c) => c.toUpperCase())] as [string, string, string]] : []),
      ...(livesIn(x).length ? [['Parts of life', livesIn(x).join(', ').replace(/^./, (c) => c.toUpperCase()), x.relevance === undefined ? undefined : `${oddsInWords(x.relevance)}${x.ties?.length ? `: ${x.ties.join(', ').toLowerCase()}` : ''}`] as [string, string, string?]] : []),
      ...(x.segs.length ? [[mode === 'next' ? 'Would sit' : 'Sat', `${i + 1} of ${waiting.toLocaleString('en-GB')} waiting`] as [string, string]] : []),
      ...(reads.length && (pick || t >= plan.reads[0]) ? [['Checked against', reads.join('; ')] as [string, string]] : []),
      ...(x.came && (pick || at[i].where.at === 'decided') ? [[CAME_WORDS[x.came], x.why ?? ''] as [string, string]] : []),
    ];
  });
  const shown = $derived(pick && 'thing' in pick ? things.find((x) => x.id === (pick as { thing: string }).thing) : null);
  const same = (a: NonNullable<typeof pick>) => JSON.stringify(a) === JSON.stringify(pick);
  function choose(a: NonNullable<typeof pick>) {
    pick = same(a) ? null : a;
    if (pick) playing = false;
  }
</script>

<div class="en" class:wide data-mode={mode}>
  <header data-ground="sky">
    <p class="when">{#if mode === 'live'}<span class="dot" aria-hidden="true"></span>{/if}{when}</p>
    <h2>{mode === 'next' ? 'What goes first?' : 'What made the cut?'}</h2>
    <p class="say">{say}</p>
  </header>

  <div class="bar">
    <div class="btns" role="group" aria-label="Playback">
      <button type="button" onclick={toggle}>{playing ? 'Pause' : over ? 'Play it again' : 'Play'}</button>
      <button type="button" onclick={next} disabled={over}>Next step</button>
    </div>
    {@render tools?.()}
  </div>

  <div class="flow" bind:this={flow}>
    <svg class="roads" aria-hidden="true">{#each roads as r, i (i)}<path d={r.d} style="stroke: {r.paint}; stroke-width: {r.width}; opacity: {r.on ? 0.5 : 0.07}" />{/each}</svg>

    <div class="col">
      <h3>Comes in</h3>
      <div class="boxes streams">
        {#each streams as s (s)}
          <button type="button" class="stream" data-spot="stream:{s}" aria-pressed={same({ stream: s })} onclick={() => choose({ stream: s })}><span>{s}</span><strong>{setOut(s)}</strong></button>
        {/each}
      </div>
    </div>

    <div class="col">
      <h3>Gains weight</h3>
      <div class="boxes weights">
        {#each weights as w (w)}
          <button type="button" class="weight" class:none={!sums[w].points} data-spot="weight:{w}" style="--c: {WEIGHT[w].paint}; --ct: {WEIGHT[w].on}" aria-pressed={same({ weight: w })} onclick={() => choose({ weight: w })}>
            <span>{WEIGHT[w].label}</span><strong>{sums[w].points}</strong>
            <small>{sums[w].things} of {things.length}{#if w !== 'fit' && w !== 'near' && !weights.includes('fit')}, up to {PART_MAX[w]} each{/if}</small>
          </button>
        {/each}
      </div>
    </div>

    <div class="col table">
      <div class="heads"><h3>Takes a seat</h3><h3>{#if mode === 'look'}What came of it{#if decidedNow}: {keptNow} kept, {decidedNow - keptNow} not{/if}{:else}{mode === 'live' ? 'Not decided yet' : ''}{/if}</h3></div>
      <ol>
        {#each things as x, i (x.id)}
          {@const w = at[i].where.at}
          <li class:unseated={w === 'waiting' || w === 'moving'} class:off={!hit(x)} class:picked={pick && 'thing' in pick && pick.thing === x.id}>
            <button type="button" class="seat" data-spot="seat:{i}" onclick={() => choose({ thing: x.id })}>
              <span class="place">{i + 1}</span>
              <span class="what"><b>{x.title}</b>{#if x.segs.length}<Bar segs={x.segs} gained={wide && w === 'moving' ? 0 : at[i].gained} height={18} figures />{:else}<small>{x.meta}</small>{/if}</span>
              <strong>{x.segs.length ? x.score : ''}</strong>
            </button>
            {#if x.came}
              <p class="came" class:kept={x.came === 'note'} class:held={x.came === 'held'} class:yet={w !== 'decided'}><b>{CAME_WORDS[x.came]}</b> {#if x.noteId && x.came === 'note'}<a href="/jkai/daydreams?note={encodeURIComponent(x.noteId)}">{x.why}</a>{:else}{x.why}{/if}</p>
            {/if}
          </li>
        {/each}
      </ol>
      {#if below}<p class="below">{below}</p>{/if}
    </div>

    {#each movers as m (m.x.id)}
      <div class="mover" aria-hidden="true" style="transform: translate({m.left}px, {m.top}px) translate(-50%, -50%)"><span>{m.x.name}</span><Bar segs={m.x.segs} gained={m.gained} height={8} /></div>
    {/each}
  </div>

  <div class="story" data-ground="sky">
    {#if told.length}
      <ol>{#each told as [what, thing, more], i (i)}<li><small>{what}</small><b>{thing}</b>{#if more}<small>{more}</small>{/if}</li>{/each}</ol>
      {#if shown?.href}<p><a href={shown.href} target="_blank" rel="noopener noreferrer">Open the original</a></p>{/if}
    {:else}
      <p>Pick a thing for its whole story, or a colour for its rule.</p>
    {/if}
  </div>
  <WhenWhere {things} {today} picked={shown?.id ?? null} onpick={(id) => { pick = { thing: id }; playing = false; }} />
</div>

<style>
  .en { min-width: 0; color: var(--c-ink); }
  .en :is(h2, h3, p, ol) { margin: 0; }
  .en button { border: 0; border-radius: 0; font: inherit; color: inherit; cursor: pointer; }
  .en :is(button, a):focus-visible { outline: 3px solid var(--c-burnt); outline-offset: 1px; }

  header, .story { padding: clamp(14px, 1.8vw, 26px); }
  .when { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: var(--fs-label); }
  .dot { width: 10px; height: 10px; background: var(--c-orange); animation: beat 1.4s ease-in-out infinite; }
  @keyframes beat { 50% { opacity: 0.25; } }
  h2 { font: var(--font-display-weight) clamp(2rem, 4.6vw, 4rem) / 1.02 var(--font-display); letter-spacing: var(--tracking-title); }
  header h2 { margin: 6px 0 10px; }
  .say { min-height: 1.5em; font-size: var(--fs-body-lg); }

  .bar { display: flex; flex-wrap: wrap; gap: 6px 16px; padding: 10px clamp(14px, 1.8vw, 26px); background: var(--c-cream); }
  .btns { display: flex; flex-wrap: wrap; gap: 4px; }
  .bar :global(:is(.btns, .tools) button) { min-height: 40px; padding: 8px 14px; border: 0; background: var(--c-paper); color: var(--c-ink); font: 700 var(--fs-label) / 1.2 var(--font-body); cursor: pointer; }
  .bar :global(button[aria-pressed='true']) { background: var(--c-ink); color: var(--c-paper); }
  .bar :global(button:disabled) { opacity: 0.5; cursor: default; }

  .flow { position: relative; display: grid; gap: 22px; padding: clamp(14px, 1.8vw, 26px); background: var(--c-paper); }
  .roads { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .roads path { fill: none; transition: opacity 0.2s; }
  .col { position: relative; display: flex; flex-direction: column; min-width: 0; }
  h3 { margin-bottom: 8px; font: 700 var(--fs-label) / 1.3 var(--font-body); letter-spacing: 0; text-transform: none; }
  .boxes { flex: 1; display: grid; gap: 6px; }
  .streams { --min: 110px; }
  .weights { --min: 140px; }
  .boxes { grid-template-columns: repeat(auto-fit, minmax(var(--min), 1fr)); }
  .stream { display: flex; flex-direction: column; justify-content: center; gap: 2px; min-height: 62px; padding: 8px 12px; background: var(--c-cream) !important; border-left: 8px solid var(--c-ink) !important; text-align: left; }
  .stream span, .weight span { font-weight: 700; font-size: var(--fs-label); line-height: 1.25; }
  .stream strong, .weight strong { font: var(--font-display-weight) 1.9rem / 1 var(--font-display); letter-spacing: var(--tracking-title); font-variant-numeric: tabular-nums; }
  .weight { display: flex; flex-direction: column; justify-content: center; gap: 3px; min-height: 92px; padding: 8px 12px; background: var(--c); color: var(--ct) !important; text-align: left; transition: background 0.25s; }
  .weight.none { background: var(--c-cream); color: var(--c-ink) !important; box-shadow: inset 8px 0 0 var(--c); padding-left: 20px; }
  .weight small { font-size: var(--fs-label-xs); }
  :is(.stream, .weight)[aria-pressed='true'] { outline: 4px solid var(--c-ink); outline-offset: -4px; }

  .heads h3:last-child { display: none; }
  ol { padding: 0; list-style: none; }
  .table li { display: grid; gap: 2px; margin-bottom: 4px; transition: opacity 0.25s; }
  .table li.unseated { opacity: 0.16; }
  .table li.off { opacity: 0.25; }
  .seat { display: grid; grid-template-columns: 22px minmax(0, 1fr) 38px; gap: 10px; align-items: center; width: 100%; min-height: 56px; padding: 7px 10px; background: var(--c-cream); text-align: left; }
  .place { font-size: var(--fs-label); font-weight: 700; }
  .what { display: grid; gap: 5px; min-width: 0; }
  .what b { overflow: hidden; font-weight: 600; font-size: var(--fs-label); line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
  .what small { font-size: var(--fs-label-xs); }
  .seat strong { font: var(--font-display-weight) 1.5rem / 1 var(--font-display); letter-spacing: var(--tracking-title); text-align: right; }
  li.picked .seat, .seat:hover { box-shadow: inset 0 0 0 2px var(--c-ink); }
  .came { display: flow-root; min-width: 0; padding: 7px 10px; background: color-mix(in srgb, var(--c-cream) 50%, var(--c-paper)); font-size: var(--fs-label); line-height: 1.35; overflow-wrap: anywhere; transition: opacity 0.25s; }
  .came.kept { background: var(--c-ink); color: var(--c-paper); }
  .came.held { background: var(--c-orange); }
  .came a { color: inherit; font-weight: 700; }
  .came.yet { opacity: 0; }
  .below { padding-top: 8px; border-top: 4px solid var(--c-ink); font-size: var(--fs-label); font-weight: 600; }

  .mover { position: absolute; left: 0; top: 0; z-index: 3; display: grid; gap: 3px; width: 190px; padding: 5px 8px 6px; pointer-events: none; background: var(--c-ink); color: var(--c-paper); }
  .mover span { overflow: hidden; font: 700 var(--fs-label) / 1.3 var(--font-body); text-overflow: ellipsis; white-space: nowrap; }

  .story { min-height: 104px; margin-top: 4px; }
  .story ol { display: flex; flex-wrap: wrap; gap: 12px 0; }
  .story li { position: relative; max-width: 320px; padding-right: 32px; }
  .story li:not(:last-child)::after { content: '→'; position: absolute; right: 9px; top: 18px; font-weight: 800; color: var(--c-orange); }
  .story small { display: block; font-size: var(--fs-label); color: var(--p-soft); overflow-wrap: anywhere; }
  .story b { display: block; font-weight: 700; line-height: 1.35; overflow-wrap: anywhere; }
  .story p { margin-top: 10px; }
  .story > p:first-child { margin-top: 0; }
  .story a { color: inherit; }

  .wide .flow { gap: 0 64px; --in: 116px; --weighs: 168px; grid-template-columns: var(--in) var(--weighs) minmax(0, 1fr); }
  .wide :is(.streams, .weights) { grid-template-columns: minmax(0, 1fr); grid-auto-rows: minmax(0, 1fr); max-height: 900px; }
  .wide .heads, .wide .table li { display: grid; --came: 42%; grid-template-columns: minmax(0, 1fr) var(--came); gap: 4px; }
  .wide .heads h3:last-child { display: block; }
  .wide .came { display: flex; flex-direction: column; justify-content: center; }
  .wide[data-mode='next'] .table li, .wide[data-mode='live'] .table li { grid-template-columns: minmax(0, 1fr); }
  @media (prefers-reduced-motion: reduce) { .dot { animation: none; } .roads path, .table li, .came { transition: none; } }
</style>
