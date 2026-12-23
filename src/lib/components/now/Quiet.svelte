<script lang="ts">
  // The state a poster is in when its source has nothing to say: the site's
  // dash, "isn't answering just now", and an empty hatched panel where the
  // drawing would hang. Poster shows it for a whole poster; half a poster can
  // use it by itself.
  let { text, title = "It isn't answering just now", tall = true }: { text: string; title?: string; tall?: boolean } = $props();
</script>

<div class="hatch" class:tall>
  <div class="notice">
    <span class="dash" aria-hidden="true">—</span>
    <p class="say"><b>{title}</b>{text}</p>
  </div>
</div>

<style>
  .hatch { flex: 1; display: grid; align-content: end; min-height: 200px; padding: 18px; border: 2px solid var(--p-line); background: repeating-linear-gradient(-45deg, transparent 0 20px, var(--p-line) 20px 22px); }
  .tall { min-height: 340px; }
  .notice { display: flex; align-items: center; gap: 20px; justify-self: start; padding: 14px 20px 16px; background: var(--p-ground); }
  .dash { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-md); line-height: 0.8; }
  b { display: block; font-weight: 700; }
  /* Half a poster on a phone: the dash goes above the words, or they are cut off. */
  @container (max-width: 260px) {
    .hatch { padding: 6px; }
    .notice { display: grid; gap: 8px; min-width: 0; padding: 10px 8px 12px; }
    .notice .say { font-size: var(--fs-body); }
  }
</style>
