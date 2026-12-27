<script lang="ts">
  // Biscuit Raid on a phone at the TV: two enormous buttons, creep on or run
  // home, over what is in your bag tonight and what is safe in the jar. A
  // choice can be changed until the TV shows them all; saying nothing creeps
  // on. Drives the wire from `toWire` in $lib/games/biscuit-raid, which never
  // carries anybody else's choice, and posts `{ action: 'choose', night,
  // step, choice }` through the party's act route.
  import { onMount } from 'svelte';
  import { DANGERS, FOODS, TREATS, riskLabel, type Choice, type WireRoom } from '$lib/games/biscuit-raid';
  import RaidMouse from '../../raid/RaidMouse.svelte';
  import RaidThing from '../../raid/RaidThing.svelte';
  import { crumbs, mouseColour } from '../../raid/mice';
  import { playAct } from '../play-stream';

  let { code, room, skewMs = 0 }: { code: string; room: WireRoom; skewMs?: number } = $props();

  let now = $state(Date.now());
  /** A choice on its way, until the wire shows it. */
  let sent = $state<{ step: number; choice: Choice } | null>(null);
  let toast = $state<{ text: string; key: number } | null>(null);

  // Plain handles, never reactive (svelte5-pitfalls §1).
  let ticker: ReturnType<typeof setInterval> | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let toastSeq = 0;

  onMount(() => {
    ticker = setInterval(() => (now = Date.now()), 250);
    return () => {
      if (ticker) clearInterval(ticker);
      if (toastTimer) clearTimeout(toastTimer);
      ticker = null;
      toastTimer = null;
    };
  });

  const n = $derived(room.night);
  const me = $derived(room.players.find((p) => p.id === room.meId) ?? null);
  const seat = $derived(me?.seat ?? 0);
  const out = $derived(!!me?.out);
  const latest = $derived(n?.turned.length ? n.turned[n.turned.length - 1] : null);
  const picking = $derived(out && (room.phase === 'choose' || room.phase === 'hush'));
  const secondsLeft = $derived(room.phaseEndsAt ? Math.max(0, Math.ceil((room.phaseEndsAt - now - skewMs) / 1000)) : 0);
  const chosen = $derived(picking && n ? (sent?.step === n.step ? sent.choice : room.mine) : null);
  const outCount = $derived(room.players.filter((p) => p.status === 'joined' && p.out).length);

  const mineDecided = $derived(n?.decision?.find((d) => d.playerId === room.meId) ?? null);
  const mineLost = $derived(room.phase === 'bust' ? (n?.bust?.lost.find((l) => l.playerId === room.meId) ?? null) : null);


  /** The line over the buttons: what just happened, or what to do. */
  const line = $derived.by(() => {
    if (!n) return '';
    if (room.phase === 'choose') return chosen ? 'Change your mind until the TV shows it' : 'Say nothing and you creep on';
    if (room.phase === 'hush') return 'Last chance to change your mind';
    if (room.phase === 'decide') return mineDecided?.choice === 'on' ? 'You creep on…' : '';
    if (room.phase === 'reveal' && latest) {
      if (latest.kind === 'food') return `${FOODS[latest.thing].label}: ${latest.each} for you`;
      if (latest.kind === 'treat') return `${TREATS[latest.thing].label}! Yours if you run home alone`;
      return `${DANGERS[latest.thing].label}. Only a scare`;
    }
    return 'Eyes on the TV…';
  });

  const homeHead = $derived.by(() => {
    if (mineLost) return 'Caught!';
    if (room.phase === 'dawn') return 'Everybody is home';
    return 'Home safe';
  });
  const homeLine = $derived.by(() => {
    if (mineLost) return mineLost.crumbs ? `You dropped ${crumbs(mineLost.crumbs)}` : 'At least your bag was empty';
    if (mineDecided) {
      const extras = [mineDecided.share ? `${mineDecided.share} off the shelf` : '', mineDecided.treats ? `a treat worth ${mineDecided.treats}` : ''].filter(Boolean);
      return `${crumbs(mineDecided.banked)} in the jar${extras.length ? `, with ${extras.join(' and ')}` : ''}`;
    }
    if (room.phase === 'bust') return 'You were well out of that';
    return outCount ? `${outCount} still out on the shelf` : 'Sleep well, little mouse';
  });

  const myRank = $derived.by(() => {
    const list = room.standings ?? [];
    const mine = list.find((s) => s.id === room.meId);
    // Ties share the place of the first of them.
    return mine ? list.findIndex((s) => s.score === mine.score) + 1 : null;
  });
  const ordinal = (k: number) => `${k}${['th', 'st', 'nd', 'rd'][k] ?? 'th'}`;

  function say(text: string) {
    toast = { text, key: ++toastSeq };
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast = null), 2400);
  }

  async function pick(choice: Choice) {
    if (!picking || !n || chosen === choice) return;
    const step = n.step;
    const mine = { step, choice };
    sent = mine;
    navigator.vibrate?.(15);
    try {
      await playAct<WireRoom>(code, { action: 'choose', night: n.number, step, choice });
    } catch (err) {
      // Only undo this tap: a later one may already have replaced it.
      if (sent?.step === step && sent.choice === choice) sent = null;
      say(err instanceof Error ? err.message : 'That did not go through.');
    }
  }
</script>

<div class="rpad" style:--mouse={mouseColour(seat)}>
  {#if room.phase === 'lobby' || room.phase === 'countdown'}
    <section class="rpad-centre">
      <span class="rpad-mouse"><RaidMouse {seat} /></span>
      <p class="rpad-kicker">Biscuit Raid</p>
      <h1 class="rpad-title">This mouse is you</h1>
      <p class="rpad-lead">Gather crumbs with everybody else, then run home before the same trouble turns up twice.</p>
    </section>
  {:else if room.phase === 'finished'}
    <section class="rpad-finish">
      <span class="rpad-mouse"><RaidMouse {seat} mood={room.winnerIds.includes(room.meId) ? 'calm' : 'asleep'} /></span>
      <h1 class="rpad-title">
        {#if room.winnerIds.includes(room.meId)}{room.winnerIds.length > 1 ? 'You share it' : 'You win'}{:else if myRank}{ordinal(myRank)}{:else}Finished{/if}
      </h1>
      <p class="rpad-lead">{crumbs(me?.score ?? 0)} in the jar.</p>
      {#if room.standings?.length}
        <ol class="rpad-list">
          {#each room.standings as s, i (s.id)}
            <li class:rpad-me={s.id === room.meId}><span>{i + 1}. {s.name}</span><span>{s.score}</span></li>
          {/each}
        </ol>
      {/if}
    </section>
  {:else if room.phase === 'closed' || !n || !me}
    <section class="rpad-centre">
      <p class="rpad-kicker">Biscuit Raid</p>
      <p class="rpad-lead">This game has ended.</p>
    </section>
  {:else}
    <header class="rpad-top">
      <span class="rpad-small"><RaidMouse {seat} mood={mineLost ? 'dizzy' : out ? 'calm' : 'asleep'} /></span>
      <span class="rpad-figure"><span class="rpad-kicker">Tonight</span><b>{mineLost ? 0 : me.haul}</b></span>
      <span class="rpad-figure rpad-safe"><span class="rpad-kicker">In the jar</span><b>{me.score}</b></span>
      <span class="rpad-kicker rpad-night">Night {n.number}/{room.nights}</span>
    </header>

    {#if out}
      <div class="rpad-info">
        <p class="rpad-line" role="status">{line}</p>
        <p class="rpad-shelf">
          <span>{n.shelf ? `${crumbs(n.shelf)} left on the shelf` : 'Shelf is bare'}</span>
          {#each n.treatsOnShelf as t (t)}<span class="rpad-treat"><RaidThing thing={t} /></span>{/each}
        </p>
        <p class="rpad-risk" class:rpad-risk-high={n.risk.bad > 0}>{riskLabel(n.risk)}</p>
      </div>
      <div class="rpad-buttons" class:rpad-idle={!picking}>
        <button type="button" class="rpad-on" class:rpad-picked={chosen === 'on'} aria-pressed={chosen === 'on'} disabled={!picking} onclick={() => pick('on')}>
          Creep on
          <small>{chosen === 'on' ? 'Picked' : 'More crumbs, more danger'}</small>
        </button>
        <button type="button" class="rpad-home" class:rpad-picked={chosen === 'home'} aria-pressed={chosen === 'home'} disabled={!picking} onclick={() => pick('home')}>
          Run home
          <small>{chosen === 'home' ? 'Picked' : me.haul ? `Keep your ${me.haul}` : 'Nothing in the bag yet'}</small>
        </button>
      </div>
      <p class="rpad-clock">{room.phase === 'choose' ? secondsLeft : ''}</p>
    {:else}
      <section class="rpad-centre" class:rpad-caught={!!mineLost}>
        <span class="rpad-mouse"><RaidMouse {seat} mood={mineLost ? 'dizzy' : 'asleep'} /></span>
        <h1 class="rpad-title">{homeHead}</h1>
        <p class="rpad-lead">{homeLine}</p>
      </section>
    {/if}
  {/if}

  {#if toast}
    {#key toast.key}
      <p class="rpad-toast" role="alert">{toast.text}</p>
    {/key}
  {/if}
</div>

<style>
  .rpad {
    --rpad-ink: #1b1411;
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: calc(100dvh - 120px);
    padding: 12px 0 16px;
    background: var(--chrome-bg);
    color: var(--chrome-ink);
  }
  .rpad-centre,
  .rpad-finish {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    text-align: center;
  }
  .rpad-centre {
    flex: 1;
    justify-content: center;
  }
  /* The TV shows the catch first; the phone follows a beat later. */
  .rpad-caught {
    animation: rpad-in 300ms ease-out 900ms both;
  }
  .rpad-mouse {
    width: 132px;
  }
  .rpad-finish .rpad-mouse {
    width: 96px;
  }
  .rpad-kicker {
    margin: 0;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    font-weight: 400;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    white-space: nowrap;
    color: var(--on-ink-70);
  }
  .rpad-title {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 2.5rem;
    line-height: 1.05;
    letter-spacing: -0.02em;
  }
  .rpad-lead {
    margin: 0;
    font-family: var(--font-body);
    font-size: var(--fs-body);
    line-height: 1.45;
    color: var(--on-ink-80);
  }
  .rpad-top {
    display: flex;
    align-items: center;
    gap: 18px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--on-ink-14);
  }
  .rpad-small {
    width: 44px;
    flex: none;
  }
  .rpad-figure {
    display: flex;
    flex-direction: column;
  }
  .rpad-figure b {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 2.25rem;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: var(--mouse);
  }
  .rpad-safe b {
    color: var(--chrome-ink);
  }
  .rpad-night {
    margin-left: auto;
    align-self: flex-start;
  }
  .rpad-info {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-family: var(--font-body);
    font-size: var(--fs-body-sm);
    color: var(--on-ink-80);
  }
  .rpad-info p {
    margin: 0;
  }
  .rpad-info .rpad-line {
    font-size: var(--fs-body);
    font-weight: 600;
    color: var(--chrome-ink);
  }
  .rpad-shelf {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 30px;
  }
  .rpad-treat {
    width: 28px;
  }
  .rpad-info .rpad-risk-high {
    color: var(--accent-on-dark);
  }
  .rpad-buttons {
    flex: 1;
    display: grid;
    grid-template-rows: 1fr 1fr;
    gap: 12px;
    transition: opacity 200ms ease;
  }
  .rpad-idle {
    opacity: 0.35;
  }
  .rpad-buttons button {
    min-height: 130px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    border: 4px solid transparent;
    border-radius: 2px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: clamp(2.2rem, 12vw, 3.6rem);
    line-height: 1;
    letter-spacing: -0.02em;
    color: var(--rpad-ink);
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
    cursor: pointer;
    transition: transform 80ms ease-out;
  }
  .rpad-buttons button:not(:disabled):active {
    transform: scale(0.97);
  }
  .rpad-buttons button:disabled {
    cursor: default;
  }
  .rpad-buttons small {
    font-family: var(--font-body);
    font-size: var(--fs-body);
    font-weight: 600;
    letter-spacing: 0;
  }
  .rpad-on {
    background: #3fb3a8;
  }
  .rpad-home {
    background: #f2bd4b;
  }
  .rpad-buttons .rpad-picked {
    border-color: var(--chrome-ink);
    outline: 4px solid var(--rpad-ink);
    outline-offset: -8px;
  }
  .rpad-clock {
    margin: 0;
    height: 2rem;
    font-family: var(--font-display);
    font-size: 2rem;
    line-height: 1;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .rpad-list {
    width: 100%;
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .rpad-list li {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 12px;
    background: var(--on-ink-05);
    font-family: var(--font-mono);
    font-size: var(--fs-body-sm);
  }
  .rpad-list li.rpad-me {
    background: var(--on-ink-12);
  }
  .rpad-toast {
    position: fixed;
    left: 50%;
    bottom: calc(24px + env(safe-area-inset-bottom));
    transform: translateX(-50%);
    width: max-content;
    max-width: calc(100vw - 32px);
    margin: 0;
    padding: 12px 18px;
    border-radius: 2px;
    background: var(--chrome-ink);
    color: var(--chrome-bg);
    font-family: var(--font-body);
    font-size: var(--fs-body-sm);
    text-align: center;
  }
  @keyframes rpad-in {
    from {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .rpad-caught {
      animation: none;
    }
    .rpad-buttons,
    .rpad-buttons button {
      transition: none;
    }
  }
</style>
