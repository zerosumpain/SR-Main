<script lang="ts">
  // How the last thing he pressed went.
  let { outcome }: { outcome: { ok: boolean; text: string; url?: string } | null } = $props();
</script>

<div aria-live="polite">
  {#if outcome}<p class:bad={!outcome.ok}>{outcome.text}{#if outcome.url}{' '}<a class="link" href={outcome.url} target="_blank" rel="noopener">On GitHub</a>{/if}</p>{/if}
</div>

<style>
  p { margin: 0 0 20px; padding: 12px 16px; background: var(--surface-sunken); border-left: 6px solid var(--success); font-size: var(--fs-body-sm); overflow-wrap: anywhere; }
  .bad { border-color: var(--error); }
</style>
