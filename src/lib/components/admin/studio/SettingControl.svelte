<script lang="ts">
  // Any one setting, as a control: what the inspector and the "All settings"
  // table show. It changes the part of the site the studio is changing.
  import { putSetting, settingName, type Setting, type SettingValue } from '$lib/design/settings';
  import OwnNote from './OwnNote.svelte';
  import StudioRange from './StudioRange.svelte';
  import { useStudio } from './studio.svelte';

  let { setting: s, small = true }: { setting: Setting; small?: boolean } = $props();
  const studio = useStudio();
  const uid = `sc-${Math.random().toString(36).slice(2, 8)}`;

  const own = $derived(s.read(studio.layer));
  const below = $derived(s.read(studio.inherited) ?? s.stock);
  const now = $derived(own ?? below);
  const put = (v: SettingValue | undefined, record = true) => studio.edit((l) => putSetting(s, l, v, studio.inherited), record);
  const reset = $derived(studio.site ? 'Back to the original' : 'Same as the rest of the site');
  function typed(v: string) {
    const hex = v.trim().replace(/^#?/, '#').toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(hex)) put(hex);
  }
</script>

{#if s.kind === 'range'}
  <StudioRange
    setting={s.id}
    label={settingName(s)}
    value={(own as number | undefined) ?? null}
    fallback={Number(below)}
    min={s.min}
    max={s.max}
    step={s.step}
    format={s.say}
    resetLabel={reset}
    {small}
    onchange={(v) => put(v ?? undefined, false)}
    oncommit={studio.draft.commit}
  />
{:else}
  <div class="one">
    <label for={uid}>{settingName(s)}</label>
    {#if s.kind === 'choice'}
      <select id={uid} value={now} onchange={(e) => put(e.currentTarget.value)}>
        {#each s.options as o (o.value)}<option value={o.value}>{o.name}</option>{/each}
      </select>
    {:else}
      <span class="hex">
        <input id={uid} type="color" value={now || '#ffffff'} oninput={(e) => put(e.currentTarget.value.toLowerCase(), false)} onchange={studio.draft.commit} />
        <input type="text" value={now} aria-label="{settingName(s)}, as a code" placeholder="#rrggbb" maxlength="7" spellcheck="false" onchange={(e) => typed(e.currentTarget.value)} />
      </span>
    {/if}
    {#if own !== undefined}<button type="button" class="link" onclick={() => put(undefined)}>{reset}</button>{/if}
    <OwnNote ids={[s.id]} />
  </div>
{/if}

<style>
  .one {
    display: grid;
    gap: 6px;
    padding: 4px 0;
  }
  label {
    font-size: var(--fs-label);
    font-weight: 600;
  }
  select,
  input[type='text'] {
    min-width: 0;
    width: 100%;
    box-sizing: border-box;
    padding: 6px 8px;
    font: inherit;
    font-size: var(--fs-label);
    color: inherit;
    background: var(--bg);
    border: 1px solid var(--line-strong);
    border-radius: 0;
  }
  input[type='text'] {
    font-family: var(--font-mono);
  }
  .hex {
    display: flex;
    gap: 6px;
  }
  input[type='color'] {
    flex: none;
    width: 44px;
    height: 32px;
    padding: 0;
    background: none;
    border: 1px solid var(--line-strong);
    border-radius: 0;
    cursor: pointer;
  }
  .link {
    justify-self: start;
    padding: 0;
    font: inherit;
    font-size: var(--fs-label);
    color: var(--accent-text);
    background: none;
    border: 0;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
</style>
