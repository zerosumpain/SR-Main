<script lang="ts">
  // One control of the design studio: a plain-language slider. `value` is
  // null while the site's own default is in force; moving the slider sets a
  // value, "Use the default" clears it. Hovering or focusing the control asks
  // the preview to outline what it changes.
  import type { Snippet } from 'svelte';
  import OwnNote from './OwnNote.svelte';

  interface Props {
    label: string;
    help: string;
    value: number | null;
    /** Where the thumb sits while the default is in force. */
    fallback: number;
    min: number;
    max: number;
    step?: number;
    /** How a value reads: "24 px", "60 : 40". */
    format: (v: number) => string;
    /** What the default is called when it is not one number ("Grows with the screen"). */
    defaultLabel?: string;
    /** The words of the link that clears the value. */
    resetLabel?: string;
    /** How many pages it changes; words where the pages cannot be listed. */
    reach: number | string;
    onchange: (v: number | null) => void;
    /** Committed (thumb released): one undo step. */
    oncommit?: () => void;
    onhighlight: (on: boolean) => void;
    onshow: () => void;
    picture?: Snippet<[number]>;
    flash?: boolean;
    /** The setting it moves ($lib/design/settings). */
    setting?: string;
  }

  let { label, help, value, fallback, min, max, step = 1, format, defaultLabel, resetLabel = 'Use the default', reach, onchange, oncommit, onhighlight, onshow, picture, flash = false, setting }: Props = $props();

  const shown = $derived(value ?? fallback);
  const id = `s-${Math.random().toString(36).slice(2, 8)}`;
</script>

<div
  class="ctl"
  class:flash
  role="group"
  aria-labelledby="{id}-l"
  onmouseenter={() => onhighlight(true)}
  onmouseleave={() => onhighlight(false)}
  onfocusin={() => onhighlight(true)}
  onfocusout={() => onhighlight(false)}
>
  <div class="hd">
    <label id="{id}-l" for={id}>{label}</label>
    <output for={id} class:custom={value !== null}>{value === null ? (defaultLabel ?? format(fallback)) : format(value)}</output>
  </div>
  {#if picture}<div class="pic" aria-hidden="true">{@render picture(shown)}</div>{/if}
  <input
    {id}
    type="range"
    {min}
    {max}
    {step}
    value={shown}
    aria-valuetext={value === null ? (defaultLabel ?? format(fallback)) : format(value)}
    oninput={(e) => onchange(Number(e.currentTarget.value))}
    onchange={() => oncommit?.()}
  />
  <p class="help">{help}</p>
  {#if setting}<OwnNote ids={[setting]} />{/if}
  <div class="ft">
    {#if typeof reach === 'number'}
      <button type="button" class="link" onclick={onshow}>Changes {reach} page{reach === 1 ? '' : 's'}</button>
    {:else}
      <span class="reach">{reach}</span>
    {/if}
    {#if value !== null}
      <button type="button" class="link" onclick={() => { onchange(null); oncommit?.(); }}>{resetLabel}</button>
    {/if}
  </div>
</div>

<style>
  .ctl {
    padding: 16px 16px 14px;
    border-bottom: 1px solid var(--line-hair);
    transition: background-color 0.4s;
  }
  .ctl:hover,
  .ctl:focus-within {
    background: var(--accent-tint-04);
  }
  .ctl.flash {
    background: var(--accent-tint-14);
  }
  .hd {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }
  label {
    font-weight: 600;
    font-size: var(--fs-body);
  }
  output {
    font-family: var(--font-mono);
    font-size: var(--fs-label);
    color: var(--text-muted);
    white-space: nowrap;
  }
  output.custom {
    color: var(--accent);
  }
  .pic {
    margin: 10px 0 4px;
  }
  input[type='range'] {
    width: 100%;
    margin: 8px 0 2px;
    accent-color: var(--accent);
    cursor: pointer;
  }
  .help {
    margin: 4px 0 8px;
    font-size: var(--fs-label);
    line-height: 1.45;
    color: var(--text-muted);
  }
  .ft {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
  }
  .reach {
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .link {
    font: inherit;
    font-size: var(--fs-label);
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
</style>
