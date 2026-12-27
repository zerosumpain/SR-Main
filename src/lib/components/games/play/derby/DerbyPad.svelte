<script lang="ts">
  // Daft Derby on a phone at the TV: pick racers when it is your turn, send one
  // to the line in secret, then roll (or do whatever your racer does instead).
  // Drives the wire from `toWire` in $lib/games/daft-derby.
  import { onMount } from 'svelte';
  import type { WireRoom } from '$lib/games/daft-derby';
  import { RACERS, type RacerId } from '$lib/games/daft-derby-racers';
  import DerbyRacer from '../../derby/DerbyRacer.svelte';
  import { COLOURS } from '../../derby/track';
  import { playAct } from '../play-stream';

  let { code, room, skewMs = 0 }: { code: string; room: WireRoom; skewMs?: number } = $props();

  let now = $state(Date.now());
  let chosen = $state<RacerId | null>(null);
  /** Swapping or pulling: which, while a racer is picked for it. */
  let aiming = $state<{ seq: number; key: string } | null>(null);
  let busy = $state(false);
  let toast = $state('');
  let toastTimer: ReturnType<typeof setTimeout> | null = null; // plain handle (svelte5-pitfalls §1)

  onMount(() => {
    const t = setInterval(() => (now = Date.now()), 250);
    return () => {
      clearInterval(t);
      if (toastTimer) clearTimeout(toastTimer);
    };
  });

  const seconds = $derived(room.phaseEndsAt === null ? 0 : Math.max(0, Math.ceil((room.phaseEndsAt - now - skewMs) / 1000)));
  const meAt = $derived(room.players.findIndex((p) => p.id === room.meId));
  const me = $derived(room.players[meAt] ?? null);
  const colour = $derived(COLOURS[Math.max(0, meAt) % COLOURS.length]);
  const nameOf = (id: string | null | undefined) => room.players.find((p) => p.id === id)?.name ?? 'Somebody';
  const myPick = $derived(room.draft?.pickerId === room.meId);
  const picked = $derived(chosen && room.draft?.market.includes(chosen) && !room.draft.taken[chosen] ? chosen : null);
  const racer = $derived(room.mine.racer);
  const runner = $derived(room.race?.runners.find((r) => r.racer === racer) ?? null);
  const seq = $derived(room.turn?.seq ?? 0);
  const aim = $derived(aiming && aiming.seq === seq ? aiming : null);

  const WORDS: Record<string, string> = {
    roll: 'Roll',
    walk: 'Walk 5',
    tunnel: 'Tunnel 6',
    swap: 'Swap places',
    pull: 'Pull somebody here, then roll',
    keep: 'Keep it',
    reroll: 'Roll again',
    double: 'Double it, then fall over',
  };

  async function post(body: Record<string, unknown>) {
    if (busy) return;
    busy = true;
    navigator.vibrate?.(15);
    try {
      await playAct<WireRoom>(code, body);
      aiming = null;
    } catch (err) {
      toast = err instanceof Error ? err.message : 'That did not go through.';
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => (toast = ''), 2600);
    } finally {
      busy = false;
    }
  }

  function press(key: string) {
    if (key === 'swap' || key === 'pull') aiming = { seq, key };
    else void post({ action: 'act', seq, key });
  }
</script>

{#snippet line(id: RacerId, note = '')}
  <span class="dbp-art"><DerbyRacer racer={id} /></span>
  <span class="dbp-text"><strong>{RACERS[id].name}</strong><span>{RACERS[id].power}</span>{#if note}<em>{note}</em>{/if}</span>
{/snippet}

<div class="dbp" style:--who={colour}>
  <header class="dbp-bar"><span>{me?.name ?? ''}</span><span>{me?.score ?? 0} {me?.score === 1 ? 'point' : 'points'}</span></header>

  {#if room.phase === 'draft' && room.draft}
    <h1 class="dbp-title">{myPick ? 'Your pick' : `${nameOf(room.draft.pickerId)} is picking`}</h1>
    <p class="dbp-lead">{myPick ? `${seconds} seconds. Tap one, then take it.` : 'Read up on who is left.'}</p>
    <ul class="dbp-list">
      {#each room.draft.market.filter((id) => !room.draft?.taken[id]) as id (id)}
        <li>
          <button type="button" class="dbp-item" class:dbp-on={picked === id} disabled={!myPick} onclick={() => (chosen = id)}>{@render line(id)}</button>
        </li>
      {/each}
    </ul>
    {#if me?.team.length}
      <h2 class="dbp-kicker">Your team</h2>
      <ul class="dbp-list">{#each me.team as id (id)}<li class="dbp-item dbp-mine">{@render line(id)}</li>{/each}</ul>
    {/if}
    {#if myPick}
      <div class="dbp-dock">
        <button type="button" class="dbp-go" disabled={!picked || busy} onclick={() => post({ action: 'pick', racer: picked })}>
          {picked ? `Take ${RACERS[picked].name}` : 'Tap a racer'}
        </button>
      </div>
    {/if}
  {:else if room.phase === 'lineup'}
    <h1 class="dbp-title">Who runs this one?</h1>
    <p class="dbp-lead">Race {room.raceNumber} of {room.races}{#if room.prize}, worth {room.prize[0]}{/if}. Each racer runs once.</p>
    <ul class="dbp-list">
      {#each me?.team ?? [] as id (id)}
        <li>
          <button type="button" class="dbp-item" class:dbp-on={room.mine.sent === id} disabled={busy} onclick={() => post({ action: 'send', racer: id })}>
            {@render line(id, room.mine.sent === id ? 'Going to the line' : '')}
          </button>
        </li>
      {/each}
    </ul>
  {:else if room.phase === 'race' && racer}
    <section class="dbp-race">
      <div class="dbp-hero"><DerbyRacer {racer} /></div>
      <h1 class="dbp-title">{RACERS[racer].name}</h1>
      <p class="dbp-lead">{RACERS[racer].power}</p>
      {#if room.mine.options.length && aim}
        <p class="dbp-kicker">{aim.key === 'swap' ? 'Swap with' : 'Pull'}</p>
        <div class="dbp-buttons">
          {#each room.mine.targets as id (id)}
            <button type="button" class="dbp-target" disabled={busy} onclick={() => post({ action: 'act', seq, key: aim.key, target: id })}>
              <span class="dbp-face"><DerbyRacer racer={id} /></span>{RACERS[id].name}, on {room.race?.runners.find((r) => r.racer === id)?.pos || 'the start'}
            </button>
          {/each}
          <button type="button" class="dbp-back" onclick={() => (aiming = null)}>Back</button>
        </div>
      {:else if room.mine.options.length}
        <p class="dbp-kicker">{room.turn?.stage === 'rolled' ? `You rolled a ${room.turn.roll}` : 'Your turn'} · {seconds}s</p>
        <div class="dbp-buttons">
          {#each room.mine.options as key, i (key)}
            <button type="button" class={i === 0 ? 'dbp-go dbp-huge' : 'dbp-other'} disabled={busy} onclick={() => press(key)}>{WORDS[key]}</button>
          {/each}
        </div>
      {:else}
        <p class="dbp-status">
          {#if runner?.out}Swallowed. Out of this race.
          {:else if runner?.place}Home {runner.place === 1 ? 'first' : 'second'}!
          {:else if runner?.down}Flat on the floor. You miss a turn.
          {:else}Watch the TV{/if}
        </p>
      {/if}
    </section>
  {:else if room.phase === 'result'}
    <section class="dbp-race">
      {#if racer}<div class="dbp-hero"><DerbyRacer {racer} /></div>{/if}
      <h1 class="dbp-title">{room.podium.some((p) => p.playerId === room.meId) ? `+${room.podium.find((p) => p.playerId === room.meId)?.points}` : 'Nothing this time'}</h1>
      <p class="dbp-lead">{me?.score ?? 0} {me?.score === 1 ? 'point' : 'points'} so far.</p>
    </section>
  {:else if room.phase === 'finished'}
    <h1 class="dbp-title">{room.winnerIds.includes(room.meId) ? 'You win the Derby!' : 'The Derby is over'}</h1>
    <ol class="dbp-table">
      {#each room.standings ?? [] as s, i (s.id)}<li class:dbp-self={s.id === room.meId}><span>{i + 1}. {s.name}</span><span>{s.score}</span></li>{/each}
    </ol>
  {:else}
    <section class="dbp-race">
      <div class="dbp-hero"><DerbyRacer racer="nan" /></div>
      <h1 class="dbp-title">Daft Derby</h1>
      <p class="dbp-lead">{room.phase === 'closed' ? 'This game has ended.' : 'Pick a team, then race them. First and second home score.'}</p>
    </section>
  {/if}

  {#if toast}<p class="dbp-toast" role="status">{toast}</p>{/if}
</div>

<style>
  .dbp {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: calc(100dvh - 120px);
    padding: 12px 0 110px;
    font-family: var(--font-body);
    color: var(--chrome-ink);
  }
  .dbp-bar {
    display: flex;
    justify-content: space-between;
    padding: 8px 12px;
    border-left: 6px solid var(--who);
    background: var(--on-ink-05);
    font-size: var(--fs-body);
    font-weight: 700;
  }
  .dbp-title {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 1.9rem;
    line-height: 1.05;
  }
  .dbp-lead {
    margin: 0;
    font-size: var(--fs-body);
    color: var(--on-ink-80);
  }
  .dbp-kicker {
    margin: 8px 0 0;
    font-family: var(--font-mono);
    font-size: var(--fs-label);
    font-weight: 400;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--on-ink-70);
  }
  .dbp-list,
  .dbp-table {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .dbp-item {
    display: grid;
    grid-template-columns: 64px 1fr;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 8px 12px 8px 8px;
    border: 2px solid var(--on-ink-14);
    border-radius: 2px;
    background: var(--on-ink-05);
    color: inherit;
    font: inherit;
    text-align: left;
    touch-action: manipulation;
  }
  .dbp-on {
    border-color: var(--who);
    background: var(--on-ink-12);
  }
  .dbp-art {
    width: 64px;
    height: 76px;
  }
  .dbp-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: var(--fs-body-sm);
    line-height: 1.35;
  }
  .dbp-text strong {
    font-size: var(--fs-body);
  }
  .dbp-text em {
    font-style: normal;
    font-weight: 700;
    color: var(--who);
  }
  .dbp-race {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    text-align: center;
  }
  .dbp-hero {
    width: 130px;
    height: 156px;
  }
  .dbp-buttons {
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: 100%;
  }
  .dbp-buttons button,
  .dbp-go {
    width: 100%;
    min-height: 56px;
    border: 0;
    border-radius: 2px;
    font-family: var(--font-body);
    font-size: 1.15rem;
    font-weight: 700;
    touch-action: manipulation;
  }
  .dbp-go {
    background: var(--who);
    color: var(--chrome-bg);
  }
  .dbp-buttons .dbp-huge {
    min-height: 120px;
    font-family: var(--font-display);
    font-size: 2.4rem;
  }
  .dbp-buttons .dbp-other,
  .dbp-buttons .dbp-target {
    background: var(--on-ink-12);
    color: var(--chrome-ink);
  }
  .dbp-target {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 6px 12px;
    text-align: left;
  }
  .dbp-face {
    flex: none;
    width: 44px;
    height: 52px;
  }
  .dbp-buttons .dbp-back {
    background: none;
    color: var(--on-ink-80);
  }
  .dbp button:disabled {
    opacity: 0.75;
  }
  .dbp-status {
    margin: 12px 0 0;
    font-size: 1.2rem;
    font-weight: 700;
  }
  .dbp-dock {
    position: fixed;
    inset: auto 0 0;
    padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
    background: var(--chrome-bg);
  }
  .dbp-table li {
    display: flex;
    justify-content: space-between;
    padding: 10px 12px;
    background: var(--on-ink-05);
    font-size: var(--fs-body);
  }
  .dbp-table .dbp-self {
    background: var(--who);
    color: var(--chrome-bg);
    font-weight: 700;
  }
  .dbp-toast {
    position: fixed;
    left: 16px;
    right: 16px;
    bottom: calc(90px + env(safe-area-inset-bottom));
    margin: 0;
    padding: 12px 16px;
    border-radius: 2px;
    background: var(--chrome-ink);
    color: var(--chrome-bg);
    text-align: center;
  }
</style>
