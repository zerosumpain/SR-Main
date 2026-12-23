<script lang="ts">
  // ImpactFunnel — the notes it wrote, taken through the four questions that matter: did I
  // look, did it help, did I act on it, did it come to anything. Every row is the notes that
  // got that far, one mark each, so the loss between two rows is there to be counted.
  //
  // With no live figures (a cold database) every count is a dash, never a zero.
  import Figure from '$lib/components/now/Figure.svelte';
  import { eachWords, tally } from '$lib/now/maths';
  import { useStage } from '$lib/now/stage.svelte';

  interface Stage { label: string; sub: string; value: number | null }
  let { stages }: { stages: Stage[] } = $props();

  const arrive = useStage()?.arrive;
  const per = $derived(tally(Math.max(0, ...stages.map((s) => s.value ?? 0)), 240).per);
  const known = $derived(stages.every((s) => s.value != null));
</script>

<div class="fun">
  {#each stages as s, i (s.label)}
    <div class="row" {@attach arrive}>
      <p class="val"><Figure value={s.value} /></p>
      <p class="lab"><b>{s.label}</b> {s.sub}</p>
      <p class="marks" aria-hidden="true">{#each Array(Math.ceil((s.value ?? 0) / per)) as _, k (k)}<i class:lit={i >= 2} style="--k: {Math.min(k, 60)}"></i>{/each}</p>
    </div>
  {/each}
  <p class="sub">{known ? `${eachWords('mark', per, 'note', 'notes')}.` : 'The live counts aren’t available right now, so these are the questions without their answers.'}</p>
</div>

<style>
  .fun { display: grid; }
  .row { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 10px 20px; align-items: center; padding: 14px 0 18px; border-top: 4px solid var(--p-text); }
  .val { margin: 0; min-width: 2.2ch; font-size: clamp(3rem, 5.4cqi, 5.25rem); line-height: 1; }
  .lab { margin: 0; font-size: var(--fs-body); line-height: 1.35; }
  .lab b { display: block; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(1.5rem, 2.4cqi, 2.25rem); line-height: 1; letter-spacing: -0.035em; }
  .marks { grid-column: 1 / -1; margin: 0; display: flex; flex-wrap: wrap; gap: 4px; min-height: 18px; }
  .marks i { width: 18px; height: 18px; background: var(--p-soft); transition: transform 0.4s cubic-bezier(0.3, 1.5, 0.6, 1) calc(var(--k) * 12ms); }
  .marks .lit { background: var(--p-mark); }
  .row:global([data-wait]) i { transform: scale(0); }
</style>
