<script lang="ts">
  // The rolling figure. At rest it is plain text, so it can be read, copied
  // and printed, and it is all there without JavaScript. When the page
  // is scrolled down to it, and when the number changes, its digits roll like a mileometer and
  // then turn back into text. While it waits to roll it is not to be seen: a
  // row of noughts is a figure too, and a wrong one. For the same reason one that a
  // cut brings in is simply there, with its true digits, and does not roll. `hero` sizes it to its column from its own
  // width in ems, so 9 and 7,250 both fit whatever the screen.
  import { onMount, untrack } from 'svelte';
  import { emVar } from '$lib/design/word-width';
  import { emWidth, full, reels, type Reel } from '$lib/now/maths';
  import { useStage } from '$lib/now/stage.svelte';

  interface Props {
    value: number | null | undefined;
    /** How it is written. Whole digits up to a million, unless told. */
    format?: (n: number) => string;
    /** Printed after it, a little smaller: "km". */
    unit?: string;
    /** Sized to its column. Set --hero-fit (how much width it may take, the poster's width less its margins unless set) and --hero-max on a parent. */
    hero?: boolean;
  }
  let { value, format = full, unit, hero = false }: Props = $props();

  const stage = useStage();
  const text = $derived(value === null || value === undefined ? null : format(value));
  /** The digits while they roll; null at rest. `go` false holds them at the start. */
  let roll = $state.raw<{ reels: Reel[]; go: boolean } | null>(null);
  let el: HTMLElement;
  // What the reader last saw. A plain variable: nothing is drawn from it.
  let shown: string | null = untrack(() => text);

  onMount(() =>
    stage?.arrival(el, {
      words: true,
      wait: () => {
        if (text !== null) roll = { reels: reels(null, text), go: false };
      },
      go: (moving) => {
        roll = moving && text !== null ? { reels: reels(null, text), go: true } : null;
      },
    }),
  );
  $effect(() => {
    const next = text;
    untrack(() => {
      if (next === shown) return;
      const from = shown;
      shown = next;
      const waiting = roll?.go === false;
      if (next === null || !stage?.live || stage.held) roll = null;
      else roll = waiting ? { reels: reels(null, next), go: false } : { reels: reels(from, next), go: true };
    });
  });
  $effect(() => {
    if (stage?.held) roll = null;
  });

  const wide = $derived(emWidth(text ?? '—') + (unit ? emWidth(unit) * 0.4 + unit.length * 0.014 + 0.12 : 0));
  const digits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
</script>

<span class="figure" class:hero class:waiting={roll?.go === false} bind:this={el} style="--em: {emVar(wide)}">
  {#if text === null}
    <span class="none" aria-hidden="true">—</span><span class="sr-only">isn't answering just now</span>
  {:else if roll}
    <span class="sr-only">{text}</span><span class="reels" aria-hidden="true">{#each roll.reels as r, i (i)}{#if r.from === null}<span>{r.ch}</span>{:else}<span class="cell"><span class="hold">{r.ch}</span><span class="reel" class:go={roll.go} style="--from: {r.from}; --to: {r.ch}; --late: {roll.reels.length - 1 - i}" onanimationend={i === roll.reels.findIndex((x) => x.from !== null) ? () => (roll = null) : undefined}>{#each digits as d (d)}<b>{d}</b>{/each}</span></span>{/if}{/each}</span>
  {:else}{text}{/if}{#if unit && text !== null}<span class="unit">{unit}</span>{/if}
</span>

<style>
  .figure { display: inline-flex; align-items: baseline; font-family: var(--font-display); font-weight: var(--font-display-weight); line-height: 1; letter-spacing: var(--tracking-title); font-kerning: none; white-space: nowrap; }
  .hero { display: flex; margin-inline-start: -0.03em; font-size: min(var(--hero-max, 28rem), calc(var(--hero-fit, calc(100cqi - 2 * var(--pad, 0px))) / var(--em) * 0.98)); }
  .waiting { opacity: 0; }
  .unit { margin-inline-start: 0.12em; letter-spacing: -0.01em; font-size: max(0.4em, var(--fs-label)); }
  .none { opacity: 0.85; }
  .reels { display: inline-flex; }
  .cell { position: relative; display: inline-block; height: 1em; clip-path: inset(0 -0.06em); }
  .hold { visibility: hidden; }
  .reel { position: absolute; inset: 0 auto auto 0; width: 100%; transform: translateY(calc(var(--from) * -10%)); }
  .reel b { display: block; height: 1em; font-weight: inherit; text-align: center; }
  .go { animation: roll 1.1s cubic-bezier(0.2, 0.8, 0.2, 1) calc(var(--late) * 60ms) both; }
  @keyframes roll {
    from { transform: translateY(calc(var(--from) * -10%)); }
    to { transform: translateY(calc(var(--to) * -10%)); }
  }
</style>
