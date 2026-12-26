<script lang="ts">
  // One group in time and in place (2026-12-26): a line for each thing, and where
  // each is from home. What meets is marked on the lines, as a clash is where two
  // of them are on at once. Worked out in `$lib/daydream/when-where`.
  import type { Thing } from '$lib/daydream/engine';
  import { dayInWords, hoursInWords, kmInWords, lineOf, seenFromHome, type Mark } from '$lib/daydream/when-where';

  let { things, picked, today, onpick }: { things: Thing[]; picked: string | null; today: string; onpick: (id: string) => void } = $props();

  const groups = $derived(things.filter((t) => t.parts?.some((p) => p.on || p.days?.length || p.at)));
  const thing = $derived(groups.find((t) => t.id === picked) ?? groups[0] ?? null);
  const parts = $derived(thing?.parts ?? []);
  const line = $derived(lineOf(parts, today));
  const seen = $derived(seenFromHome(parts));
  let over = $state<number | null>(null);

  const NAMES: Array<[string, Array<Mark['kind']>]> = [['The day it came', ['came']], ['A day it names', ['day']], ['When it is on', ['span', 'hours']]];
  const kinds = $derived(NAMES.filter(([, ks]) => line?.rows.some((r) => r.marks.some((m) => ks.includes(m.kind)))));
  /** Home itself is on the picture already. */
  const away = $derived(seen?.dots.filter((d) => d.km >= 1) ?? []);
  const pc = (n: number) => `${n * 100}%`;
  const S = 118;
</script>

{#if thing && (line || seen)}
  <div class="ww">
    <div class="top">
      <h3>When and where</h3>
      {#if groups.length > 1}
        <div class="pickers" role="group" aria-label="Which of them">
          {#each groups as g, i (g.id)}<button type="button" aria-pressed={g.id === thing.id} title={g.title} onclick={() => onpick(g.id)}>{things.indexOf(g) + 1 || i + 1}</button>{/each}
        </div>
      {/if}
      <p>{thing.title}</p>
    </div>

    <div class="two" class:one={!seen || !line}>
      {#if line}
        <div class="time">
          <div class="rows">
            <!-- Behind the lines: where they meet, and today. -->
            <div class="behind" aria-hidden="true">
              {#each line.ticks as t (t.x)}<i class="tick" style="left: {pc(t.x)}"></i>{/each}
              {#each line.meets as m (`${m.a}-${m.b}`)}<i class="meet" style="left: {pc(m.a)}; width: max(4px, {pc(m.b - m.a)})"></i>{/each}
              {#if line.today !== null}<i class="now" style="left: {pc(line.today)}"></i>{/if}
            </div>
            {#each line.rows as r, i (i)}
              <div class="row" class:dim={over !== null && over !== i} role="group" aria-label="{r.part.title}: {r.marks.map((m) => m.say).join('; ') || 'no day'}" onpointerenter={() => (over = i)} onpointerleave={() => (over = null)}>
                <p><b>{r.part.title}</b> <small>{[r.part.stream, ...(r.part.contexts ?? [])].join(', ')}{r.part.hours ? ` · ${hoursInWords(r.part.hours)}` : ''}{r.part.who?.length ? ` · ${r.part.who.map((w) => w[0].toUpperCase() + w.slice(1)).join(', ')}` : ''}</small></p>
                <div class="line">
                  {#each r.marks as m, k (k)}<i class={m.kind} style={m.kind === 'day' || m.kind === 'came' ? `left: ${pc((m.a + m.b) / 2)}` : `left: ${pc(m.a)}; width: ${pc(m.b - m.a)}`} title={m.say}></i>{/each}
                </div>
              </div>
            {/each}
          </div>
          <div class="axis" aria-hidden="true">
            {#each line.ticks as t (t.x)}{#if t.x > 0.03 && t.x < 0.95}<span style="left: {pc(t.x)}">{t.say}</span>{/if}{/each}
          </div>
          <ul class="key">
            {#each kinds as [name, ks] (name)}<li><i class={ks[0]}></i>{name}</li>{/each}
            {#if line.meets.length}<li><i class="meet"></i>Two of them at once</li>{/if}
            {#if line.today !== null}<li><i class="now"></i>Today</li>{/if}
          </ul>
        </div>
      {/if}

      {#if seen}
        <figure>
          <svg viewBox="-190 -134 380 268" role="img" aria-label="From home: {seen.dots.map((d) => `${d.name}, ${kmInWords(d.km)}`).join('; ')}">
            {#each seen.rings as r (r.say)}<circle class="ring" r={r.r * S} />{#if r.r * S > 26}<text class="ringed" x={seen.along.x * r.r * S + (seen.along.x ? 0 : 3)} y={seen.along.y * r.r * S + (seen.along.y ? -3 : -4)} text-anchor={seen.along.x ? 'middle' : 'start'}>{r.say}</text>{/if}{/each}
            {#each seen.dots as d (d.name)}<line x1="0" y1="0" x2={d.x * S} y2={d.y * S} class:dim={over !== null && !d.parts.includes(over)} />{/each}
            <rect class="home" x="-5" y="-5" width="10" height="10" /><text class="name" x="9" y="16">Home</text>
            {#each seen.dots as d (d.name)}
              {#if d.km >= 1}
                <g class:dim={over !== null && !d.parts.includes(over)}>
                  <circle class="dot" cx={d.x * S} cy={d.y * S} r="7"><title>{d.name}, {kmInWords(d.km)} from home</title></circle>
                  <text class="name" x={d.x * S + (d.x > 0.35 ? -11 : 11)} y={d.y * S + (d.y < 0 ? -9 : 19)} text-anchor={d.x > 0.35 ? 'end' : 'start'}>{d.name.length > 24 ? `${d.name.slice(0, 23)}…` : d.name}</text>
                </g>
              {/if}
            {/each}
          </svg>
          <figcaption>
            {#each away as d (d.name)}<span><b>{d.name}</b>, {kmInWords(d.km)} from home</span>{/each}
            {#if !away.length}<span>All of it is at home.</span>{/if}
            {#if seen.apart}<span>{seen.apart.a} and {seen.apart.b} are {kmInWords(seen.apart.km)} apart.</span>{/if}
            <small>North is up. Each ring is several times further out than the last.</small>
          </figcaption>
        </figure>
      {/if}
    </div>

    <details>
      <summary>The same, as a table</summary>
      <div class="scroll">
        <table>
          <thead><tr><th>What</th><th>From</th><th>Part of life</th><th>Came, or is on</th><th>Days it names</th><th>Where</th></tr></thead>
          <tbody>
            {#each parts as p, i (i)}
              <tr><td>{p.title}</td><td>{p.stream}</td><td>{p.contexts?.join(', ') ?? 'Not known'}</td><td>{p.on ? dayInWords(p.on, true) : ''}</td><td>{p.span ? `${dayInWords(p.span.from, true)} to ${dayInWords(p.span.to, true)}` : (p.days ?? []).map((d) => dayInWords(d, true)).join(', ')}</td><td>{p.at ? `${p.at.name}, ${kmInWords(p.at.km)}` : ''}</td></tr>
            {/each}
          </tbody>
        </table>
      </div>
    </details>
  </div>
{/if}

<style>
  .ww { margin-top: 4px; padding: clamp(14px, 1.8vw, 26px); background: var(--c-paper); color: var(--c-ink); }
  .ww :is(h3, p, figure, ul) { margin: 0; }
  .top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin-bottom: 16px; }
  h3 { font: var(--font-display-weight) 1.5rem / 1.1 var(--font-display); letter-spacing: var(--tracking-title); text-transform: none; }
  .top p { flex: 1 1 240px; font-size: var(--fs-label); overflow-wrap: anywhere; }
  .pickers { display: flex; gap: 4px; }
  .pickers button { min-width: 40px; min-height: 40px; border: 0; border-radius: 0; background: var(--c-cream); color: var(--c-ink); font: 700 var(--fs-label) / 1 var(--font-body); cursor: pointer; }
  .pickers button[aria-pressed='true'] { background: var(--c-ink); color: var(--c-paper); }
  :is(.pickers button, summary):focus-visible { outline: 3px solid var(--c-burnt); outline-offset: 1px; }

  .two { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 20px 36px; align-items: start; }
  .two.one { grid-template-columns: minmax(0, 1fr); }
  .two:not(.one) figure { width: clamp(260px, 28vw, 380px); }
  .one figure { max-width: 460px; }

  .rows { position: relative; display: grid; gap: 12px; padding: 4px 0 8px; }
  .behind { position: absolute; inset: 0; }
  .behind i { position: absolute; top: 0; bottom: 0; }
  .tick { width: 1px; background: color-mix(in srgb, var(--c-ink) 14%, var(--c-paper)); }
  .row { position: relative; transition: opacity 0.15s; }
  .row p { width: fit-content; padding-right: 8px; background: var(--c-paper); font-size: var(--fs-label); line-height: 1.35; overflow-wrap: anywhere; }
  .row b { font-weight: 600; }
  .row small, figcaption small { font-size: var(--fs-label-xs); color: var(--soft); }
  .line { position: relative; height: 16px; margin-top: 4px; }
  .line i { position: absolute; top: 2px; box-sizing: border-box; height: 12px; }
  .line :is(.span, .hours) { min-width: 4px; }
  /* One day on a long line is a hair, so a day is a mark of its own size. */
  .line :is(.day, .came) { width: 12px; transform: translateX(-50%); }
  .span, .hours { background: var(--c-olive); }
  .day { background: var(--c-orange); }
  .came { border: 3px solid var(--c-ink); background: var(--c-paper); }
  .meet { background: color-mix(in srgb, var(--c-orange) 34%, var(--c-paper)); }
  .now { width: 2px; background: var(--c-ink); }
  .axis { position: relative; height: 1.7em; border-top: 2px solid var(--c-ink); font-size: var(--fs-label-xs); }
  .axis span { position: absolute; top: 4px; transform: translateX(-50%); white-space: nowrap; }

  .key { display: flex; flex-wrap: wrap; gap: 6px 18px; padding: 8px 0 0; list-style: none; font-size: var(--fs-label); }
  .key li { display: flex; align-items: center; gap: 7px; }
  .key i { box-sizing: border-box; width: 12px; height: 12px; }
  .key .now { width: 2px; height: 14px; }

  svg { display: block; width: 100%; height: auto; background: var(--c-cream); }
  .ring { fill: none; stroke: color-mix(in srgb, var(--c-ink) 22%, var(--c-cream)); stroke-width: 1; }
  .ringed { font: 10px var(--font-body); fill: var(--soft); }
  svg line { stroke: var(--c-olive); stroke-width: 2; }
  .home { fill: var(--c-ink); }
  .dot { fill: var(--c-olive); stroke: var(--c-cream); stroke-width: 2; }
  .name { font: 700 12px var(--font-body); fill: var(--c-ink); paint-order: stroke; stroke: var(--c-cream); stroke-width: 4px; }
  .dim { opacity: 0.25; }
  figcaption { display: grid; gap: 3px; padding-top: 8px; font-size: var(--fs-label); }

  details { margin-top: 14px; }
  summary { min-height: 24px; font-size: var(--fs-label); font-weight: 600; cursor: pointer; }
  .scroll { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: var(--fs-label); }
  th, td { padding: 7px 14px 7px 0; border-top: 1px solid color-mix(in srgb, var(--c-ink) 16%, var(--c-paper)); text-align: left; vertical-align: top; }
  @media (max-width: 860px) { .two { grid-template-columns: minmax(0, 1fr); } .two:not(.one) figure { width: auto; } }
  @media (prefers-reduced-motion: reduce) { .row { transition: none; } }
</style>
