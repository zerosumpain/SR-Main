<script lang="ts">
  // Stat — one figure, big, with what it counts underneath.
  //
  // A number rolls in the first time it is seen, as every figure on the front page does. A
  // string is printed as it comes: a time window or a range. Every figure on this study is
  // read from code or the database, never typed.
  import Figure from '$lib/components/now/Figure.svelte';
  import { emVar } from '$lib/design/word-width';

  interface Props {
    /** Null prints a dash: a dash says we don't know, a zero is a claim. */
    value: string | number | null | undefined;
    unit?: string;
    /** How a number is written, if not as whole digits: "$0.50". */
    format?: (n: number) => string;
    label: string;
    /** Bigger treatment for the one number that matters most on a page. */
    lead?: boolean;
  }
  let { value, unit, format, label, lead = false }: Props = $props();

  // It shrinks to fit its column rather than run into the next one.
  const print = $derived(typeof value === 'string' ? value : value == null ? '—' : format ? format(value) : value.toLocaleString('en-GB'));
  const ems = $derived(Math.round(([...print].length * 0.63 + (unit ? unit.length * 0.25 + 0.12 : 0)) * 100) / 100);
</script>

<div class="stat" class:lead style="--em: {emVar(ems)}">
  <b class="s-val">{#if typeof value === 'string'}{value}{#if unit}<span class="s-unit">{unit}</span>{/if}{:else}<Figure {value} {unit} {format} />{/if}</b>
  <span class="s-lab">{label}</span>
</div>

<style>
  .stat { container-type: inline-size; border-top: 4px solid var(--fg); padding-top: 14px; display: grid; grid-template-rows: 1em auto; align-items: end; align-content: start; gap: 8px; min-width: 0; font-size: clamp(2.75rem, 5cqi, 5rem); }
  .lead { font-size: clamp(3.75rem, 8cqi, 8.5rem); }
  .s-val { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: min(1em, calc(100cqi / var(--em))); line-height: 1; letter-spacing: var(--tracking-title); white-space: nowrap; }
  .lead .s-val :global(.figure) { margin-block: -0.1em -0.06em; }
  .s-unit { margin-left: 0.12em; letter-spacing: -0.01em; font-size: max(0.4em, var(--fs-label)); }
  .s-lab { font-size: var(--fs-body); line-height: 1.35; text-wrap: pretty; }
</style>
