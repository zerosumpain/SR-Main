<script lang="ts">
  // Pick a colour by sight: a row of ready-made swatches for the ground they
  // sit on, and "Your own" for any other colour.
  interface Props {
    label: string;
    colours: { hex: string; name: string }[];
    value: string;
    onpick: (hex: string) => void;
  }
  let { label, colours, value, onpick }: Props = $props();
  const custom = $derived(!!value && !colours.some((c) => c.hex === value));
</script>

<div class="sw" role="radiogroup" aria-label={label}>
  {#each colours as c (c.hex)}
    <button
      type="button"
      role="radio"
      aria-checked={c.hex === value}
      aria-label={c.name}
      title={c.name}
      class="chip"
      class:on={c.hex === value}
      style="--c: {c.hex}"
      onclick={() => onpick(c.hex)}
    ></button>
  {/each}
  <label class="chip own" class:on={custom} title="Your own colour" style="--c: {custom ? value : 'transparent'}">
    <span class="plus" aria-hidden="true">+</span>
    <span class="vh">Your own colour</span>
    <input type="color" {value} oninput={(e) => onpick(e.currentTarget.value.toLowerCase())} />
  </label>
</div>

<style>
  .sw {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  /* Doubled class: admin's global pressed-button styles must not repaint a swatch. */
  .chip.chip {
    position: relative;
    width: 34px;
    height: 34px;
    padding: 0;
    border-radius: 100px;
    border: 2px solid var(--line-strong);
    background: var(--c);
    color: inherit;
    cursor: pointer;
  }
  .chip.chip.on {
    background: var(--c);
    outline: 2px solid var(--text-primary);
    outline-offset: 3px;
  }
  .own {
    display: grid;
    place-items: center;
    border-style: dashed;
  }
  .plus {
    font-family: var(--font-mono);
    font-size: var(--fs-body);
    color: var(--text-muted);
  }
  .own.on .plus {
    color: var(--bg);
    mix-blend-mode: difference;
  }
  .own input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
    width: 100%;
    height: 100%;
  }
  .vh {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
