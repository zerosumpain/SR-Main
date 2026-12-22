<script lang="ts">
  // Under a control whose change would not show on the page in the preview,
  // because a narrower design there sets the same thing: says so, with the way
  // to change that one, or take it away.
  import { settingById, settingName } from '$lib/design/settings';
  import { useStudio } from './studio.svelte';

  /** The settings the control sets. More than one, and each is named. */
  let { ids }: { ids: string[] } = $props();
  const studio = useStudio();
  const rows = $derived(ids.flatMap((id) => {
    const o = studio?.overruled(id);
    return o ? [{ id, ...o }] : [];
  }));
</script>

{#each rows as r (r.id)}
  <p>
    {#if ids.length > 1}{settingName(settingById(r.id)!)}. {/if}{r.say}
    <button type="button" onclick={r.change}>Change that one</button>
    <button type="button" onclick={r.remove}>Remove it</button>
  </p>
{/each}

<style>
  p {
    margin: 2px 0 6px;
    padding-left: 10px;
    font-size: var(--fs-label);
    line-height: 1.45;
    border-left: 3px solid var(--accent);
  }
  button {
    margin-left: 6px;
    padding: 0;
    font: inherit;
    color: var(--accent-text);
    background: none;
    border: 0;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
</style>
