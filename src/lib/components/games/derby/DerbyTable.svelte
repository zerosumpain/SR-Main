<script lang="ts">
  // Daft Derby on the TV: the picking, the line-up, the race and the podium,
  // drawn from the room's `toScreen` wire alone. The server works a turn out
  // whole; the board plays its happenings back on the server's clock
  // (`replay`), so racers hop along the track, shout and fall over in order.
  // Only transforms and opacity move: the TV is a slow browser.
  import { onMount } from 'svelte';
  import { fade, fly, scale } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import type { ScreenRoom } from '$lib/games/daft-derby';
  import { FINISH, TRACKS, replay, type Happening, type Shown } from '$lib/games/daft-derby-race';
  import { RACERS, type RacerId } from '$lib/games/daft-derby-racers';
  import DerbyRacer from './DerbyRacer.svelte';
  import { COLOURS, H, ROAD, SPOTS, W, huddle } from './track';

  let { room, skewMs = 0 }: { room: ScreenRoom; skewMs?: number } = $props();

  // Ten looks a second is enough for hops of a fifth of a second.
  let now = $state(Date.now());
  onMount(() => {
    const t = setInterval(() => (now = Date.now()), 100);
    return () => clearInterval(t);
  });

  const serverNow = $derived(now + skewMs);
  const secondsLeft = $derived(room.phaseEndsAt === null ? 0 : Math.max(0, Math.ceil((room.phaseEndsAt - serverNow) / 1000)));
  const playing = $derived(room.players.filter((p) => p.status === 'joined'));
  const colourOf = $derived(new Map(room.players.map((p, i) => [p.id, COLOURS[i % COLOURS.length]])));
  const nameOf = (id: string | null) => room.players.find((p) => p.id === id)?.name ?? 'Stray';
  const paint = (id: string | null) => (id && colourOf.get(id)) || 'var(--on-ink-55)';

  const race = $derived(room.race);
  const turn = $derived(room.turn);
  const played = $derived(turn && race ? replay(turn.before, turn.list, serverNow - turn.since) : null);
  const on = $derived<Happening | null>(played && turn && played.index >= 0 ? turn.list[played.index] : null);

  interface Stood extends Shown {
    racer: RacerId;
    playerId: string | null;
    x: number;
    y: number;
    size: number;
  }
  /** Everybody on the track, sorted so nearer ones are drawn over farther ones. */
  const field = $derived.by<Stood[]>(() => {
    if (!race) return [];
    const list = race.runners.map((r) => ({ ...r, ...(played?.shown.get(r.racer) ?? {}) }));
    const by = new Map<number, RacerId[]>();
    for (const r of list) if (!r.out) by.set(r.pos, [...(by.get(r.pos) ?? []), r.racer]);
    return list.map((r) => {
      const there = by.get(r.pos) ?? [r.racer];
      const h = huddle(Math.max(0, there.indexOf(r.racer)), there.length);
      const spot = SPOTS[Math.min(FINISH, Math.max(0, r.pos))];
      return { racer: r.racer, playerId: r.playerId, pos: r.pos, down: r.down, out: r.out, place: r.place, x: spot.x + h.dx, y: spot.y + h.dy, size: h.scale };
    });
  });
  const order = $derived([...field].sort((a, b) => Number(a.out) - Number(b.out) || (a.place ?? 9) - (b.place ?? 9) || b.pos - a.pos));
  const up = $derived(turn ? (race?.runners.find((r) => r.racer === turn.who) ?? null) : null);
  /** The die: tumbling while the roll is on, then what it says. */
  const die = $derived.by(() => {
    if (!turn || turn.roll === null) return null;
    if (on?.t !== 'roll' || !turn) return { n: turn.roll, still: true };
    const into = serverNow - turn.since;
    const spinning = into < 700 && played?.index === turn.list.findIndex((h) => h.t === 'roll');
    return { n: spinning ? 1 + (Math.floor(serverNow / 100) % 6) : on.n, still: !spinning };
  });
  const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

  const said = $derived.by(() => {
    if (!turn || !up) return '';
    const name = on ? RACERS[on.who].name : RACERS[turn.who].name;
    if (on) {
      switch (on.t) {
        case 'roll':
          return die?.still ? `${name} rolls a ${on.n}` : `${name} rolls…`;
        case 'move':
          return on.to > on.from ? `${name} moves ${on.to - on.from}` : `${name} goes back ${on.from - on.to}`;
        case 'warp':
          return `${name} goes pop`;
        case 'power':
          return RACERS[on.who].power;
        case 'down':
          return `${name} falls over`;
        case 'up':
          return `${name} gets back up, and misses the turn`;
        case 'stay':
          return `${name} stays put`;
        case 'out':
          return `${name} has been swallowed`;
        case 'point':
          return `${name} picks up a point`;
        case 'finish':
          return on.place === 1 ? `${name} is home first!` : `${name} is home second!`;
      }
    }
    if (turn.stage === 'line') return `${RACERS[turn.who].name} goes first`;
    if (turn.stage === 'rolled') return up.playerId ? `${nameOf(up.playerId)}: keep that ${turn.roll}?` : `Keep that ${turn.roll}?`;
    return up.playerId ? `${nameOf(up.playerId)} to go, with ${name}` : `${name} to go`;
  });

  const track = $derived(race ? TRACKS[race.track] : TRACKS[room.nextTrack]);
  const headline = $derived.by(() => {
    switch (room.phase) {
      case 'draft':
        return `${nameOf(room.draft?.pickerId ?? null)}, pick a racer on your phone`;
      case 'lineup':
        return 'Send a racer to the line';
      case 'race':
        return said;
      case 'result': {
        const first = room.podium.find((p) => p.place === 1);
        return first ? `${RACERS[first.racer].name} wins the race` : 'Nobody got home';
      }
      case 'finished': {
        const names = room.winnerIds.map(nameOf);
        return names.length ? `${names.join(' and ')} ${names.length > 1 ? 'win' : 'wins'} the Derby` : 'The Derby is over';
      }
      case 'closed':
        return 'This game has ended';
      default:
        return 'On your marks';
    }
  });
  const board = $derived(room.standings ?? [...playing].sort((a, b) => b.score - a.score));
  const market = $derived(room.draft?.market ?? []);
  /** Grass and daisies between the straights. */
  const TUFTS = [[230, 60], [420, 100], [640, 50], [860, 96], [1050, 56], [1440, 90], [330, 350], [480, 378], [1010, 345], [1180, 372], [310, 640], [470, 622], [700, 648], [900, 626], [1100, 650], [40, 640], [60, 880], [1460, 420], [1430, 330], [560, 880], [1000, 884]];
  const LOBBY: RacerId[] = ['gob', 'nan', 'lionel', 'clive', 'skin'];
</script>

{#snippet space(i: number)}
  {@const s = track.spaces[i]}
  {@const at = SPOTS[i]}
  <g transform="translate({at.x} {at.y})">
    <ellipse rx="47" ry="30" class="dby-pad" class:dby-pad-odd={i % 2 === 1} class:dby-star={s?.kind === 'star'} class:dby-trip={s?.kind === 'trip'} class:dby-slide={s?.kind === 'slide'} />
    {#if s?.kind === 'star'}
      <path d="M0-17l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z" fill="#fff3c9" />
    {:else if s?.kind === 'trip'}
      <path d="M-20 8q8-16 14-4t12-4 14 6" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" />
    {:else if s?.kind === 'slide'}
      <text class="dby-num dby-num-big" y="11">{s.by > 0 ? `+${s.by}` : `−${-s.by}`}</text>
    {:else if i > 0 && i < FINISH}
      <text class="dby-num" y="8">{i}</text>
    {/if}
  </g>
{/snippet}

<div class="dby-root">
  <header class="dby-top">
    <span class="dby-brand"><span class="dby-mark">sr.</span> Daft Derby</span>
    <h1 class="dby-headline">{headline}</h1>
    {#if room.phase === 'draft'}<span class="dby-meta">{secondsLeft} seconds</span>{/if}
    {#if room.raceNumber && room.phase !== 'finished'}
      <span class="dby-meta">Race {room.raceNumber} of {room.races}{#if room.prize}&nbsp;· {room.prize[0]} and {room.prize[1]} points{/if}</span>
    {/if}
  </header>

  <div class="dby-body" class:dby-wide={room.phase !== 'race' && room.phase !== 'result'}>
    <main class="dby-main">
      {#if room.phase === 'draft' && room.draft}
        <div class="dby-market" class:dby-market-few={market.length <= 6} class:dby-market-many={market.length > 9} in:fade={{ duration: 300 }}>
          {#each market as id (id)}
            {@const owner = room.draft.taken[id]}
            <article class="dby-pick" class:dby-gone={!!owner} style:--who={paint(owner ?? null)}>
              <div class="dby-pick-art"><DerbyRacer racer={id} /></div>
              <div class="dby-pick-text">
                <h2>{RACERS[id].name}</h2>
                <p>{RACERS[id].power}</p>
              </div>
              {#if owner}<span class="dby-flag" in:scale={{ start: 1.8, duration: 260, easing: cubicOut }}>{nameOf(owner)}</span>{/if}
            </article>
          {/each}
        </div>
      {:else if room.phase === 'lineup'}
        <div class="dby-stables" in:fade={{ duration: 300 }}>
          <p class="dby-lead">{track.name}. Pick in secret, on your phone. {secondsLeft} seconds left.</p>
          {#each playing as p (p.id)}
            <div class="dby-stable" class:dby-ready={p.ready} style:--who={paint(p.id)}>
              <span class="dby-stable-name">{p.name}</span>
              <span class="dby-stable-team">
                {#each p.team as id (id)}<span class="dby-small"><DerbyRacer racer={id} /></span>{/each}
              </span>
              <span>{p.score} {p.score === 1 ? 'point' : 'points'}</span>
              <span class="dby-stable-say">{p.ready ? 'Ready' : 'Choosing…'}</span>
            </div>
          {/each}
        </div>
      {:else if race && room.phase === 'race'}
        <svg class="dby-board" viewBox="0 0 {W} {H}" aria-label={track.name}>
          <rect width={W} height={H} rx="6" fill="#2f4a2c" />
          <path d="M0 0h1500v70Q1100 118 720 84T0 96z" fill="#263d2a" />
          {#each TUFTS as [x, y], i (i)}
            {#if i % 3 === 0}<path d="M{x} {y}q-3-16-10-20M{x} {y}v-24M{x} {y}q3-16 10-20" fill="none" stroke="#5d8a4c" stroke-width="4" stroke-linecap="round" />
            {:else}<circle cx={x} cy={y} r="6" fill={i % 3 === 1 ? '#f4c542' : '#f0a0c4'} /><circle cx={x} cy={y} r="2.5" fill="#fffaf0" />{/if}
          {/each}
          <text class="dby-place" x="750" y="372">{track.name}</text>
          <path d={ROAD} class="dby-kerb" />
          <path d={ROAD} class="dby-road" />
          <g transform="translate({SPOTS[0].x} {SPOTS[0].y})"><ellipse rx="130" ry="58" class="dby-start" /><text class="dby-word" y="84">Start</text></g>
          <g transform="translate({SPOTS[FINISH].x} {SPOTS[FINISH].y})">
            <ellipse rx="100" ry="50" class="dby-finish" />
            <path d="M84 6V-150" stroke="#fbeed3" stroke-width="7" stroke-linecap="round" />
            <path d="M84-150h-84v52h84z" fill="#fbeed3" />
            <path d="M0-150h21v17H0zM42-150h21v17H42zM21-133h21v17H21zM63-133h21v17H63zM0-116h21v18H0zM42-116h21v18H42z" fill="#2a2019" />
          </g>
          {#each SPOTS as _, i (i)}{#if i > 0 && i < FINISH}{@render space(i)}{/if}{/each}
          {#each field as r (r.racer)}
            {@const talking = on && 'who' in on && on.t === 'power' && on.who === r.racer}
            <g class="dby-runner" class:dby-out={r.out} style:transform="translate({r.x}px, {r.y}px) scale({r.size})" style:--who={paint(r.playerId)}>
              <ellipse cy="4" rx="50" ry="18" class="dby-disc" class:dby-disc-on={turn?.who === r.racer} />
              <g class="dby-body-art" class:dby-down={r.down} class:dby-hop={(on?.t === 'move' || on?.t === 'warp') && on.who === r.racer} class:dby-talk={talking}>
                <g transform="translate(-74 -166) scale(1.48)"><DerbyRacer racer={r.racer} plain /></g>
              </g>
              {#if r.size > 0.65}<text class="dby-owner" y="46">{r.playerId ? nameOf(r.playerId) : ''}</text>{/if}
            </g>
          {/each}
          {#if on && (on.t === 'power' || on.t === 'point' || on.t === 'down')}
            {@const r = field.find((x) => x.racer === on.who)}
            {#if r}
              {@const words = on.t === 'power' ? RACERS[on.who].shout : on.t === 'point' ? `+${on.n}` : 'Ouch!'}
              {@const w = words.length * 19 + 56}
              {@const x = Math.min(W - w / 2 - 8, Math.max(w / 2 + 8, r.x))}
              {@const y = Math.max(44, r.y - 222 * r.size)}
              <g transform="translate({x} {y})">
                {#key played?.index}
                  <g class="dby-bubble">
                    <path d="M{-w / 2} -36h{w}v62h{-w / 2 + 14}l-14 20-14-20h{-w / 2 + 14}z" fill="#fffaf0" stroke="#2a2019" stroke-width="5" stroke-linejoin="round" />
                    <text y="8">{words}</text>
                  </g>
                {/key}
              </g>
            {/if}
          {/if}
        </svg>
      {:else if room.phase === 'result'}
        <div class="dby-podium" in:fade={{ duration: 400 }}>
          {#each [2, 1, 0] as place (place)}
            {@const p = room.podium.find((x) => x.place === place)}
            {#if p}
              <div class="dby-step dby-step-{place}" style:--who={paint(p.playerId)} in:fly={{ y: 60, duration: 500, delay: place === 1 ? 500 : 150, easing: cubicOut }}>
                <div class="dby-step-art"><DerbyRacer racer={p.racer} /></div>
                <h2>{RACERS[p.racer].name}</h2>
                <p>{p.playerId ? nameOf(p.playerId) : 'A stray, so nobody'} gets {p.points}{place === 0 ? ' for the lie-in' : ''}</p>
                <span class="dby-block">{place === 0 ? 'Zzz' : place === 1 ? '1st' : '2nd'}</span>
              </div>
            {/if}
          {/each}
        </div>
      {:else if room.phase === 'finished'}
        <ol class="dby-final" in:fade={{ duration: 400 }}>
          {#each room.standings ?? [] as s, i (s.id)}
            <li class:dby-won={room.winnerIds.includes(s.id)} style:--who={paint(s.id)} in:fly={{ x: 40, duration: 400, delay: i * 110, easing: cubicOut }}>
              <span>{i + 1}</span><span>{s.name}</span><span>{s.wins ? `${s.wins} ${s.wins === 1 ? 'race' : 'races'} won` : ''}</span><strong>{s.score}</strong>
            </li>
          {/each}
        </ol>
      {:else}
        <div class="dby-wait">
          <div class="dby-parade" aria-hidden="true">{#each LOBBY as id (id)}<span><DerbyRacer racer={id} /></span>{/each}</div>
          <p class="dby-lead">{room.phase === 'countdown' ? 'Pick a team first. Everybody gets one racer for each race.' : room.phase === 'closed' ? '' : 'Every racer cheats in its own way.'}</p>
        </div>
      {/if}
    </main>

    {#if room.phase === 'race' || room.phase === 'result'}
    <aside class="dby-side" class:dby-side-many={playing.length > 5}>
      {#if room.phase === 'race' && up && turn}
        <section class="dby-up" style:--who={paint(up.playerId)}>
          <div class="dby-up-art"><DerbyRacer racer={up.racer} /></div>
          <div class="dby-die" class:dby-die-off={!die} class:dby-die-roll={die && !die.still}>
            {#each Array(9) as _, i (i)}<i class:dby-pip={die && PIPS[die.n]?.includes(i)}></i>{/each}
          </div>
          <h2>{RACERS[up.racer].name}</h2>
          <p>{RACERS[up.racer].power}</p>
        </section>
        <ol class="dby-order">
          {#each order as r (r.racer)}
            <li style:--who={paint(r.playerId)} class:dby-order-out={r.out}>
              <span>{RACERS[r.racer].name}</span><span>{r.out ? 'Out' : r.place === 1 ? '1st' : r.place === 2 ? '2nd' : r.pos}</span>
            </li>
          {/each}
        </ol>
      {/if}
      <section class="dby-scores">
        <p class="dby-kicker">Points</p>
        {#each board as p (p.id)}
          <div class="dby-score" style:--who={paint(p.id)}><span>{p.name}</span><strong>{p.score}</strong></div>
        {/each}
      </section>
    </aside>
    {/if}
  </div>
</div>

<style>
  .dby-root {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    gap: 1cqw;
    padding: 1.4cqw 2cqw;
    font-family: var(--font-body);
    color: var(--chrome-ink);
  }
  .dby-top {
    display: flex;
    align-items: baseline;
    gap: 1.6cqw;
    padding-bottom: 0.7cqw;
    border-bottom: 1px solid var(--on-ink-14);
  }
  .dby-brand,
  .dby-meta,
  .dby-kicker {
    margin: 0;
    font-family: var(--font-mono);
    font-size: 1.1cqw;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    white-space: nowrap;
    color: var(--on-ink-70);
  }
  .dby-mark {
    font-family: var(--font-brand);
    text-transform: none;
    letter-spacing: 0;
    color: var(--accent-on-dark);
  }
  .dby-headline {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 2.2cqw;
    letter-spacing: -0.015em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dby-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 21cqw;
    gap: 1.8cqw;
    min-height: 0;
  }
  .dby-wide {
    grid-template-columns: minmax(0, 1fr);
  }
  .dby-main {
    display: grid;
    min-width: 0;
    min-height: 0;
  }
  .dby-lead {
    margin: 0;
    font-size: 1.7cqw;
    color: var(--on-ink-80);
  }

  /* Picking */
  .dby-market {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-auto-rows: minmax(0, 1fr);
    gap: 1cqw;
    min-height: 0;
  }
  .dby-market-few {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .dby-market-many {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .dby-pick {
    position: relative;
    display: grid;
    grid-template-columns: 38% minmax(0, 1fr);
    align-items: center;
    gap: 0.8cqw;
    min-height: 0;
    padding: 0.8cqw;
    border: 0.15cqw solid var(--on-ink-14);
    border-radius: 2px;
    background: var(--on-ink-05);
  }
  .dby-pick-art {
    height: 100%;
    min-height: 0;
    max-height: 17cqw;
  }
  .dby-pick h2,
  .dby-up h2,
  .dby-step h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 1.6cqw;
    line-height: 1.05;
  }
  .dby-pick p,
  .dby-up p {
    margin: 0.4cqw 0 0;
    font-size: 1.35cqw;
    line-height: 1.25;
    color: var(--on-ink-80);
  }
  .dby-market-many h2 {
    font-size: 1.5cqw;
  }
  .dby-gone {
    border-color: var(--who);
  }
  .dby-gone .dby-pick-text {
    opacity: 0.35;
  }
  .dby-flag {
    position: absolute;
    right: 0.7cqw;
    bottom: 0.7cqw;
    padding: 0.3cqw 0.9cqw;
    border-radius: 2px;
    background: var(--who);
    color: var(--chrome-bg);
    font-size: 1.5cqw;
    font-weight: 700;
  }

  /* To the line */
  .dby-stables {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.8cqw;
    min-height: 0;
  }
  .dby-stable {
    display: grid;
    grid-template-columns: 18cqw minmax(0, 1fr) 11cqw 12cqw;
    align-items: center;
    padding: 0.3cqw 1.2cqw;
    border-left: 0.6cqw solid var(--who);
    background: var(--on-ink-05);
    font-size: 1.9cqw;
  }
  .dby-stable-name {
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dby-stable-team {
    display: flex;
    gap: 0.6cqw;
  }
  .dby-small {
    width: 5cqw;
    height: 5.4cqw;
  }
  .dby-stable-say {
    text-align: right;
    font-size: 1.6cqw;
    color: var(--on-ink-55);
  }
  .dby-ready .dby-stable-say {
    color: var(--who);
    font-weight: 700;
  }

  /* The race */
  .dby-board {
    width: 100%;
    height: 100%;
    min-height: 0;
  }
  .dby-kerb,
  .dby-road {
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .dby-kerb {
    stroke: #4d6b3f;
    stroke-width: 158;
  }
  .dby-road {
    stroke: #6d5038;
    stroke-width: 116;
  }
  .dby-pad {
    fill: #8a694b;
  }
  .dby-pad-odd {
    fill: #7c5c41;
  }
  .dby-star {
    fill: #d99a22;
  }
  .dby-trip {
    fill: #a83a2b;
  }
  .dby-slide {
    fill: #39739a;
  }
  .dby-start {
    fill: #7c5c41;
  }
  .dby-finish {
    fill: #2f7a53;
  }
  .dby-num,
  .dby-word {
    fill: rgb(255 246 226 / 0.6);
    font-family: var(--font-mono);
    font-size: 24px;
    text-anchor: middle;
  }
  .dby-place {
    fill: rgb(255 246 226 / 0.4);
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 46px;
    text-anchor: middle;
  }
  .dby-num-big {
    fill: #fff;
    font-size: 32px;
    font-weight: 700;
  }
  .dby-runner {
    transition:
      transform 190ms ease-in-out,
      opacity 500ms;
  }
  .dby-out {
    opacity: 0;
  }
  .dby-disc {
    fill: var(--who);
    stroke: #2a2019;
    stroke-width: 3;
  }
  .dby-disc-on {
    stroke: #fffaf0;
    stroke-width: 7;
  }
  .dby-body-art {
    transition: transform 260ms ease-in;
  }
  .dby-down {
    transform: rotate(84deg);
  }
  .dby-hop {
    animation: dby-hop 190ms ease-out infinite;
  }
  .dby-talk {
    animation: dby-talk 300ms ease-in-out 3;
  }
  .dby-owner {
    fill: #fffaf0;
    stroke: #2a2019;
    stroke-width: 6;
    paint-order: stroke;
    font-family: var(--font-body);
    font-size: 32px;
    font-weight: 700;
    text-anchor: middle;
  }
  .dby-bubble {
    animation: dby-pop 220ms ease-out both;
  }
  .dby-bubble text {
    fill: #2a2019;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 34px;
    text-anchor: middle;
  }
  @keyframes dby-hop {
    50% {
      transform: translateY(-26px);
    }
  }
  @keyframes dby-talk {
    50% {
      transform: scale(1.14);
    }
  }
  @keyframes dby-pop {
    from {
      transform: scale(0.3);
      opacity: 0;
    }
  }

  /* The side */
  .dby-side {
    display: flex;
    flex-direction: column;
    gap: 1.2cqw;
    min-height: 0;
  }
  .dby-up {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    padding: 1cqw;
    border-top: 0.6cqw solid var(--who);
    background: var(--on-ink-05);
  }
  .dby-up h2,
  .dby-up p {
    grid-column: 1 / -1;
  }
  .dby-up p {
    min-height: 5.1cqw;
  }
  .dby-up-art {
    width: 9cqw;
    height: 10cqw;
  }
  .dby-die {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.4cqw;
    width: 7cqw;
    height: 7cqw;
    padding: 1cqw;
    border-radius: 1cqw;
    background: #fffaf0;
  }
  .dby-die i {
    border-radius: 50%;
  }
  .dby-die .dby-pip {
    background: #2a2019;
  }
  .dby-die-off {
    opacity: 0.12;
  }
  .dby-die-roll {
    animation: dby-roll 260ms linear infinite;
  }
  @keyframes dby-roll {
    25% {
      transform: rotate(14deg) translateY(-0.6cqw);
    }
    75% {
      transform: rotate(-14deg);
    }
  }
  .dby-order {
    display: flex;
    flex-direction: column;
    gap: 0.2cqw;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 1.25cqw;
  }
  .dby-order li,
  .dby-score {
    display: flex;
    justify-content: space-between;
    gap: 1cqw;
    padding: 0.2cqw 0.8cqw;
    border-left: 0.4cqw solid var(--who);
    white-space: nowrap;
  }
  .dby-order-out {
    opacity: 0.4;
    text-decoration: line-through;
  }
  .dby-scores {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.4cqw 1cqw;
    margin-top: auto;
  }
  .dby-scores .dby-kicker {
    grid-column: 1 / -1;
  }
  .dby-score {
    background: var(--on-ink-05);
    font-size: 1.4cqw;
  }
  .dby-score span {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .dby-side-many {
    gap: 0.8cqw;
  }
  .dby-side-many .dby-up-art {
    width: 6.6cqw;
    height: 7.6cqw;
  }
  .dby-side-many .dby-up p {
    min-height: 3.4cqw;
    font-size: 1.2cqw;
  }
  .dby-side-many .dby-order {
    gap: 0;
    font-size: 1.15cqw;
  }
  .dby-side-many .dby-score {
    font-size: 1.25cqw;
  }

  /* After */
  .dby-podium {
    display: flex;
    align-items: flex-end;
    justify-content: center;
    gap: 2cqw;
  }
  .dby-step {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 19cqw;
    text-align: center;
  }
  .dby-step-1 {
    order: 1;
  }
  .dby-step-2 {
    order: 0;
  }
  .dby-step-0 {
    order: 2;
  }
  .dby-step-art {
    width: 13cqw;
    height: 15cqw;
  }
  .dby-step p {
    margin: 0.4cqw 0 0.8cqw;
    font-size: 1.5cqw;
  }
  .dby-block {
    display: grid;
    place-items: center;
    width: 100%;
    height: 6cqw;
    background: var(--who);
    color: var(--chrome-bg);
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 3cqw;
  }
  .dby-step-1 .dby-block {
    height: 12cqw;
  }
  .dby-final {
    align-self: center;
    display: flex;
    flex-direction: column;
    gap: 0.6cqw;
    margin: 0;
    padding: 0 4cqw;
    list-style: none;
    font-size: 2.2cqw;
  }
  .dby-final li {
    display: grid;
    grid-template-columns: 3cqw 1fr auto 6cqw;
    align-items: baseline;
    gap: 1.4cqw;
    padding: 0.5cqw 1.4cqw;
    border-left: 0.6cqw solid var(--who);
    background: var(--on-ink-05);
  }
  .dby-final li span:nth-child(3) {
    font-size: 1.5cqw;
    color: var(--on-ink-70);
  }
  .dby-final strong {
    text-align: right;
    font-family: var(--font-display);
  }
  .dby-final .dby-won {
    background: var(--who);
    color: var(--chrome-bg);
  }
  .dby-final .dby-won span:nth-child(3) {
    color: inherit;
  }
  .dby-wait {
    align-self: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3cqw;
  }
  .dby-parade {
    display: flex;
    gap: 1.4cqw;
  }
  .dby-parade span {
    width: 12cqw;
    height: 14.4cqw;
  }
  @media (prefers-reduced-motion: reduce) {
    .dby-hop,
    .dby-talk,
    .dby-bubble,
    .dby-die-roll {
      animation: none;
    }
  }
</style>
