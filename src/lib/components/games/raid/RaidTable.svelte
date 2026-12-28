<script lang="ts">
  // Biscuit Raid on the TV: a larder shelf at night. Every mouse keeps one
  // column: out on the shelf above with tonight's bag of crumbs, its jar at
  // home below, and running home is running down it. On the right something
  // sits under an upturned bowl that rattles, then lifts. The room says
  // nothing about what is under the bowl, or who picked what, until the phase
  // that shows it, so the suspense here is real: this screen does not know.
  //
  // For a weak TV: nothing animates but transform and opacity, the clock ticks
  // four times a second, and the only per-frame work is CSS.
  // Drawn from the room's `toScreen` wire alone.
  import { onMount } from 'svelte';
  import { STING } from '$lib/games/kelly';
  import {
    BUST_MS,
    DANGERS,
    DANGER_IDS,
    DECIDE_MS,
    FOODS,
    REVEAL_MS,
    TREATS,
    TREAT_IDS,
    riskLabel,
    type Card,
    type Danger,
    type ScreenRoom,
  } from '$lib/games/biscuit-raid';
  import RaidBowl from './RaidBowl.svelte';
  import RaidBust from './RaidBust.svelte';
  import RaidFinish from './RaidFinish.svelte';
  import RaidJar from './RaidJar.svelte';
  import RaidMouse from './RaidMouse.svelte';
  import RaidRules from './RaidRules.svelte';
  import RaidThing from './RaidThing.svelte';
  import RaidWall from './RaidWall.svelte';
  import { crumbs, mouseColour, type Mood } from './mice';

  let { room, skewMs = 0 }: { room: ScreenRoom; skewMs?: number } = $props();

  let now = $state(Date.now());
  onMount(() => {
    const ticker = setInterval(() => (now = Date.now()), 250); // a plain handle, never reactive (svelte5-pitfalls §1)
    return () => clearInterval(ticker);
  });

  type Mouse = ScreenRoom['players'][number];

  const n = $derived(room.night);
  const phase = $derived(room.phase);
  const leftMs = $derived(room.phaseEndsAt === null ? 0 : Math.max(0, room.phaseEndsAt - (now + skewMs)));
  const secondsLeft = $derived(Math.ceil(leftMs / 1000));
  /** The decision's two beats: the signs turn over, then the runners go and their jars fill. */
  const landed = $derived(phase !== 'decide' || DECIDE_MS - leftMs > 2_000);
  /** The bowl is properly off: until then this screen keeps what was under it to itself. */
  const shown = $derived((phase !== 'reveal' || REVEAL_MS - leftMs > 550) && (phase !== 'bust' || BUST_MS - leftMs > 550));
  /** After the tumble, the caught mice are back home and sorry. */
  const swept = $derived(phase === 'bust' && BUST_MS - leftMs > 5_600);

  const mice = $derived(room.players.filter((p) => p.status === 'joined').sort((a, b) => a.seat - b.seat));
  const decided = $derived(new Set(n?.decidedIds ?? []));
  const decision = $derived(new Map((n?.decision ?? []).map((d) => [d.playerId, d])));
  const lost = $derived(new Map((phase === 'bust' ? (n?.bust?.lost ?? []) : []).map((l) => [l.playerId, l.crumbs])));
  const nameOf = (id: string) => room.players.find((p) => p.id === id)?.name ?? '?';
  const nameList = (ids: readonly string[]) => {
    const names = ids.map(nameOf);
    return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  };
  const labelOf = (c: Card) => (c.kind === 'food' ? FOODS[c.thing].label : c.kind === 'treat' ? TREATS[c.thing].label : DANGERS[c.thing].label);

  const latest = $derived(n?.turned.length ? n.turned[n.turned.length - 1] : null);
  /** Something is on show beside the mice (the bowl is up). */
  const bowlUp = $derived(phase === 'reveal' || phase === 'choose' || phase === 'hush' || phase === 'decide' || phase === 'bust');
  /** The row of tonight's finds: the newest joins it once everybody has had a look. */
  const finds = $derived((n?.turned ?? []).slice(0, phase === 'reveal' || phase === 'bust' ? -1 : undefined));
  const seen = $derived(new Set((shown ? (n?.turned ?? []) : finds).filter((c) => c.kind === 'danger').map((c) => c.thing as Danger)));
  const leftovers = $derived(n?.shelf ?? 0);

  const outNow = (p: Mouse) => p.out || (phase === 'decide' && decision.has(p.id) && DECIDE_MS - leftMs < 1_100) || (lost.has(p.id) && !swept);
  /** What the bag shows: tonight's haul, or for a runner everything it is taking home. */
  const bagOf = (p: Mouse) => {
    const d = decision.get(p.id);
    if (d?.choice === 'home') return d.banked;
    return lost.get(p.id) ?? p.haul - (shown || !p.out ? 0 : (latest?.each ?? 0));
  };
  /** The jar fills when the mouse gets there, not when the server banks it. */
  const jarOf = (p: Mouse) => p.score - (landed ? 0 : (decision.get(p.id)?.banked ?? 0));
  const tallest = $derived(Math.max(60, ...mice.map((p) => p.score)));
  const moodOf = (p: Mouse): Mood => {
    if (lost.has(p.id)) return shown ? 'dizzy' : 'scared';
    if (!outNow(p)) return phase === 'dawn' ? 'calm' : 'asleep';
    if (phase === 'creep' || phase === 'hush' || (phase === 'reveal' && (!shown || latest?.kind === 'danger'))) return 'scared';
    return 'calm';
  };

  const CAUGHT: Record<Danger, string> = {
    cat: 'The cat is back, and it is hungry',
    trap: 'That was the other mousetrap',
    broom: 'Swept clean off the shelf',
    torch: 'Caught in the torchlight',
    creak: 'That floorboard woke the whole house',
  };
  const SCARES: Record<Danger, string> = {
    cat: 'The cat opens one eye',
    trap: 'A mousetrap, just missed',
    broom: 'A broom goes past',
    torch: 'A torch flicks on, then off',
    creak: 'A floorboard creaks',
  };

  const runners = $derived([...decision.values()].filter((d) => d.choice === 'home'));
  const headline = $derived.by(() => {
    switch (phase) {
      case 'lobby':
        return 'Waiting for the host';
      case 'countdown':
        return 'Lights out';
      case 'night':
        return `Night ${n?.number}`;
      case 'creep':
        return n?.turned.length ? 'Creeping on…' : 'Creeping in…';
      case 'reveal':
        if (!shown) return 'What is it…';
        return latest ? (latest.kind === 'danger' ? SCARES[latest.thing] : labelOf(latest)) : '';
      case 'choose':
        return 'Creep on or run home?';
      case 'hush':
        return 'And they chose…';
      case 'decide':
        if (!runners.length) return 'Nobody blinks';
        if (runners.length === decision.size) return decision.size > 1 ? 'Everybody runs for it' : `${nameOf(runners[0].playerId)} runs for it`;
        if (runners.length === 1) return `${nameOf(runners[0].playerId)} runs home alone`;
        return `${nameList(runners.map((d) => d.playerId))} run home`;
      case 'bust':
        return !shown ? 'What is it…' : n?.bust ? CAUGHT[n.bust.danger] : '';
      case 'dawn':
        return 'Everybody is home';
      case 'finished':
        return winnerLine;
      default:
        return 'This game has ended';
    }
  });

  const dropped = $derived([...lost.values()].reduce((a, b) => a + b, 0));
  /** What would have been next, once the night is over: the "phew" or the "oh no". */
  const nextLine = $derived.by(() => {
    const c = n?.next;
    if (!c) return '';
    if (c.kind === 'danger') return seen.has(c.thing) ? 'Just in time!' : 'Only a scare, as it turns out';
    return `${crumbs(c.crumbs)} left behind`;
  });

  const winnerLine = $derived.by(() => {
    const top = room.standings?.[0]?.score ?? 0;
    if (room.winnerIds.length > 1) return `${nameList(room.winnerIds)} share it with ${top}`;
    if (room.winnerIds.length === 1) return `${nameOf(room.winnerIds[0])} wins with ${crumbs(top)}`;
    return 'Not a crumb between you';
  });


</script>


<div class="raid-root" class:raid-late={phase === 'dawn' || phase === 'finished'}>
  <!-- The larder: back wall, a window with the moon in it, and a shelf of jars that slides by as they creep. -->
  <RaidWall step={n?.step ?? 0} late={phase === 'dawn' || phase === 'finished'} />

  <header class="raid-top">
    <span class="raid-brand"><span class="raid-mark">sr.</span> Biscuit Raid</span>
    {#key headline}<h1 class="raid-headline">{headline}</h1>{/key}
    {#if n && phase !== 'finished'}
      <span class="raid-nights" aria-label="Night {n.number} of {room.nights}">
        <span>Night {n.number} of {room.nights}</span>
        {#each { length: room.nights } as _, i (i)}<i class:raid-night-gone={i < n.number - 1} class:raid-night-now={i === n.number - 1}></i>{/each}
      </span>
    {/if}
  </header>

  {#if phase === 'finished'}
    <RaidFinish {room} />
  {:else if phase === 'lobby' || phase === 'countdown' || phase === 'closed'}
    <RaidRules {mice} />
  {:else if n}
    <!-- Tonight so far, left to right. -->
    <section class="raid-finds">
      <p class="raid-kicker">Tonight so far</p>
      <div class="raid-finds-row">
        {#each finds as c (c.id)}
          <span class="raid-find" class:raid-find-danger={c.kind === 'danger'} class:raid-find-treat={c.kind === 'treat'}>
            <span class="raid-find-art"><RaidThing thing={c.thing} /></span>
            <b>{c.kind === 'danger' ? DANGERS[c.thing].short : c.crumbs}</b>
          </span>
        {:else}
          <span class="raid-quiet">Nothing yet. All quiet.</span>
        {/each}
      </div>
    </section>

    <section class="raid-dangers">
      <p class="raid-kicker">Trouble · seen once, dread it twice</p>
      <div class="raid-dangers-row">
        {#each DANGER_IDS as d (d)}
          {@const live = seen.has(d)}
          <span class="raid-danger" class:raid-danger-live={live} class:raid-danger-hit={phase === 'bust' && shown && n.bust?.danger === d}>
            <span class="raid-danger-art"><RaidThing thing={d} /></span>
            <b>{live ? (phase === 'bust' && shown && n.bust?.danger === d ? 'Twice!' : 'Seen') : DANGERS[d].short}</b>
          </span>
        {/each}
      </div>
    </section>

    <!-- The shelf itself. -->
    <div class="raid-plank" class:raid-plank-creak={phase === 'bust' && n.bust?.danger === 'creak'} aria-hidden="true"></div>

    <section class="raid-lane" style:--cols={Math.max(mice.length, 1)}>
      {#each mice as p, i (p.id)}
        {@const out = outNow(p)}
        {@const d = decision.get(p.id)}
        {@const caught = lost.has(p.id) && !swept}
        <div class="raid-col" style:--mouse={mouseColour(p.seat)} style:--i={i}>
          {#if out && (phase === 'choose' || phase === 'hush' || (phase === 'decide' && d))}
            {#key phase === 'decide'}
              <span
                class="raid-sign"
                class:raid-sign-in={phase !== 'decide' && decided.has(p.id)}
                class:raid-sign-wait={phase === 'choose' && !decided.has(p.id)}
                class:raid-sign-hush={phase === 'hush'}
                class:raid-sign-on={phase === 'decide' && d?.choice === 'on'}
                class:raid-sign-home={phase === 'decide' && d?.choice === 'home'}
              >
                {#if phase === 'decide'}{d?.choice === 'home' ? 'Home' : 'On'}{:else if decided.has(p.id) || phase === 'hush'}?{:else}…{/if}
              </span>
            {/key}
          {/if}
          <div class="raid-mover" class:raid-home={!out} class:raid-bolt={phase === 'decide' && !out}>
            <div class="raid-act" class:raid-creep={phase === 'creep' && out} class:raid-jump={phase === 'reveal' && shown && latest?.kind === 'danger' && out} class:raid-tumble={caught}>
              <RaidMouse seat={p.seat} mood={moodOf(p)} />
              {#if out || (phase === 'decide' && !landed && d)}
                <span class="raid-bag" class:raid-bag-empty={bagOf(p) === 0} class:raid-bag-lost={caught && shown}>{bagOf(p)}</span>
              {/if}
            </div>
          </div>
          <span class="raid-name" class:raid-name-long={mice.length > 5 && p.name.length > 8}>{p.name}</span>
          <span class="raid-jar" class:raid-jar-gain={phase === 'decide' && landed && d?.choice === 'home'}>
            <RaidJar level={jarOf(p) / tallest} />
            <b>{jarOf(p)}</b>
          </span>
        </div>
      {/each}
    </section>

    <!-- Under the bowl. -->
    <RaidBowl {phase} latest={bowlUp ? latest : null} next={phase === 'dawn' ? n.next : null} />

    <section class="raid-panel">
      {#if !shown}
        <!-- Nothing said until it can be seen. -->
      {:else if phase === 'reveal' && latest}
        {#if latest.kind === 'food'}
          <p class="raid-big">{latest.crumbs} <small>crumbs</small></p>
          <p class="raid-say">{latest.each} each{leftovers ? `, ${leftovers} on the shelf` : ''}</p>
        {:else if latest.kind === 'treat'}
          <p class="raid-big">Treat! <small>worth {latest.crumbs}</small></p>
          <p class="raid-say">For a mouse who runs home alone</p>
        {:else}
          <p class="raid-big">Only a scare</p>
          <p class="raid-say">{room.dangersLeft[latest.thing] > 1 ? 'Again tonight and you drop the lot' : 'And that was the last one in the house'}</p>
        {/if}
      {:else if phase === 'bust' && n.bust}
        <p class="raid-big">{crumbs(dropped)} <small>on the floor</small></p>
        <p class="raid-say">{n.bust.escaped.length ? `${nameList(n.bust.escaped)} got out just in time` : dropped ? 'Not one mouse saw it coming' : 'Nothing to lose, at least'}</p>
      {:else if phase === 'dawn'}
        <p class="raid-big">{n.next ? 'Next up was…' : 'Safe and sound'}</p>
        <p class="raid-say">{n.next ? `${labelOf(n.next)}. ${nextLine}` : `${crumbs(n.banked)} brought home tonight`}</p>
      {:else if phase !== 'night'}
        <div class="raid-shelf">
          <span class="raid-kicker">Left on the shelf</span>
          <span class="raid-shelf-row">
            <b>{leftovers}</b> {leftovers === 1 ? 'crumb' : 'crumbs'}
            {#each n.treatsOnShelf as t (t)}<span class="raid-shelf-treat"><RaidThing thing={t} /></span>{/each}
          </span>
        </div>
        <p class="raid-risk" class:raid-risk-high={n.risk.bad > 0}>{riskLabel(n.risk)}</p>
        {#if phase === 'choose'}
          <span class="raid-clock" class:raid-clock-low={secondsLeft <= 3}>{secondsLeft}</span>
          {#key n.step}
            <span class="raid-timer"><i style:animation-duration="{room.chooseMs}ms" style:animation-delay="{leftMs ? leftMs - room.chooseMs : 0}ms"></i></span>
          {/key}
        {/if}
      {/if}
    </section>

    {#if phase === 'bust' && n.bust}
      <RaidBust danger={n.bust.danger} />
    {:else if phase === 'night'}
      <div class="raid-title">
        <p class="raid-title-night">Night {n.number}</p>
        <div class="raid-title-treat">
          <span><RaidThing thing={TREAT_IDS.includes(n.treat) ? n.treat : 'cherry'} /></span>
          <p><b>{TREATS[n.treat].label}</b> is in the larder tonight, worth {TREATS[n.treat].crumbs}. Run home alone to carry it.</p>
        </div>
      </div>
    {/if}
  {/if}

  <footer class="raid-foot"><span class="raid-mark">sr.</span> {STING}</footer>
</div>

<style>
  .raid-root {
    --raid-ink: #1b1411;
    --raid-cream: #fff4dc;
    --raid-night: #171c33;
    --raid-night-deep: #0e1122;
    --raid-wood: #452a17;
    --raid-wood-lit: #b67a45;
    --raid-gold: #f2bd4b;
    --raid-alarm: #ef5a3c;
    --raid-teal: #3fb3a8;
    position: absolute;
    inset: 0;
    overflow: hidden;
    font-family: var(--font-body);
    color: var(--raid-cream);
    background: radial-gradient(circle at 82% 48%, #3a3a55 0%, var(--raid-night) 38%, var(--raid-night-deep) 100%);
  }
  .raid-late {
    background: radial-gradient(circle at 82% 48%, #6b4a52 0%, #2c2540 45%, var(--raid-night-deep) 100%);
  }
  b {
    font-weight: inherit;
  }

  /* The header. */
  .raid-top {
    position: absolute;
    left: 2cqw;
    right: 2cqw;
    top: 1.3cqw;
    height: 4.2cqw;
    display: flex;
    align-items: center;
    gap: 1.8cqw;
  }
  .raid-brand,
  .raid-nights,
  .raid-kicker,
  .raid-foot {
    font-family: var(--font-mono);
    font-size: 1.15cqw;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    white-space: nowrap;
    color: #b9bdd6;
  }
  .raid-kicker {
    margin: 0;
    letter-spacing: 0.08em;
  }
  .raid-mark {
    font-family: var(--font-brand);
    text-transform: none;
    letter-spacing: 0;
    color: var(--accent-on-dark);
  }
  .raid-headline {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 3.2cqw;
    line-height: 1.15;
    letter-spacing: -0.015em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    animation: raid-drop 340ms ease-out both;
  }
  .raid-nights {
    display: flex;
    align-items: center;
    gap: 0.6cqw;
  }
  .raid-nights span {
    margin-right: 0.4cqw;
  }
  .raid-nights i {
    width: 1.3cqw;
    height: 1.3cqw;
    border-radius: 50%;
    border: 0.18cqw solid #b9bdd6;
  }
  .raid-nights .raid-night-gone {
    background: #6a7096;
    border-color: #6a7096;
  }
  .raid-nights .raid-night-now {
    background: var(--raid-gold);
    border-color: var(--raid-gold);
  }

  /* Tonight's finds. */
  .raid-finds {
    position: absolute;
    left: 2cqw;
    top: 6cqw;
    width: 61cqw;
  }
  .raid-finds-row {
    display: flex;
    gap: 0.5cqw;
    height: 7.6cqw;
    align-items: flex-end;
  }
  .raid-find {
    flex: 0 1 5.4cqw;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.2cqw;
    animation: raid-pop 360ms ease-out both;
  }
  .raid-find-art {
    width: 4.6cqw;
    max-width: 100%;
  }
  .raid-find b {
    font-family: var(--font-display);
    font-size: 1.6cqw;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
  }
  .raid-find-danger b {
    font-size: 1.25cqw;
    line-height: 1.55;
    color: #ff9d83;
  }
  .raid-find-treat b {
    color: var(--raid-gold);
  }
  .raid-quiet {
    align-self: center;
    font-size: 1.8cqw;
    color: #b9bdd6;
  }

  /* The five dangers. */
  .raid-dangers {
    position: absolute;
    right: 2cqw;
    top: 6cqw;
    width: 32cqw;
  }
  .raid-dangers-row {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 0.5cqw;
    margin-top: 0.4cqw;
  }
  .raid-danger {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.2cqw;
    padding: 0.5cqw 0.3cqw 0.3cqw;
    border: 0.2cqw solid transparent;
    border-radius: 2px;
    background: rgb(255 255 255 / 5%);
  }
  .raid-danger-art {
    width: 4cqw;
    opacity: 0.38;
  }
  .raid-danger b {
    font-family: var(--font-display);
    font-size: 1.3cqw;
    line-height: 1.25;
    white-space: nowrap;
    color: #b9bdd6;
  }
  .raid-danger-live {
    border-color: var(--raid-alarm);
    background: #4a2230;
  }
  .raid-danger-live .raid-danger-art {
    opacity: 1;
  }
  .raid-danger-live b {
    color: var(--raid-cream);
  }
  .raid-danger-hit {
    background: var(--raid-alarm);
    animation: raid-thump 420ms ease-in-out 3 both;
  }

  /* The shelf the mice walk on; their names are on its edge. */
  .raid-plank {
    position: absolute;
    left: -2cqw;
    right: -2cqw;
    top: 36.4cqw;
    height: 3.8cqw;
    background: linear-gradient(var(--raid-wood-lit) 0 0.9cqw, var(--raid-wood) 0.9cqw 100%);
    border-bottom: 0.5cqw solid #24140a;
  }
  .raid-plank-creak {
    animation: raid-seesaw 900ms ease-in-out 3 both;
  }
  .raid-lane {
    position: absolute;
    left: 1.5cqw;
    top: 16cqw;
    width: 63cqw;
    height: 38cqw;
    display: grid;
    grid-template-columns: repeat(var(--cols), minmax(0, 12cqw));
    justify-content: center;
  }
  .raid-col {
    position: relative;
    min-width: 0;
  }
  /* A mouse and its bag, standing on the shelf (or, .raid-home, by its jar). */
  .raid-mover {
    position: absolute;
    left: 50%;
    top: 10.7cqw;
    width: 8.4cqw;
    margin-left: -4.2cqw;
    transform-origin: 50% 100%;
    transition: transform 700ms ease-in-out;
    z-index: 2;
  }
  .raid-home {
    transform: translate(2cqw, 15.7cqw) scale(0.5);
  }
  .raid-bolt {
    transition: transform 850ms cubic-bezier(0.5, -0.3, 0.7, 1);
  }
  .raid-bag {
    position: absolute;
    left: 50%;
    bottom: 0.4cqw;
    min-width: 4.4cqw;
    padding: 0.3cqw 0.6cqw;
    transform: translateX(-50%);
    border: 0.25cqw solid var(--raid-ink);
    border-radius: 100px;
    background: var(--raid-cream);
    color: var(--raid-ink);
    font-family: var(--font-display);
    font-size: 2.3cqw;
    line-height: 1.1;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .raid-bag-empty {
    opacity: 0.75;
  }
  .raid-bag-lost {
    background: var(--raid-alarm);
  }
  .raid-name {
    position: absolute;
    left: 0.2cqw;
    right: 0.2cqw;
    top: 21.5cqw;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 1.65cqw;
    line-height: 1.35;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--mouse);
  }
  .raid-name-long {
    font-size: 1.25cqw;
    line-height: 1.8;
  }
  .raid-jar {
    position: absolute;
    left: 50%;
    top: 27cqw;
    width: 6.4cqw;
    margin-left: -4.4cqw;
    z-index: 3;
  }
  .raid-jar b {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 1.1cqw;
    font-family: var(--font-display);
    font-size: 2.7cqw;
    line-height: 1;
    text-align: center;
    font-variant-numeric: tabular-nums;
    color: var(--raid-ink);
    -webkit-text-stroke: 0.5cqw var(--raid-cream);
    paint-order: stroke fill;
  }
  .raid-jar-gain {
    animation: raid-thump 420ms ease-in-out 2 both;
  }

  /* Each mouse's sign: thinking, picked (face down), then turned over all at once. */
  .raid-sign {
    position: absolute;
    left: 50%;
    top: 5.8cqw;
    width: 7cqw;
    margin-left: -3.5cqw;
    padding: 0.5cqw 0;
    border: 0.25cqw solid var(--raid-ink);
    border-radius: 2px;
    font-family: var(--font-display);
    font-size: 2cqw;
    line-height: 1.2;
    text-align: center;
    color: var(--raid-ink);
    background: var(--raid-cream);
    z-index: 4;
  }
  .raid-sign-wait {
    background: transparent;
    border-color: #6a7096;
    border-style: dashed;
    color: #b9bdd6;
  }
  .raid-sign-in {
    background: var(--mouse);
    animation: raid-pop 260ms ease-out both;
  }
  .raid-sign-hush {
    background: var(--mouse);
    animation: raid-tremble 160ms linear infinite;
  }
  .raid-sign-on,
  .raid-sign-home {
    animation: raid-flip 420ms ease-out both;
  }
  .raid-sign-on {
    background: var(--raid-teal);
  }
  .raid-sign-home {
    background: var(--raid-gold);
  }

  /* What the mice do on the shelf. */
  .raid-act {
    position: relative;
  }
  .raid-creep {
    animation: raid-tiptoe 620ms ease-in-out infinite;
    animation-delay: calc(var(--i) * -140ms);
  }
  .raid-jump {
    animation: raid-jump 520ms ease-out both;
  }
  .raid-tumble {
    animation: raid-tumble 2.6s cubic-bezier(0.3, 0, 0.7, 1) both;
    animation-delay: calc(650ms + var(--i) * 110ms);
  }
  .raid-col:nth-child(even) .raid-tumble {
    animation-name: raid-tumble-back;
  }

  /* The panel under the bowl. */
  .raid-panel {
    position: absolute;
    right: 2cqw;
    top: 41.6cqw;
    width: 32cqw;
    height: 11.2cqw;
  }
  .raid-big {
    margin: 0.4cqw 0 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 3.1cqw;
    line-height: 1.1;
    letter-spacing: -0.015em;
    white-space: nowrap;
  }
  .raid-big small {
    font-size: 2cqw;
    color: #d9cdb4;
  }
  .raid-say {
    margin: 0.6cqw 0 0;
    font-size: 1.9cqw;
    line-height: 1.25;
    color: var(--raid-cream);
  }
  .raid-shelf-row {
    display: flex;
    align-items: baseline;
    gap: 0.6cqw;
    height: 4cqw;
    font-size: 1.8cqw;
  }
  .raid-shelf-row b {
    font-family: var(--font-display);
    font-size: 3.2cqw;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
  }
  .raid-shelf-treat {
    width: 3.4cqw;
    align-self: center;
  }
  .raid-risk {
    margin: 0.7cqw 0 0;
    font-size: 1.9cqw;
    line-height: 1.2;
    color: #b9bdd6;
    white-space: nowrap;
  }
  .raid-risk-high {
    color: #ffb19c;
  }
  .raid-clock {
    position: absolute;
    right: 0;
    top: 0;
    font-family: var(--font-display);
    font-size: 5.4cqw;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: var(--raid-gold);
  }
  .raid-clock-low {
    color: var(--raid-alarm);
  }
  .raid-timer {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0.6cqw;
    height: 0.9cqw;
    overflow: hidden;
    border-radius: 100px;
    background: rgb(255 255 255 / 12%);
  }
  .raid-timer i {
    display: block;
    height: 100%;
    background: var(--raid-gold);
    transform-origin: 0 50%;
    animation: raid-drain 12s linear both;
  }

  /* The night's title. */
  .raid-title {
    position: absolute;
    inset: 0;
    z-index: 6;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1.4cqw;
    background: rgb(10 12 26 / 86%);
    animation: raid-title 4s ease-in-out both;
  }
  .raid-title-night {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 11cqw;
    line-height: 1;
    letter-spacing: -0.03em;
    animation: raid-pop 480ms ease-out 150ms both;
  }
  .raid-title-treat {
    display: flex;
    align-items: center;
    gap: 1.6cqw;
    animation: raid-pop 480ms ease-out 600ms both;
  }
  .raid-title-treat span {
    width: 9cqw;
    flex: none;
  }
  .raid-title-treat p {
    margin: 0;
    width: 36cqw;
    font-size: 2.3cqw;
    line-height: 1.3;
  }
  .raid-title-treat b {
    font-family: var(--font-display);
    color: var(--raid-gold);
  }

  .raid-foot {
    position: absolute;
    left: 2cqw;
    bottom: 0.5cqw;
    font-size: 0.95cqw;
    letter-spacing: 0.08em;
    color: #8f94b4;
  }

  @keyframes raid-drop {
    from {
      opacity: 0;
      transform: translateY(-1cqw);
    }
  }
  @keyframes raid-pop {
    0% {
      opacity: 0;
      transform: scale(0.5);
    }
    70% {
      opacity: 1;
      transform: scale(1.12);
    }
  }
  @keyframes raid-thump {
    50% {
      transform: scale(1.16);
    }
  }
  @keyframes raid-tremble {
    0%,
    100% {
      transform: rotate(-3deg);
    }
    50% {
      transform: rotate(3deg) translateY(-0.2cqw);
    }
  }
  @keyframes raid-flip {
    from {
      transform: scaleX(0);
    }
    60% {
      transform: scaleX(1.25) scaleY(1.15);
    }
  }
  @keyframes raid-tiptoe {
    0%,
    100% {
      transform: translate(0, 0) rotate(-4deg);
    }
    50% {
      transform: translate(0.4cqw, -0.7cqw) rotate(4deg);
    }
  }
  @keyframes raid-jump {
    35% {
      transform: translateY(-3cqw) scale(0.94, 1.12);
    }
    75% {
      transform: translateY(0) scale(1.1, 0.88);
    }
  }
  @keyframes raid-tumble {
    0% {
      transform: none;
    }
    30% {
      transform: translate(-3cqw, -13cqw) rotate(-200deg);
    }
    100% {
      transform: translate(-9cqw, 46cqw) rotate(-760deg);
    }
  }
  @keyframes raid-tumble-back {
    0% {
      transform: none;
    }
    30% {
      transform: translate(3cqw, -16cqw) rotate(220deg);
    }
    100% {
      transform: translate(8cqw, 46cqw) rotate(820deg);
    }
  }
  @keyframes raid-seesaw {
    25% {
      transform: rotate(-2.4deg);
    }
    75% {
      transform: rotate(2.4deg);
    }
  }
  @keyframes raid-title {
    0% {
      opacity: 0;
    }
    10%,
    88% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }
  @keyframes raid-drain {
    to {
      transform: scaleX(0);
    }
  }
  /* Still: things appear and change, nothing flies, flashes or shakes. */
  @media (prefers-reduced-motion: reduce) {
    .raid-root :global(*) {
      animation: none !important;
      transition: none !important;
    }
    .raid-timer {
      display: none;
    }
    .raid-tumble {
      transform: rotate(80deg);
    }
  }
</style>
