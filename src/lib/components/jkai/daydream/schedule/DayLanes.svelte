<script lang="ts">
  // The day from midnight to midnight, a lane to each look: the hours it keeps,
  // when it looked, when it is next due, and the moments that set one off.
  import { FIRED_WORDS, localNow, whenWords, type Fired, type Habit } from '$lib/daydream/habits/habits';
  import { clock } from '$lib/daydream/format';
  import { paceWords } from '$lib/daydream/pace';
  import { openBars, partOfDay } from '$lib/daydream/schedule';
  import type { LookRow } from '$lib/daydream/schedule.server';

  let { looks, habits, fired, now, today }: { looks: LookRow[]; habits: Habit[]; fired: Fired[]; now: number; today: string } = $props();

  const at = (p: number) => `${(p * 100).toFixed(2)}%`;
  const dayOf = (iso: string) => localNow(new Date(iso));
  const looked = $derived(fired.filter((f) => dayOf(f.at).day === today && f.came !== 'nowhere' && f.came !== 'budget'));
  /** Only when it is still to come today: tomorrow's would sit in this morning. */
  const nextIn = (iso: string | null) => (iso && dayOf(iso).day === today && partOfDay(dayOf(iso).time) >= now ? partOfDay(dayOf(iso).time) : null);
  const saysLook = (l: LookRow) =>
    !l.on ? 'Off' : [l.looks ? `${l.looks} ${l.looks === 1 ? 'look' : 'looks'} today${l.failed ? `, ${l.failed} failed` : ''}` : 'Not yet today', l.next ? `next ${dayOf(l.next).day === today ? clock(l.next) : `tomorrow ${clock(l.next)}`}` : ''].filter(Boolean).join(', ');
</script>

<div class="day">
  <div class="axis" aria-hidden="true">
    {#each [0, 6, 12, 18, 24] as h (h)}<span style:left={at(h / 24)} class:first={h === 0} class:last={h === 24}>{String(h).padStart(2, '0')}:00</span>{/each}
  </div>
  <ul>
    {#each looks as l (l.name)}
      <li class:off={!l.on}>
        <p><strong>{l.label}</strong> <span>{l.on ? `${paceWords(l.every)}. ` : ''}{saysLook(l)}</span></p>
        <div class="lane" aria-hidden="true">
          {#if l.on}{#each openBars(l.start, l.end) as b (b.from)}<i class="open" style:left={at(b.from)} style:width={at(b.to - b.from)}></i>{/each}{/if}
          {#each l.runs as r (r)}<i class="run" style:left={at(r)}></i>{/each}
          {#if nextIn(l.next) !== null}<i class="next" style:left={at(nextIn(l.next)!)}></i>{/if}
          <i class="now" style:left={at(now)}></i>
        </div>
      </li>
    {/each}
    {#each habits as h (h.id)}
      {@const mine = looked.filter((f) => f.habit === h.id)}
      <li class:off={!h.on}>
        <p><strong>{h.name}</strong> <span>{!h.on ? 'Off' : mine.length ? mine.map((f) => `${clock(f.at)} ${FIRED_WORDS[f.came].toLowerCase()}`).join('; ') : `${whenWords(h.when)}. Not yet today`}</span></p>
        <div class="lane habit" aria-hidden="true">
          {#if h.on && h.when.kind === 'clock' && h.when.days.includes(dayOf(new Date().toISOString()).weekday) && partOfDay(h.when.at) > now}<i class="next" style:left={at(partOfDay(h.when.at))}></i>{/if}
          {#each mine as f (f.at)}<i class="moment" class:quiet={f.came === 'empty'} style:left={at(partOfDay(dayOf(f.at).time))}></i>{/each}
          <i class="now" style:left={at(now)}></i>
        </div>
      </li>
    {/each}
  </ul>
  <p class="key">
    <span><i class="k open"></i>The hours it keeps</span><span><i class="k run"></i>Looked</span><span><i class="k moment"></i>A moment came</span><span><i class="k moment quiet"></i>Came, and nothing bore on it</span><span><i class="k next"></i>Next</span><span><i class="k now"></i>Now</span>
  </p>
</div>

<style>
  .day {
    margin-top: 14px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .axis {
    position: relative;
    height: 1.6em;
    font-size: var(--fs-label);
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }
  .axis span {
    position: absolute;
    transform: translateX(-50%);
  }
  .axis .first {
    transform: none;
  }
  .axis .last {
    transform: translateX(-100%);
  }
  li {
    padding: 8px 0 10px;
  }
  li p {
    margin: 0 0 5px;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  li p span {
    margin-left: 6px;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .off strong {
    color: var(--text-secondary);
  }
  .lane {
    position: relative;
    height: 18px;
    background-color: var(--surface-sunken);
    background-image: linear-gradient(to right, var(--line-strong) 1px, transparent 1px);
    background-size: 25% 100%;
  }
  i {
    position: absolute;
    top: 0;
    bottom: 0;
    display: block;
  }
  .open {
    background: color-mix(in srgb, var(--text-muted) 34%, transparent);
  }
  .run {
    width: 2px;
    background: var(--accent);
  }
  .moment {
    top: 3px;
    bottom: 3px;
    width: 12px;
    margin-left: -6px;
    background: var(--accent);
    border: 1px solid var(--surface-sunken);
  }
  .moment.quiet {
    background: var(--surface-card);
    border: 2px solid var(--accent);
  }
  .next {
    top: 3px;
    bottom: 3px;
    width: 9px;
    margin-left: -4px;
    border: 2px solid var(--text-primary);
  }
  .now {
    width: 2px;
    background: var(--text-primary);
  }
  .key {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    margin: 12px 0 0;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  .key span {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
  .k {
    position: static;
    height: 12px;
    margin: 0;
  }
  .k.open {
    width: 18px;
  }
</style>
