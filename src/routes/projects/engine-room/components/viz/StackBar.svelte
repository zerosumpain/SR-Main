<script lang="ts">
  // StackBar — one wall, and what it is made of. Each block is as wide as its share, with its
  // count in it when there is room and in the key below whether or not.
  interface Seg { label: string; value: number }
  let { segments }: { segments: Seg[] } = $props();

  const PAINT = ['var(--p-mark)', 'var(--p-text)', 'var(--p-mark2)', 'var(--c-leaf)', 'var(--c-burnt)', 'var(--p-soft)'];
  const paint = (i: number) => PAINT[i % PAINT.length];
  const total = $derived(segments.reduce((a, s) => a + s.value, 0));
  const share = (v: number) => (total > 0 ? (v / total) * 100 : 0);
</script>

<div class="sb">
  <div class="wall" aria-hidden="true">{#each segments as s, i (s.label)}<span style="flex: {s.value} 1 0; background: {paint(i)}">{#if share(s.value) >= 7}{s.value.toLocaleString('en-GB')}{/if}</span>{/each}</div>
  <ul>{#each segments as s, i (s.label)}<li><span class="sw" style="background: {paint(i)}" aria-hidden="true"></span>{s.label} <b>{s.value.toLocaleString('en-GB')}</b></li>{/each}</ul>
</div>

<style>
  .sb { display: grid; gap: 18px; }
  .wall { display: flex; gap: 4px; height: clamp(90px, 12cqi, 180px); }
  .wall span { min-width: 6px; display: flex; align-items: flex-end; padding: 0 0 0.12em 0.14em; overflow: hidden; color: var(--p-ground); font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(2.25rem, 6cqi, 6rem); line-height: 0.8; letter-spacing: var(--tracking-title); }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 10px 28px; font-size: var(--fs-body); }
  li { display: inline-flex; align-items: center; gap: 8px; }
  .sw { width: 24px; height: 11px; }
</style>
